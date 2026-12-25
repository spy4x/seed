import type { APIRequestContext, BrowserContext } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The admin app's operator tokens: a supervisor opens the page from the API tokens page's menu,
 * creates a read-only token with a role no higher than their own, sees its secret once, and
 * revokes it after a confirmation.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const SUPERVISOR = 3

async function cleanup(request: APIRequestContext, email: string) {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

test.describe("the admin app's operator tokens", () => {
  test("a supervisor creates a read-only token up to their role, sees it once and revokes it", async ({ browser, request }) => {
    const email = `e2e-operator-tokens-${uuidV7().slice(-8)}@example.com`
    const name = `Support bot ${uuidV7().slice(-6)}`
    let admin: BrowserContext | null = null
    try {
      const signedUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signedUp.ok(), await signedUp.text()).toBe(true)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: email, role: SUPERVISOR },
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
      await ops.locator("[data-e2e=admin-api-tokens-operator]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/operator`)
      await expect(ops.getByRole("heading", { level: 1 })).toHaveText("Operator tokens")

      // Creating is a page. The roles stop at the supervisor's own; the lowest and read-only
      // are picked.
      await ops.locator("[data-e2e=admin-operator-tokens-new]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/operator/new`)
      const role = ops.locator("[data-e2e=admin-operator-token-role]")
      await expect(role.getByRole("radio")).toHaveCount(2)
      await expect(role.getByRole("radio", { name: "Operator" })).toBeChecked()
      await expect(role.getByRole("radio", { name: "Supervisor" })).toBeVisible()
      await expect(role.getByRole("radio", { name: "Administrator" })).toHaveCount(0)
      await expect(
        ops.locator("[data-e2e=admin-operator-token-access]").getByRole("radio", {
          name: "Read only",
        }),
      ).toBeChecked()
      await ops.locator("[data-e2e=admin-operator-token-name-input]").fill(name)
      await ops.locator("[data-e2e=admin-operator-token-password]").fill(password)
      await ops.locator("[data-e2e=admin-operator-token-create]").click()

      // The secret shows once, left to right, with a copy button.
      const shown = ops.locator("[data-e2e=admin-operator-token-secret]")
      await expect(shown).toContainText("tpo_")
      const secret = (await shown.textContent())?.match(/tpo_[A-Za-z0-9_-]+/)?.[0]
      expect(secret).toBeTruthy()
      await shown.getByRole("button", { name: "Copy" }).click()
      expect(await ops.evaluate(() => navigator.clipboard.readText())).toBe(secret)
      expect(ops.url()).not.toContain(secret!)
      await ops.locator("[data-e2e=admin-operator-token-done]").click()
      await expect(ops).toHaveURL(`${adminBase}/api-tokens/operator`)
      await expect(ops.locator("body")).not.toContainText(secret!)

      // The list names the token: operator role, read only, made by this supervisor, never used.
      const row = ops.locator("[data-e2e=admin-operator-tokens-list] tr", { hasText: name })
      await expect(row).toContainText("Operator")
      await expect(row).toContainText("Read only")
      await expect(row).toContainText("You")
      await expect(row).toContainText("Never")
      await ops.reload()
      await expect(row).toBeVisible()
      await expect(ops.locator("body")).not.toContainText(secret!)

      // Revoke confirms first, then the token is gone from the list.
      await row.getByRole("button", { name: `Revoke ${name}` }).click()
      await expect(ops.locator("[data-e2e=admin-operator-tokens-dialog]")).toContainText(name)
      await ops.locator("[data-e2e=admin-operator-tokens-confirm]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText(`${name} revoked.`)
      await expect(row).toHaveCount(0)
    } finally {
      await admin?.close()
      await cleanup(request, email)
    }
  })
})
// Temporary: CI measurement, reverted by the next commit.
