import { defineConfig, devices } from '@playwright/test'

/**
 * Playwright config for Kindred E2E tests.
 *
 * Realtime tests require:
 *   - Next.js dev server running (pnpm dev)
 *   - Backend FastAPI server running (uvicorn)
 *   - KINDRED_E2E=1 env var
 *   - NEXT_PUBLIC_USE_MOCK_API=false in .env.local
 *
 * Run:  pnpm exec playwright test --project=realtime
 */

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',
    headless: true,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'realtime',
      use: { ...devices['Desktop Chrome'] },
      testMatch: '**/realtime.spec.ts',
    },
    {
      name: 'audit',
      use: { ...devices['Desktop Chrome'] },
      testMatch: '**/audit.spec.ts',
    },
    {
      name: 'audit-mobile',
      use: { ...devices['Pixel 5'] },
      testMatch: '**/audit.spec.ts',
    },
    {
      name: 'audit-tablet',
      use: { ...devices['iPad (gen 7)'] },
      testMatch: '**/audit.spec.ts',
    },
  ],
})
