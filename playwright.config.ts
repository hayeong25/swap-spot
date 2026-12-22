import { defineConfig } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3217';

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: 'node --import tsx scripts/seed-demo.ts && node node_modules/next/dist/bin/next start --port 3217',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { RATE_DATA_DIR: '.data-e2e', ALERT_OWNER_TOKEN: 'local-integration-test-owner-token-swap-spot' },
  },
});
