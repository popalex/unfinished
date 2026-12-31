import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: process.env.APP_URL ? "**/app.e2e.ts" : "**/*.e2e.ts",
  testIgnore: process.env.APP_URL ? [] : ["**/app.e2e.ts"],
  fullyParallel: true,
  forbidOnly: true,
  workers: process.env.APP_URL ? 1 : process.env.CI ? 2 : 4,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.APP_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1344, height: 840 },
      },
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
});
