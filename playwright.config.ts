import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

/**
 * E2E runs a production build against the in-memory store with dev sign-in.
 * The secrets below are throwaway test values used only for this local server.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1, // one user, one shared in-memory store
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "iphone-webkit", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `${baseURL}/api/health`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    env: {
      LV_STORE: "memory",
      LV_DEV_LOGIN: "true",
      LV_SESSION_SECRET: "e2e-session-secret-not-used-anywhere-else-0123456789",
      LV_MASTER_KEYS: "e2e:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
      LV_ACTIVE_KEY_ID: "e2e",
      LV_PIN_IDLE_MINUTES: "5",
      LV_ALLOWED_EMAIL: "owner@example.com",
      CRON_SECRET: "e2e-cron-secret-not-used-anywhere-else",
      LV_PUSH_DRY_RUN: "true", // pushes are recorded, never sent
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      // Blank out anything a developer's .env.local might add, so tests never depend on
      // (or touch) a real Google account.
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      GOOGLE_REFRESH_TOKEN: "",
      LV_SPREADSHEET_ID: "",
      LV_DRIVE_FOLDER_ID: "",
    },
  },
});
