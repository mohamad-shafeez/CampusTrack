import { defineConfig, devices } from '@playwright/test';

const reuseExistingServer = !process.env.CI;
// This Windows host blocks Playwright's downloaded headless shell. Use installed
// Chrome by default; set PLAYWRIGHT_CHANNEL=msedge to switch to Edge.
const browserChannel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: browserChannel,
    navigationTimeout: 60_000,
    trace: 'on-first-retry'
  },
  webServer: [
    {
      // Build the shared contracts first so the API can start from a fresh clone.
      command: 'npm --prefix .. run build:shared && npm --prefix ../server run dev',
      url: 'http://localhost:4000/api/health',
      reuseExistingServer,
      timeout: 180_000
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer,
      timeout: 180_000
    }
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
