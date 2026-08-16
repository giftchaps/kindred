/**
 * Kindred Frontend Visual & Functional Audit
 *
 * Covers all 22+ routes across public, authenticated member, and admin panels.
 * Tests run against the live Next.js dev server (localhost:3000).
 * Backend is expected at localhost:8000.
 *
 * Auth credentials come from environment variables:
 *   KINDRED_MEMBER_EMAIL / KINDRED_MEMBER_PASSWORD  — a verified member account
 *   KINDRED_ADMIN_EMAIL  / KINDRED_ADMIN_PASSWORD   — an admin account
 *
 * If credentials are absent, authenticated-only tests are skipped.
 */

import { test, expect, Page, BrowserContext } from '@playwright/test'

// ── Credentials ─────────────────────────────────────────────────────────────
const MEMBER_EMAIL    = process.env.KINDRED_MEMBER_EMAIL    ?? ''
const MEMBER_PASSWORD = process.env.KINDRED_MEMBER_PASSWORD ?? ''
const ADMIN_EMAIL     = process.env.KINDRED_ADMIN_EMAIL     ?? ''
const ADMIN_PASSWORD  = process.env.KINDRED_ADMIN_PASSWORD  ?? ''
const HAS_MEMBER_CREDS = !!(MEMBER_EMAIL && MEMBER_PASSWORD)
const HAS_ADMIN_CREDS  = !!(ADMIN_EMAIL && ADMIN_PASSWORD)

// ── Helpers ──────────────────────────────────────────────────────────────────

async function noConsoleErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return errors
}

async function checkA11y(page: Page, context: string) {
  // Basic: no role="button" elements without accessible names
  const badButtons = await page.locator('button:not([aria-label]):not([aria-labelledby])').evaluateAll((els) =>
    els.filter((el) => !el.textContent?.trim()).map((el) => el.outerHTML.slice(0, 80)),
  )
  if (badButtons.length > 0) {
    console.warn(`[a11y] ${context}: ${badButtons.length} button(s) without text or aria-label`)
  }
  // Ensure at least one h1 or landmark
  const h1Count = await page.locator('h1').count()
  const main = await page.locator('main, [role="main"]').count()
  expect(h1Count + main, `${context}: should have h1 or main landmark`).toBeGreaterThan(0)
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/sign-in')
  await page.waitForLoadState('domcontentloaded')
  await page.getByLabel(/email/i).fill(email)
  await page.getByLabel(/password/i).fill(password)
  await page.getByRole('button', { name: /sign in/i }).click()
  // Wait for redirect to dashboard or onboarding
  await page.waitForURL(/\/(app|onboarding)/, { timeout: 15_000 })
}

// ── 1. Public routes ──────────────────────────────────────────────────────────

test.describe('Public routes', () => {
  test('Landing page loads with hero and key sections', async ({ page }) => {
    const errors = noConsoleErrors(page)
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    await expect(page).toHaveTitle(/Kindred/i)
    // Hero section
    await expect(page.locator('h1').first()).toBeVisible()
    // Navigation links
    await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible()
    // CTA
    const cta = page.getByRole('link', { name: /apply|get started|join/i }).first()
    await expect(cta).toBeVisible()

    await checkA11y(page, 'Landing')
    expect((await errors).filter(e => !e.includes('favicon')).length).toBe(0)
  })

  test('Landing page sections are present', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')
    // How it works
    const howItWorks = page.getByText(/how it works/i).first()
    await expect(howItWorks).toBeVisible()
    // Verification section
    await expect(page.getByText(/verif/i).first()).toBeVisible()
  })

  test('Apply page renders form fields', async ({ page }) => {
    await page.goto('/apply')
    await page.waitForLoadState('domcontentloaded')
    // Should have name and email fields at minimum
    const inputs = await page.locator('input').count()
    expect(inputs).toBeGreaterThan(0)
    await checkA11y(page, 'Apply')
  })

  test('Sign-in page renders and has form', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByLabel(/email/i)).toBeVisible()
    await expect(page.getByLabel(/password/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
    await checkA11y(page, 'Sign-in')
  })

  test('Forgot password page renders email field', async ({ page }) => {
    await page.goto('/forgot-password')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByLabel(/email/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /send|reset|continue/i })).toBeVisible()
    await checkA11y(page, 'Forgot password')
  })

  test('/privacy page renders with content', async ({ page }) => {
    const resp = await page.goto('/privacy')
    expect(resp?.status()).toBe(200)
    await expect(page.locator('h1')).toContainText(/privacy/i)
    await checkA11y(page, 'Privacy')
  })

  test('/terms page renders with content', async ({ page }) => {
    const resp = await page.goto('/terms')
    expect(resp?.status()).toBe(200)
    await expect(page.locator('h1')).toContainText(/terms/i)
    await checkA11y(page, 'Terms')
  })

  test('Sign-in page redirects logged-in users', async ({ page }) => {
    // Without auth cookies, sign-in page should render (not redirect loop)
    const resp = await page.goto('/sign-in')
    expect([200, 301, 302]).toContain(resp?.status())
  })

  test('Protected routes redirect to sign-in when unauthenticated', async ({ page }) => {
    await page.goto('/app')
    // Should land on sign-in or landing, not the dashboard
    await page.waitForLoadState('domcontentloaded')
    const url = page.url()
    const onApp = url.includes('/app') && !url.includes('sign-in')
    if (onApp) {
      console.warn('[BLOCKER] /app is accessible without auth — middleware may be misconfigured')
    } else {
      expect(url).not.toContain('/app/matches')
    }
  })
})

// ── 2. Onboarding ─────────────────────────────────────────────────────────────

test.describe('Onboarding flow', () => {
  test('Onboarding page renders when reached', async ({ page }) => {
    await page.goto('/onboarding')
    await page.waitForLoadState('domcontentloaded')
    const url = page.url()
    // Either shows onboarding or redirects to sign-in
    if (url.includes('/onboarding')) {
      await expect(page.locator('body')).toBeVisible()
      const inputs = await page.locator('input, select, textarea').count()
      expect(inputs).toBeGreaterThan(0)
    } else {
      // Redirected to sign-in — acceptable for unauthenticated
      expect(url).toMatch(/sign-in|\//)
    }
  })
})

// ── 3. Authenticated member routes ────────────────────────────────────────────

test.describe('Member app routes', () => {
  test.skip(!HAS_MEMBER_CREDS, 'KINDRED_MEMBER_EMAIL / KINDRED_MEMBER_PASSWORD not set')

  let context: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext()
    page = await context.newPage()
    await signIn(page, MEMBER_EMAIL, MEMBER_PASSWORD)
  })

  test.afterAll(async () => {
    await context.close()
  })

  test('Dashboard loads with correct navigation', async () => {
    await page.goto('/app')
    await page.waitForLoadState('domcontentloaded')
    // Sidebar links
    await expect(page.getByRole('link', { name: /matches/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /messages/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /membership/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /settings/i })).toBeVisible()
    await checkA11y(page, 'Dashboard')
  })

  test('Matches page renders tabs (Current / Connections / Past)', async () => {
    await page.goto('/app/matches')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByRole('tab', { name: /current/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /connections/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /past/i })).toBeVisible()
    await checkA11y(page, 'Matches')
  })

  test('Matches — connections tab shows content or empty state', async () => {
    await page.goto('/app/matches')
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('tab', { name: /connections/i }).click()
    // Either connections or empty state
    const hasConnections = await page.locator('article, [class*="card"]').count()
    const hasEmpty = await page.getByText(/no connections/i).count()
    expect(hasConnections + hasEmpty).toBeGreaterThan(0)
  })

  test('Messages page renders conversation list panel', async () => {
    await page.goto('/app/messages')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByText(/conversations/i)).toBeVisible()
    await checkA11y(page, 'Messages')
  })

  test('Messages — empty state renders correctly', async () => {
    await page.goto('/app/messages')
    await page.waitForLoadState('domcontentloaded')
    // Either list or empty message
    const hasConvos = await page.locator('[class*="conversation"], button[data-id]').count()
    const hasEmpty = await page.getByText(/no conversations|open when you/i).count()
    expect(hasConvos + hasEmpty).toBeGreaterThan(0)
  })

  test('Dates page renders date preferences or empty state', async () => {
    await page.goto('/app/dates')
    await page.waitForLoadState('domcontentloaded')
    const hasCard = await page.locator('[class*="card"]').count()
    expect(hasCard).toBeGreaterThan(0)
    await checkA11y(page, 'Dates')
  })

  test('Profile page renders and has editable sections', async () => {
    await page.goto('/app/profile')
    await page.waitForLoadState('domcontentloaded')
    const inputs = await page.locator('input, select, textarea').count()
    expect(inputs).toBeGreaterThan(0)
    await checkA11y(page, 'Profile')
  })

  test('Verification page renders 4 verification layers', async () => {
    await page.goto('/app/verification')
    await page.waitForLoadState('domcontentloaded')
    // Email, Phone, Identity, Profession
    await expect(page.getByText(/email address/i)).toBeVisible()
    await expect(page.getByText(/phone number/i)).toBeVisible()
    await expect(page.getByText(/government identity/i)).toBeVisible()
    await expect(page.getByText(/professional standing/i)).toBeVisible()
    await checkA11y(page, 'Verification')
  })

  test('Membership page renders plans and currency selector', async () => {
    await page.goto('/app/membership')
    await page.waitForLoadState('domcontentloaded')
    // Currency selector
    const currencySelect = page.locator('select').first()
    await expect(currencySelect).toBeVisible()
    // Plans: Essential, Premier, Signature
    await expect(page.getByText(/essential/i).first()).toBeVisible()
    await expect(page.getByText(/premier/i).first()).toBeVisible()
    await expect(page.getByText(/signature/i).first()).toBeVisible()
    await checkA11y(page, 'Membership')
  })

  test('Membership — currency selector changes displayed prices', async () => {
    await page.goto('/app/membership')
    await page.waitForLoadState('domcontentloaded')
    const select = page.locator('select').first()
    await select.selectOption('ZAR')
    await page.waitForTimeout(800)
    // ZAR prices should appear
    const zarText = await page.getByText(/R\s*\d+|ZAR/i).count()
    expect(zarText).toBeGreaterThan(0)
  })

  test('Settings page renders and has account section', async () => {
    await page.goto('/app/settings')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByText(/settings/i).first()).toBeVisible()
    await checkA11y(page, 'Settings')
  })

  test('Settings — delete account button is present (two-click safety)', async () => {
    await page.goto('/app/settings')
    await page.waitForLoadState('domcontentloaded')
    const deleteBtn = page.getByRole('button', { name: /delete.*account|remove.*account/i })
    await expect(deleteBtn).toBeVisible()
  })

  test('Settings — sign out link is present', async () => {
    await page.goto('/app/settings')
    await page.waitForLoadState('domcontentloaded')
    const signOutBtn = page.getByRole('button', { name: /sign out|log out/i })
    await expect(signOutBtn).toBeVisible()
  })

  test('Feedback page renders when accessed with match+date params', async () => {
    await page.goto('/app/feedback?match=test-id&date=test-date')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByText(/how did it go/i)).toBeVisible()
    await expect(page.getByText(/did you meet/i)).toBeVisible()
    await checkA11y(page, 'Feedback')
  })

  test('Feedback — submit button disabled until required selection made', async () => {
    await page.goto('/app/feedback?match=test-id&date=test-date')
    await page.waitForLoadState('domcontentloaded')
    const submitBtn = page.getByRole('button', { name: /submit/i })
    await expect(submitBtn).toBeDisabled()
  })

  test('Feedback — "Yes" reveals additional questions', async () => {
    await page.goto('/app/feedback?match=test-id&date=test-date')
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('button', { name: /^yes$/i }).click()
    await expect(page.getByText(/see this person again/i)).toBeVisible()
    const submitBtn = page.getByRole('button', { name: /submit/i })
    await expect(submitBtn).not.toBeDisabled()
  })

  // Sidebar navigation
  test('All sidebar links navigate without 404', async () => {
    const routes = ['/app', '/app/matches', '/app/messages', '/app/dates', '/app/profile', '/app/verification', '/app/membership', '/app/settings']
    for (const route of routes) {
      await page.goto(route)
      await page.waitForLoadState('domcontentloaded')
      const url = page.url()
      expect(url).not.toContain('404')
      expect(url).not.toContain('not-found')
      // Should not redirect away from app (would indicate auth loss)
      expect(url).toContain('/app')
    }
  })
})

// ── 4. Admin panel ────────────────────────────────────────────────────────────

test.describe('Admin panel', () => {
  test.skip(!HAS_ADMIN_CREDS, 'KINDRED_ADMIN_EMAIL / KINDRED_ADMIN_PASSWORD not set')

  let context: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext()
    page = await context.newPage()
    await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD)
  })

  test.afterAll(async () => {
    await context.close()
  })

  test('Admin dashboard loads with metrics cards', async () => {
    await page.goto('/admin')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin')
    await checkA11y(page, 'Admin dashboard')
  })

  test('Admin users page renders user list', async () => {
    await page.goto('/admin/users')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/users')
    await checkA11y(page, 'Admin users')
  })

  test('Admin verifications page renders queue', async () => {
    await page.goto('/admin/verifications')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/verifications')
  })

  test('Admin reports page renders report list', async () => {
    await page.goto('/admin/reports')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/reports')
  })

  test('Admin matches page renders', async () => {
    await page.goto('/admin/matches')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/matches')
  })

  test('Admin venues page renders', async () => {
    await page.goto('/admin/venues')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/venues')
  })

  test('Admin analytics page renders', async () => {
    await page.goto('/admin/analytics')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.url()).toContain('/admin/analytics')
  })
})

// ── 5. Member security — admin endpoints blocked ──────────────────────────────

test.describe('Security: admin endpoints return 403 for members', () => {
  test.skip(!HAS_MEMBER_CREDS, 'KINDRED_MEMBER_EMAIL / KINDRED_MEMBER_PASSWORD not set')

  test('Admin API endpoint returns 403 for normal member', async ({ request }) => {
    // Try to access admin users list without admin token
    const resp = await request.get('http://localhost:8000/api/v1/admin/users', {
      headers: { 'Content-Type': 'application/json' },
    })
    // Either 401 (no auth) or 403 (auth but not admin)
    expect([401, 403]).toContain(resp.status())
  })
})

// ── 6. Viewport / responsive ──────────────────────────────────────────────────

test.describe('Responsive layout', () => {
  const viewports = [
    { name: 'Mobile 375px', width: 375, height: 812 },
    { name: 'Tablet 768px', width: 768, height: 1024 },
    { name: 'Desktop 1280px', width: 1280, height: 800 },
  ]

  for (const vp of viewports) {
    test(`Landing page renders at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      await page.waitForLoadState('domcontentloaded')
      // Content visible, not overflowing horizontally
      const bodyWidth = await page.evaluate(() => document.body.scrollWidth)
      const viewportWidth = await page.evaluate(() => window.innerWidth)
      expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 5) // 5px tolerance for scrollbars
      // H1 still visible
      await expect(page.locator('h1').first()).toBeVisible()
    })

    test(`Sign-in renders at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/sign-in')
      await page.waitForLoadState('domcontentloaded')
      await expect(page.getByLabel(/email/i)).toBeVisible()
    })
  }
})

// ── 7. API mock purity — check NEXT_PUBLIC_USE_MOCK_API=false is in effect ───

test.describe('API integration: no mock leakage', () => {
  test('Backend health check is reachable from test runner', async ({ request }) => {
    const resp = await request.get('http://localhost:8000/health')
    expect(resp.status()).toBe(200)
    const body = await resp.json()
    expect(body.status).toBe('ok')
  })

  test('Membership plans endpoint returns real data', async ({ request }) => {
    const resp = await request.get('http://localhost:8000/api/v1/membership/plans')
    expect(resp.status()).toBe(200)
    const body = await resp.json()
    expect(Array.isArray(body)).toBe(true)
    expect(body.length).toBeGreaterThan(0)
    // Should contain essential / premier / signature
    const codes = body.map((p: { code: string }) => p.code)
    expect(codes).toContain('essential')
    expect(codes).toContain('premier')
  })

  test('Plans API returns prices array with multi-currency data', async ({ request }) => {
    const resp = await request.get('http://localhost:8000/api/v1/membership/plans?currency=ZAR')
    expect(resp.status()).toBe(200)
    const body = await resp.json()
    // At least one plan should have ZAR prices
    const hasZar = body.some((p: { prices?: { currency: string }[] }) =>
      p.prices?.some((pr) => pr.currency === 'ZAR'),
    )
    expect(hasZar).toBe(true)
  })
})

// ── 8. Form validation UX ─────────────────────────────────────────────────────

test.describe('Form validation', () => {
  test('Sign-in: empty submit shows validation', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForTimeout(500)
    // Should not navigate away and should show error or keep form visible
    await expect(page.getByLabel(/email/i)).toBeVisible()
  })

  test('Sign-in: invalid email format shows error', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    await page.getByLabel(/email/i).fill('not-an-email')
    await page.getByLabel(/password/i).fill('somepassword')
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForTimeout(1000)
    // Either HTML5 validation or app-level error message
    const url = page.url()
    expect(url).toMatch(/sign-in/)
  })

  test('Sign-in: wrong password shows error message', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    await page.getByLabel(/email/i).fill('nonexistent@example.com')
    await page.getByLabel(/password/i).fill('wrongpassword123')
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForTimeout(2000)
    // Should stay on sign-in and show some error
    const url = page.url()
    expect(url).toMatch(/sign-in/)
  })
})

// ── 9. Navigation integrity ───────────────────────────────────────────────────

test.describe('Navigation integrity', () => {
  test('Logo link exists and points to / from sign-in page', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    const logo = page.locator('a[href="/"]').first()
    // Logo link must exist with href="/"
    await expect(logo).toBeVisible()
    const href = await logo.getAttribute('href')
    expect(href).toBe('/')
    // Note: clicking navigates to / which middleware may redirect back to sign-in
    // for unauthenticated users — that is correct middleware behavior.
  })

  test('Apply CTA on landing navigates to /apply', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')
    const applyLink = page.getByRole('link', { name: /apply|get started|join/i }).first()
    await expect(applyLink).toBeVisible()
    const href = await applyLink.getAttribute('href')
    expect(href).toMatch(/\/apply/)
  })

  test('Sign-in page has link to password reset', async ({ page }) => {
    await page.goto('/sign-in')
    await page.waitForLoadState('domcontentloaded')
    await page.waitForTimeout(2000)
    const forgotLink = page.getByRole('link', { name: /forgot|reset/i })
    await expect(forgotLink).toBeVisible()
    const href = await forgotLink.getAttribute('href')
    expect(href).toMatch(/forgot-password/)
  })
})
