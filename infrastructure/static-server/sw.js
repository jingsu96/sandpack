/**
 * Sandpack Static Server — Service Worker
 *
 * Intercepts every fetch request made by the preview iframe, turns it into a
 * "preview/request" message sent to the relay page (index.html), and waits
 * for a matching "preview/response" before fulfilling the fetch.
 *
 * Channel identifier: $CSB_RELAY
 */

var CHANNEL = "$CSB_RELAY";

/**
 * Map of pending request IDs → { resolve } used to pair fetch events with
 * their responses arriving via postMessage.
 */
var pendingRequests = new Map();

/**
 * Simple monotonic counter for generating unique request IDs.
 */
var requestCounter = 0;

// --------------- Lifecycle events ---------------

self.addEventListener("install", function () {
  // Activate immediately without waiting for existing clients to close.
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  // Claim all open clients so that this SW starts intercepting fetches right
  // away (without requiring a page reload).
  event.waitUntil(self.clients.claim());
});

// --------------- Fetch interception ---------------

self.addEventListener("fetch", function (event) {
  var request = event.request;

  // Only intercept same-origin requests; let cross-origin requests (CDN
  // scripts, external APIs, etc.) pass through to the network.
  var requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(handleFetch(request));
});

/**
 * @param {Request} request
 * @returns {Promise<Response>}
 */
function handleFetch(request) {
  return new Promise(function (resolve) {
    var id = "req_" + (++requestCounter) + "_" + Date.now();

    pendingRequests.set(id, { resolve: resolve });

    // Ask the relay page (and ultimately the parent) for the file content.
    broadcastToClients({
      $channel: CHANNEL,
      $type: "preview/request",
      id: id,
      method: request.method,
      url: request.url,
    });

    // Safety timeout — if the parent never responds within 30 s, return a 504.
    setTimeout(function () {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        resolve(
          new Response("Gateway Timeout: parent did not respond", {
            status: 504,
            headers: { "Content-Type": "text/plain" },
          })
        );
      }
    }, 30000);
  });
}

// --------------- Message handling ---------------

self.addEventListener("message", function (event) {
  var data = event.data;
  if (typeof data !== "object" || data.$channel !== CHANNEL) {
    return;
  }

  if (data.$type === "preview/response") {
    var pending = pendingRequests.get(data.id);
    if (pending) {
      pendingRequests.delete(data.id);

      var headers = new Headers(data.headers || {});
      var body = data.body;

      // If the body is a Uint8Array it needs to stay as-is; strings are fine
      // as the Response constructor accepts both.
      pending.resolve(
        new Response(body, {
          status: data.status || 200,
          headers: headers,
        })
      );
    }
  }
});

// --------------- Helpers ---------------

/**
 * Broadcast a message to all controlled window clients (the relay page).
 * @param {object} msg
 */
function broadcastToClients(msg) {
  self.clients.matchAll({ type: "window" }).then(function (clients) {
    clients.forEach(function (client) {
      client.postMessage(msg);
    });
  });
}
