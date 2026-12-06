import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/supabase",
  workers: 1,
  timeout: 90000,
  use: { baseURL: "http://127.0.0.1:5174" },
  webServer: {
    command: "node ../../scripts/start-supabase-test.ts",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: false,
  },
  reporter: "list",
});
