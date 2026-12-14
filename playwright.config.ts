import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:3030",
    headless: true,
    channel: process.env.CI ? undefined : process.platform === "win32" ? "msedge" : undefined,
    launchOptions: process.env.CI
      ? { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }
      : undefined,
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run start -- -p 3030 -H 127.0.0.1",
    url: "http://127.0.0.1:3030/api/health",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: "production",
      DATABASE_URL: "",
      WEBHOOK_SIGNING_SECRET: "e2e-test-hmac-secret-relay-room-2026",
      APP_BASE_URL: "http://127.0.0.1:3030",
    },
  },
});
