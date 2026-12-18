import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3200);

/** The short browser test run on each release: sign-in and what a person sees after it. */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${port}`, trace: "off" },
  webServer: {
    command: process.env.E2E_COMMAND ?? `pnpm exec next start -p ${port}`,
    url: `http://localhost:${port}/sign-in`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
