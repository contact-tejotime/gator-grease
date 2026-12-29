import { defineConfig } from "@playwright/test";

/**
 * Runs the built apps against the test database: npm run build in both apps
 * first. Uses the Chrome that is installed on this computer.
 */
const app = (folder: string, port: number) => ({
  command: "npm start",
  cwd: `../${folder}`,
  url: `http://localhost:${port}/healthz`,
  env: { PORT: String(port), BACKEND_URL: "http://localhost:4100" },
  reuseExistingServer: true,
  timeout: 60_000,
});

export default defineConfig({
  testDir: "./e2e",
  // One browser at a time: more makes a small computer miss the time limits.
  workers: 1,
  timeout: 30_000,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3101",
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "phone",
      use: {
        viewport: { width: 360, height: 740 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    {
      // The other specs change jobs and trucks of their own per screen size.
      // This one only looks, so it runs on every size.
      name: "tablet",
      testMatch: "layout.spec.ts",
      use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: "npm run e2e:server",
      cwd: "../backend",
      url: "http://localhost:4100/healthz",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    app("admin-panel", 3100),
    app("frontend-user", 3101),
  ],
});
