import { defineConfig } from "@playwright/test";

const port = Number(process.env.MOLAB_BROWSER_PORT ?? 4173);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./browser",
  timeout: 60_000,
  use: { baseURL, viewport: { width: 1280, height: 850 }, trace: "retain-on-failure" },
  outputDir: "./tmp/playwright",
  webServer: {
    command: `rsbuild build && rsbuild preview --host 127.0.0.1 --port ${port}`,
    env: { MOLAB_BROWSER_TEST: "true" },
    url: baseURL,
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
