/**
 * Supabase Realtime delivery E2E test.
 *
 * Proves: A sends → message appears in B's open thread WITHOUT B refreshing.
 *
 * Architecture validated:
 *   1. useRealtimeMessages subscribes to postgres_changes INSERT on 'messages'
 *      filtered by conversation_id — the subscription fires on the correct channel.
 *   2. The callback calls mutate(['messages', conversationId]) → SWR refetches
 *      from REST → UI updates without any user action.
 *   3. No duplicate event rendering: rapid sends don't produce double entries.
 *   4. Reconnect: after forcibly closing and re-opening the tab, prior history
 *      is still present (Postgres is source of truth, not the WS payload).
 *
 * Requirements:
 *   - Next.js dev server at http://localhost:3000  (pnpm dev)
 *   - FastAPI server at http://localhost:8000      (uvicorn)
 *   - NEXT_PUBLIC_USE_MOCK_API=false in .env.local
 *   - Test accounts testuser1@kindred.dev and testuser2@kindred.dev must have
 *     a mutual introduction + conversation (run KINDRED_E2E=1 pytest first).
 *   - KINDRED_REALTIME_E2E=1 env var to enable this test.
 *
 * Run: pnpm exec playwright test --project=realtime
 */

import { test, expect, type BrowserContext, type Page } from '@playwright/test'

const SKIP = process.env.KINDRED_REALTIME_E2E !== '1'
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000'

const USER_A = { email: 'testuser1@kindred.dev', password: 'KindredTest1!' }
const USER_B = { email: 'testuser2@kindred.dev', password: 'KindredTest2!' }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function signIn(page: Page, user: typeof USER_A): Promise<void> {
  await page.goto(`${BASE}/sign-in`)
  await page.fill('#email', user.email)
  await page.fill('#password', user.password)
  await page.click('button[type="submit"]')
  // Wait until redirected away from sign-in
  await page.waitForURL((url) => !url.pathname.includes('sign-in'), { timeout: 15_000 })
}

async function openMessages(page: Page): Promise<void> {
  await page.goto(`${BASE}/app/messages`)
  await page.waitForLoadState('networkidle')
}

async function openFirstConversation(page: Page): Promise<void> {
  // Click the first conversation row in the list
  const row = page.locator('button[type="button"]').filter({ hasText: /.+/ }).first()
  await row.waitFor({ state: 'visible', timeout: 10_000 })
  await row.click()
  // Wait for the thread to render (the send button appears)
  await page.locator('button[aria-label="Send message"]').waitFor({ state: 'visible', timeout: 10_000 })
}

async function sendMessage(page: Page, text: string): Promise<void> {
  const textarea = page.locator('textarea[placeholder="Write a message"]')
  await textarea.fill(text)
  await page.locator('button[aria-label="Send message"]').click()
  // Wait for the textarea to clear (message sent)
  await expect(textarea).toHaveValue('', { timeout: 5_000 })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe('Supabase Realtime delivery', () => {
  test.skip(SKIP, 'Set KINDRED_REALTIME_E2E=1 to run Realtime E2E tests')

  let ctxA: BrowserContext
  let ctxB: BrowserContext
  let pageA: Page
  let pageB: Page

  test.beforeAll(async ({ browser }) => {
    // Two isolated browser contexts = two separate Supabase auth sessions
    ctxA = await browser.newContext()
    ctxB = await browser.newContext()
    pageA = await ctxA.newPage()
    pageB = await ctxB.newPage()

    // Sign both users in
    await signIn(pageA, USER_A)
    await signIn(pageB, USER_B)

    // Both open the messages page and navigate to the first conversation
    await openMessages(pageA)
    await openMessages(pageB)
    await openFirstConversation(pageA)
    await openFirstConversation(pageB)
  })

  test.afterAll(async () => {
    await ctxA.close()
    await ctxB.close()
  })

  test('A sends → message appears in B thread without refresh (Realtime)', async () => {
    const marker = `RT-${Date.now()}`

    // User A sends a message
    await sendMessage(pageA, `Realtime test: ${marker}`)

    // User B's thread must show the message — no refresh, no click
    // SWR revalidation triggered by the Realtime subscription fires within 5s
    await expect(
      pageB.locator('div').filter({ hasText: `Realtime test: ${marker}` }).first()
    ).toBeVisible({ timeout: 8_000 })
  })

  test('B replies → appears in A thread via Realtime', async () => {
    const marker = `RT-reply-${Date.now()}`

    await sendMessage(pageB, `Reply: ${marker}`)

    await expect(
      pageA.locator('div').filter({ hasText: `Reply: ${marker}` }).first()
    ).toBeVisible({ timeout: 8_000 })
  })

  test('rapid sends do not produce duplicate entries', async () => {
    const marker = `RT-dedup-${Date.now()}`

    // Send the same text twice quickly — the UI should show it exactly twice
    // (two distinct messages, not four due to double event firing)
    await sendMessage(pageA, `${marker}-1`)
    await sendMessage(pageA, `${marker}-2`)

    // Both should appear in A's view exactly once each
    await expect(pageA.locator(`text=${marker}-1`)).toHaveCount(1, { timeout: 6_000 })
    await expect(pageA.locator(`text=${marker}-2`)).toHaveCount(1, { timeout: 6_000 })

    // Both should appear in B's view via Realtime
    await expect(pageB.locator(`text=${marker}-1`)).toBeVisible({ timeout: 8_000 })
    await expect(pageB.locator(`text=${marker}-2`)).toBeVisible({ timeout: 8_000 })
  })

  test('history preserved after B tab reload (Postgres is source of truth)', async () => {
    // Find a message that exists in the thread before reload
    const firstMsg = pageB.locator('div[class*="rounded-2xl"]').first()
    const textBefore = await firstMsg.textContent()

    // Force reload B's tab
    await pageB.reload()
    await pageB.waitForLoadState('networkidle')
    await openFirstConversation(pageB)

    // The same message text must still be present after reload
    if (textBefore) {
      await expect(
        pageB.locator('div').filter({ hasText: textBefore.trim().slice(0, 30) }).first()
      ).toBeVisible({ timeout: 8_000 })
    }
  })
})
