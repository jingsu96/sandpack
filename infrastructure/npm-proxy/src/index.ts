/**
 * Sandpack npm Registry Proxy — Cloudflare Worker
 *
 * Proxies requests to the npm registry (registry.npmjs.org) with:
 *  - CORS headers on every response
 *  - Cloudflare Cache API caching (5 min for metadata, 1 year for tarballs)
 *  - OPTIONS preflight handling
 *  - Basic per-IP rate limiting (100 req/min) via CF-Connecting-IP
 *  - npm-compatible JSON error responses
 */

export interface Env {
  /** KV namespace for rate-limit counters */
  RATE_LIMIT: KVNamespace;
  /** R2 bucket for optional tarball caching (future use) */
  TARBALL_CACHE: R2Bucket;
}

// --------------- Constants ---------------

const NPM_REGISTRY = "https://registry.npmjs.org";
const RATE_LIMIT_MAX = 100; // requests per window
const RATE_LIMIT_WINDOW_SECONDS = 60;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept",
  "Access-Control-Max-Age": "86400",
};

// --------------- Entry point ---------------

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    // Only allow GET
    if (request.method !== "GET") {
      return jsonError(405, "Method not allowed");
    }

    // Rate limiting
    const clientIP =
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For") ||
      "unknown";
    const rateLimitResult = await checkRateLimit(env, clientIP);
    if (!rateLimitResult.allowed) {
      return jsonError(429, "Too many requests. Please retry later.", {
        "Retry-After": String(RATE_LIMIT_WINDOW_SECONDS),
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    // Health check
    if (pathname === "/" || pathname === "") {
      return addCors(
        new Response(
          JSON.stringify({ status: "ok", service: "sandpack-npm-proxy" }),
          {
            headers: { "Content-Type": "application/json" },
          }
        )
      );
    }

    // Route: /@scope/package or /package (with optional sub-paths for tarballs)
    const registryUrl = buildRegistryUrl(pathname, url.search);
    if (!registryUrl) {
      return jsonError(400, "Invalid package path");
    }

    // Attempt to serve from Cloudflare cache
    const cache = caches.default;
    const cacheKey = new Request(registryUrl, { method: "GET" });
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return addCors(cachedResponse);
    }

    // Proxy to npm registry
    try {
      const upstreamResponse = await fetch(registryUrl, {
        headers: {
          Accept: request.headers.get("Accept") || "application/json",
          "User-Agent": "sandpack-npm-proxy/1.0",
        },
      });

      if (!upstreamResponse.ok) {
        // Pass through npm error responses
        const body = await upstreamResponse.text();
        return addCors(
          new Response(body, {
            status: upstreamResponse.status,
            headers: {
              "Content-Type":
                upstreamResponse.headers.get("Content-Type") ||
                "application/json",
            },
          })
        );
      }

      // Determine cache TTL based on response type
      const contentType =
        upstreamResponse.headers.get("Content-Type") || "";
      const isTarball =
        pathname.includes("/-/") || contentType.includes("octet-stream");
      const cacheTtl = isTarball
        ? 60 * 60 * 24 * 365 // 1 year for tarballs (immutable)
        : 60 * 5; // 5 minutes for metadata

      // Clone so we can both cache and return
      const responseBody = await upstreamResponse.arrayBuffer();

      const responseHeaders = new Headers({
        "Content-Type": contentType,
        "Cache-Control": `public, max-age=${cacheTtl}`,
      });

      const response = new Response(responseBody, {
        status: upstreamResponse.status,
        headers: responseHeaders,
      });

      // Store in Cloudflare cache (non-blocking)
      const cacheableResponse = new Response(responseBody, {
        status: upstreamResponse.status,
        headers: responseHeaders,
      });
      ctx.waitUntil(cache.put(cacheKey, cacheableResponse));

      return addCors(response);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown proxy error";
      return jsonError(502, `Upstream error: ${message}`);
    }
  },
};

// --------------- Helpers ---------------

/**
 * Build the upstream npm registry URL from the incoming request path.
 * Returns null if the path doesn't look like a valid package reference.
 */
function buildRegistryUrl(
  pathname: string,
  search: string
): string | null {
  // Remove leading slash
  const cleaned = pathname.replace(/^\/+/, "");
  if (!cleaned) {
    return null;
  }

  // Basic validation: must start with @scope/ or a package name character
  if (!/^[@a-zA-Z0-9]/.test(cleaned)) {
    return null;
  }

  return `${NPM_REGISTRY}/${cleaned}${search}`;
}

/**
 * Basic per-IP rate limiting using KV.
 * Stores a counter keyed by IP with a TTL equal to the window.
 */
async function checkRateLimit(
  env: Env,
  ip: string
): Promise<{ allowed: boolean }> {
  const key = `rate:${ip}`;
  try {
    const current = await env.RATE_LIMIT.get(key);
    const count = current ? parseInt(current, 10) : 0;

    if (count >= RATE_LIMIT_MAX) {
      return { allowed: false };
    }

    // Increment (fire-and-forget to minimise latency)
    await env.RATE_LIMIT.put(key, String(count + 1), {
      expirationTtl: RATE_LIMIT_WINDOW_SECONDS,
    });

    return { allowed: true };
  } catch {
    // If KV is unavailable, fail open rather than blocking all traffic.
    return { allowed: true };
  }
}

/**
 * Return an npm-compatible JSON error response with CORS headers.
 */
function jsonError(
  status: number,
  message: string,
  extraHeaders: Record<string, string> = {}
): Response {
  const body = JSON.stringify({ error: message });
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

/**
 * Attach CORS headers to an existing Response (returns a new Response since
 * headers on cloned responses may be immutable).
 */
function addCors(response: Response): Response {
  const newHeaders = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    newHeaders.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}
