import type { APIRequestContext } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expectTabStaysIn, gotoApp, openProfile, signIn } from "./fixtures/app.ts"
import { mailedCode, signUpWithCode } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const newPassword = "N3w-Passw0rd"

async function cleanup(request: APIRequestContext, email: string, soft = false): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

test("after a reset a person reviews their other ways in and removes them all", async ({ page, request }) => {
  const email = `e2e-review-${uuidV7().slice(-8)}@example.com`
  await cleanup(request, email)
  try {
    const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    })
    expect(signUp.ok(), await signUp.text()).toBe(true)

    // Chromium's virtual authenticator, a device that verifies the person at once. It leaves again
    // before the sign-in page, whose autofill would sign in with the passkey by itself.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("WebAuthn.enable")
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    await signIn(page, email, password)
    await openProfile(page, "security")
    await page.locator("[data-e2e=sign-in-method-add-passkey]").click()
    await page.locator("[data-e2e=sign-in-method-link-password]").fill(password)
    await page.locator("[data-e2e=sign-in-method-link-submit]").click()
    await expect(page.locator("[data-e2e=sign-in-method-passkey]")).toBeVisible()
    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })

    const notice = page.locator("[data-e2e=sign-in-review-notice]")
    await expect(notice).toHaveCount(0)

    await page.context().clearCookies()
    await gotoApp(page, "/forgot-password", page.locator("[data-e2e=forgot-password-email]"))
    await page.locator("[data-e2e=forgot-password-email]").fill(email)
    await page.locator("[data-e2e=forgot-password-submit]").click()
    const code = page.locator("[data-e2e=mailed-code-step-code]")
    await expect(code).toBeFocused()
    await code.pressSequentially(
      await mailedCode(
        request,
        `${apiBase}/api/test/last-mail`,
        email,
        "Your code to reset your password",
      ),
    )
    await code.press("Enter")
    await page.locator("[data-e2e=reset-password-new]").fill(newPassword)
    await page.locator("[data-e2e=reset-password-submit]").click()
    await expect(page.locator("[data-e2e=reset-password-done]")).toBeVisible()
    await signIn(page, email, newPassword)

    const review = notice.locator("[data-e2e=sign-in-review-open]")
    const dialog = page.locator("[data-e2e=sign-in-review-dialog]")
    const field = dialog.locator("[data-e2e=sign-in-review-password]")
    await review.press("Enter")
    await expect(dialog.locator("[data-e2e=sign-in-review-intro]")).toBeFocused()
    await expect(dialog.locator("[data-e2e=sign-in-review-list] li")).toHaveCount(1)
    await expect(dialog.locator("[data-e2e=sign-in-review-list]")).toContainText("Passkey")
    await expectTabStaysIn(page, "[data-e2e=sign-in-review-dialog]")

    // Escape means later: the notice stays, and the password typed so far is forgotten.
    await field.fill("half a password")
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(review).toBeFocused()
    await review.press("Enter")
    await expect(field).toHaveValue("")

    await field.fill("not the password")
    await dialog.locator("[data-e2e=sign-in-review-remove]").click()
    await expect(dialog.getByRole("alert")).toBeVisible()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue("not the password")

    await field.fill(newPassword)
    await field.press("Enter")
    await expect(dialog.locator("[data-e2e=sign-in-review-keep]")).toBeFocused()
    await dialog.locator("[data-e2e=sign-in-review-remove]").press("Enter")
    await expect(page.locator("[data-e2e=sign-in-review-removed]")).toBeVisible()
    await expect(dialog).toBeHidden()
    await expect(notice).toHaveCount(0)
    await expect(page.locator("main h1")).toBeFocused()

    await openProfile(page, "security")
    await expect(page.locator("[data-e2e=sign-in-method-add-passkey]")).toBeVisible()
    await expect(page.locator("[data-e2e=sign-in-method-passkey]")).toHaveCount(0)
    await expect(notice).toHaveCount(0)
  } finally {
    await cleanup(request, email, true)
  }
})
