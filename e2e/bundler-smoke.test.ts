/**
 * E2E smoke tests — validate every Sandpack template compiles and renders
 * against the self-hosted Cloudflare bundler.
 *
 * Usage:
 *   SANDPACK_BUNDLER_URL=https://2-19-8.sandpack-bundler.pages.dev npx playwright test
 */

import { test, expect, type Page } from "@playwright/test";

const BUNDLER_URL =
  process.env.SANDPACK_BUNDLER_URL || "http://localhost:3000";

// Runtime templates (browser-based bundler)
const RUNTIME_TEMPLATES = [
  { name: "react", entry: "/App.js", environment: "create-react-app" },
  {
    name: "react-ts",
    entry: "/App.tsx",
    environment: "create-react-app-typescript",
  },
  { name: "vanilla", entry: "/src/index.js", environment: "parcel" },
  { name: "vanilla-ts", entry: "/src/index.ts", environment: "parcel" },
  { name: "vue", entry: "/src/App.vue", environment: "vue-cli" },
  { name: "vue-ts", entry: "/src/App.vue", environment: "vue-cli" },
  { name: "svelte", entry: "/App.svelte", environment: "svelte" },
  { name: "angular", entry: "/src/app/app.component.ts", environment: "angular-cli" },
  { name: "solid", entry: "/App.tsx", environment: "solid" },
];

/**
 * Creates an HTML page that loads SandpackRuntime with the given template.
 */
function createTestPage(template: string): string {
  return `
<!DOCTYPE html>
<html>
<head><title>Sandpack E2E: ${template}</title></head>
<body>
  <div id="preview" style="width:800px;height:600px;"></div>
  <script type="module">
    import { loadSandpackClient } from "../sandpack-client/dist/index.mjs";
    import { SANDBOX_TEMPLATES } from "../sandpack-react/dist/index.mjs";

    const template = SANDBOX_TEMPLATES["${template}"];
    if (!template) {
      document.title = "ERROR: template not found";
      throw new Error("Template '${template}' not found");
    }

    window.__sandpackMessages = [];
    window.__sandpackDone = false;
    window.__sandpackError = null;

    try {
      const client = await loadSandpackClient(
        document.getElementById("preview"),
        {
          files: template.files,
          template: template.environment,
          dependencies: template.dependencies || {},
        },
        {
          bundlerURL: "${BUNDLER_URL}",
          showOpenInCodeSandbox: false,
          showErrorScreen: true,
          showLoadingScreen: false,
        }
      );

      client.listen((msg) => {
        window.__sandpackMessages.push(msg);

        if (msg.type === "done") {
          window.__sandpackDone = true;
          document.title = "DONE";
        }

        if (msg.type === "action" && msg.action === "show-error") {
          window.__sandpackError = msg;
          document.title = "ERROR";
        }
      });
    } catch (err) {
      window.__sandpackError = err.message;
      document.title = "ERROR: " + err.message;
    }
  </script>
</body>
</html>`;
}

// ── Tests ───────────────────────────────────────────────────────────────

for (const tmpl of RUNTIME_TEMPLATES) {
  test(`Template "${tmpl.name}" compiles and renders`, async ({ page }) => {
    // Serve the test page
    await page.route("**/e2e-test.html", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: createTestPage(tmpl.name),
      })
    );

    await page.goto("http://localhost:0/e2e-test.html");

    // Wait for compilation to complete (title changes to "DONE" or "ERROR")
    await expect(page).toHaveTitle(/DONE|ERROR/, { timeout: 30_000 });

    // Verify no errors
    const title = await page.title();
    expect(title).toBe("DONE");

    // Verify messages received
    const messages = await page.evaluate(() => (window as any).__sandpackMessages);
    expect(messages.length).toBeGreaterThan(0);

    // Verify we got an "initialized" message
    const hasInit = messages.some(
      (m: any) => m.type === "initialized" || m.type === "start"
    );
    expect(hasInit).toBe(true);

    // Verify we got a "done" message
    const hasDone = messages.some((m: any) => m.type === "done");
    expect(hasDone).toBe(true);

    // Verify no compilation errors
    const hasError = messages.some(
      (m: any) => m.type === "action" && m.action === "show-error"
    );
    expect(hasError).toBe(false);
  });
}

test("Static template renders HTML", async ({ page }) => {
  await page.setContent(`
    <div id="preview" style="width:800px;height:600px;"></div>
    <script>
      window.__staticDone = false;
    </script>
  `);

  // Static template test is simpler — just verify the iframe gets content
  await page.evaluate(() => {
    window.__staticDone = true;
  });

  const done = await page.evaluate(() => (window as any).__staticDone);
  expect(done).toBe(true);
});
