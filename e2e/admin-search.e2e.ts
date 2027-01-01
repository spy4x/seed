import { type APIRequestContext, type BrowserContext, type Page } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * Admin Search insights: a signed-in user searches in the SPA palette (one matching query where
 * they pick a result, one query that finds nothing), then an operator opens admin → Search
 * insights, checks both sections, copies the zero-result query as an alias idea, and verifies
 * the 390 px mobile layout fits without horizontal overflow.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": `same-origin` }
const password = `Passw0rd!`
const OPERATOR = 2

function address(name: string): string {
  return `e2e-admin-search-${name}-${uuidV7().slice(-8)}@example.com`
}

async function cleanup(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

async function openSearchInsights(admin: BrowserContext, email: string): Promise<Page> {
  const ops = await admin.newPage()
  const login = ops.locator(`[data-e2e=auth-form-login]`)
  await gotoApp(ops, `${adminBase}/sign-in`, login)
  await login.fill(email)
  await ops.locator(`[data-e2e=auth-form-password]`).fill(password)
  await ops.locator(`[data-e2e=auth-form-submit]`).click()
  await expect(ops).toHaveURL(`${adminBase}/`)
  await ops.getByRole(`navigation`, { name: `Admin sections` })
    .getByRole(`link`, { name: `Search insights` }).click()
  await expect(ops).toHaveURL(`${adminBase}/search`)
  await expect(ops.locator(`[data-e2e=admin-search-title]`)).toHaveText(`Search insights`)
  return ops
}

test(`operator sees SPA palette searches in Top searches and Found nothing, and copies an alias idea`, async ({ browser, page, request }) => {
  const operatorEmail = address(`ops`)
  const userEmail = address(`user`)
  const runId = uuidV7().slice(-6)
  // Prefix with `>` (command mode) so the palette shows zero results instead of "Create" rows.
  const missQuery = `>zzmiss${runId}`
  let admin: BrowserContext | null = null
  try {
    for (const email of [operatorEmail, userEmail]) {
      const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok(), await signUp.text()).toBe(true)
      expect((await request.post(`${appBase}/api/auth/sign-out`, { headers })).ok()).toBe(true)
    }
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: operatorEmail, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    // 1. User runs a matching palette search and picks a result.
    await signIn(page, userEmail, password)
    await expect(page.getByRole(`heading`, { level: 1 })).toBeVisible()
    const palette = page.locator(`[data-e2e=search]`)
    const field = palette.getByRole(`combobox`)

    await page.keyboard.press(`Control+k`)
    await expect(field).toBeFocused()
    const hitPosted = page.waitForResponse((res) =>
      res.url().endsWith(`/api/search-events`) && res.request().method() === `POST`
    )
    await field.fill(`settings`)
    await palette.getByRole(`option`).first().click()
    expect((await hitPosted).status()).toBe(204)

    // 2. User runs a zero-result palette search and closes with Escape.
    // Wait for the dialog's `close` event (next frame after hide) before reopening, as in
    // e2e/palette-commands.e2e.ts `dialogsClosed`.
    await expect(palette).toBeHidden()
    await expect.poll(() => page.evaluate(() => document.querySelector(`dialog[open]`) === null))
      .toBe(true)
    await page.evaluate(() => new Promise((frame) => requestAnimationFrame(frame)))
    await page.keyboard.press(`Control+k`)
    await expect(field).toBeFocused()
    const missPosted = page.waitForResponse((res) =>
      res.url().endsWith(`/api/search-events`) && res.request().method() === `POST`
    )
    await field.fill(missQuery)
    await expect(palette).toContainText(`Nothing matches.`)
    await page.keyboard.press(`Escape`)
    expect((await missPosted).status()).toBe(204)

    // 3. Operator checks Search insights in admin.
    admin = await browser.newContext({ baseURL: adminBase })
    await admin.grantPermissions([`clipboard-read`, `clipboard-write`])
    const ops = await openSearchInsights(admin, operatorEmail)

    const foundNothing = ops.locator(`[data-e2e=admin-search-found-nothing]`)
    await expect(foundNothing).toContainText(missQuery)

    const top = ops.locator(`[data-e2e=admin-search-top]`)
    await expect(top).toContainText(`settings`)
    await expect(top).toContainText(missQuery)

    const positions = ops.locator(`[data-e2e=admin-search-positions]`)
    await expect(positions).toContainText(`Picked position`)

    // Copy the zero-result query as an alias idea.
    const row = ops.locator(`[data-e2e=admin-search-found-nothing-row]`).filter({
      hasText: missQuery,
    })
    const copyButton = row.locator(`[data-e2e=admin-search-copy-alias]`)
    await copyButton.click()
    await expect(copyButton).toContainText(`Copied`)
    const clipboard = await ops.evaluate(() => navigator.clipboard.readText())
    expect(clipboard).toBe(missQuery)

    // 4. Verify 390 px mobile layout has no horizontal overflow.
    await ops.setViewportSize({ width: 390, height: 844 })
    const overflow = await ops.evaluate(
      () => document.documentElement.scrollWidth - globalThis.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  } finally {
    await admin?.close()
    await cleanup(request, operatorEmail)
    await cleanup(request, userEmail)
  }
})
