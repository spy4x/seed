import type { APIRequestContext, Page } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signedInHome, signedInLanding, signIn } from "./fixtures/app.ts"
import { createGroup, openGroupTab } from "./fixtures/groups.ts"
import { lastMail, nextCode, signUpWithCode } from "./fixtures/sign-up.ts"

// The stack runs with BILLING_REFERRALS=true (infra/scripts/e2e-local.sh).

const apiBase = "http://app.localhost"
const lastMailUrl = `${apiBase}/api/test/last-mail`
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

async function cleanup(request: APIRequestContext, email: string, soft = false): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

/** The referral code the browser keeps, or `null`. */
function keptCode(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const kept = localStorage.getItem("referral")
    return kept === null ? null : (JSON.parse(kept) as { code: string }).code
  })
}

test("a friend who opens the owner's referral link signs up with its code, and the code is then forgotten", async ({ page, browser, request }) => {
  const owner = `e2e-referrer-${uuidV7().slice(-8)}@example.com`
  const friend = `e2e-referred-${uuidV7().slice(-8)}@example.com`
  await cleanup(request, owner)
  await cleanup(request, friend)
  const context = await browser.newContext({ baseURL: apiBase })
  try {
    const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email: owner, password },
    }, { keepFree: true })
    expect(signedUp.ok()).toBe(true)
    await signIn(page, owner, password)
    await page.getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Groups" }).click()
    await createGroup(page, "Club", { keepFree: true })
    await openGroupTab(page, "Billing")

    const section = page.locator("[data-e2e=referral-link]")
    await expect(section.getByRole("heading", { name: "Invite a friend" })).toBeVisible()
    const field = section.getByRole("textbox", { name: "Your referral link" })
    const link = new URL(await field.inputValue())
    expect(link.origin).toBe(new URL(page.url()).origin)
    const [, code] = link.pathname.match(/^\/r\/([0-9a-f-]{36})$/) ?? []
    expect(code).toBeTruthy()
    await expect(section.getByRole("button", { name: "Copy link" })).toBeVisible()

    // Signed out, the link opens sign-up and keeps the code.
    const visitor = await context.newPage()
    await gotoApp(visitor, link.pathname, visitor.locator("[data-e2e=auth-form-login]"))
    await expect(visitor).toHaveURL("/sign-up")
    expect(await keptCode(visitor)).toBe(code)

    const before = await lastMail(request, lastMailUrl, friend)
    await visitor.locator("[data-e2e=auth-form-login]").fill(friend)
    await visitor.locator("[data-e2e=auth-form-password]").fill(password)
    await visitor.locator("[data-e2e=auth-form-submit]").click()
    await visitor.locator("[data-e2e=mailed-code-step-code]")
      .pressSequentially(await nextCode(request, lastMailUrl, friend, before))
    const verify = visitor.waitForRequest((sent) =>
      sent.url().endsWith("/api/auth/password/sign-up/verify")
    )
    await visitor.locator("[data-e2e=mailed-code-step-code]").press("Enter")
    expect((await verify).postDataJSON()).toMatchObject({ referral: code })
    await visitor.waitForURL(signedInLanding())
    await expect.poll(() => keptCode(visitor)).toBeNull()

    // Signed in, the link goes home and keeps nothing.
    await gotoApp(page, link.pathname, page.locator("[data-e2e=shell-ws-status]"))
    await expect(page).toHaveURL(signedInHome())
    expect(await keptCode(page)).toBeNull()
  } finally {
    await context.close()
    await cleanup(request, owner, true)
    await cleanup(request, friend, true)
  }
})
// Temporary: CI measurement, reverted by the next commit.
