import type { APIRequestContext, BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The admin app's blog upload tokens: an operator opens the page from the API tokens page's menu,
 * creates a token and sees its secret once, sees when it was last used, and revokes it, after which
 * the token opens nothing.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

/**
 * Calls an upload route with only the token: a made-up post only changes what comes after the
 * token. The call goes from the admin page, because the browser resolves `admin.localhost` but
 * the CI container's Node resolver does not, and it sends no cookies, so the operator's session
 * cannot stand in for the token.
 */
async function callWithToken(
  page: Page,
  secret: string,
): Promise<{ status: number; body: string }> {
  const route = `/api/admin/blog/posts/${uuidV7()}/videos/video/uploads/${uuidV7()}/parts`
  return await page.evaluate(async ({ route, secret }) => {
    const response = await fetch(route, {
      credentials: `omit`,
      headers: { authorization: `Bearer ${secret}` },
    })
    return { status: response.status, body: await response.text() }
  }, { route, secret })
}

async function cleanup(request: APIRequestContext, email: string) {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

test.describe("the admin app's blog upload tokens", () => {
  test("an operator creates a token, sees it once, sees its last use and revokes it", async ({ browser, request }) => {
    const email = `e2e-upload-tokens-${uuidV7().slice(-8)}@example.com`
    const name = `Studio ${uuidV7().slice(-6)}`
    let admin: BrowserContext | null = null
    try {
      const signedUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signedUp.ok(), await signedUp.text()).toBe(true)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: email, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({
        baseURL: adminBase,
        permissions: ["clipboard-read", "clipboard-write"],
      })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator("[data-e2e=auth-form-login]").fill(email)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()

      // No rail entry: the page opens from the API tokens page's "More actions".
      await ops.getByRole("navigation", { name: "Admin sections" })
        .getByRole("link", { name: "API tokens" }).click()
      await ops.locator("[data-e2e=admin-api-tokens-menu]").click()
      await ops.locator("[data-e2e=admin-api-tokens-upload]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/upload`)
      await expect(ops.getByRole("heading", { level: 1 })).toHaveText("Blog upload tokens")

      // Creating is a page: name, lifetime and the operator's password.
      await ops.locator("[data-e2e=admin-upload-tokens-new]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/upload/new`)
      await ops.locator("[data-e2e=admin-upload-token-name-input]").fill(name)
      await ops.locator("[data-e2e=admin-upload-token-expiry]").getByText("30 days").click()
      await ops.locator("[data-e2e=admin-upload-token-password]").fill(password)
      await ops.locator("[data-e2e=admin-upload-token-create]").click()

      // The secret shows once, with a copy button.
      const shown = ops.locator("[data-e2e=admin-upload-token-secret]")
      await expect(shown).toContainText("tpu_")
      const secret = (await shown.textContent())?.match(/tpu_[A-Za-z0-9_-]+/)?.[0]
      expect(secret).toBeTruthy()
      await shown.getByRole("button", { name: "Copy" }).click()
      expect(await ops.evaluate(() => navigator.clipboard.readText())).toBe(secret)
      await ops.locator("[data-e2e=admin-upload-token-done]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/upload`)
      await expect(ops.locator("body")).not.toContainText(secret!)

      // The list names the token, made by this operator, never used yet.
      const row = ops.locator("[data-e2e=admin-upload-tokens-list] tr", { hasText: name })
      await expect(row).toContainText("You")
      await expect(row).toContainText("Never")

      // A call with the token records its use; the page shows it once read again.
      const used = await callWithToken(ops, secret!)
      expect(used.status, used.body).not.toBe(401)
      await ops.reload()
      await expect(row).toBeVisible()
      await expect(row).not.toContainText("Never")

      // Revoke confirms, then the token is gone from the list and opens nothing.
      await row.getByRole("button", { name: `Revoke ${name}` }).click()
      await ops.locator("[data-e2e=admin-upload-tokens-confirm]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText(`${name} revoked.`)
      await expect(row).toHaveCount(0)
      const refused = await callWithToken(ops, secret!)
      expect(refused.status, refused.body).toBe(401)
    } finally {
      await admin?.close()
      await cleanup(request, email)
    }
  })
})
// Temporary: CI measurement, reverted by the next commit.
