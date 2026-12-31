import type { APIRequestContext, Locator } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expectNotCovered } from "@jsr/spy4x__preact-playwright"
import { expectTabStaysIn, gotoApp, openProfile, signIn } from "./fixtures/app.ts"
import { mailedCode, signUpWithCode } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const newPassword = "N3w-Passw0rd"

async function expectActions(first: Locator, second: Locator): Promise<void> {
  for (const action of [first, second]) {
    await expect(action).toBeInViewport({ ratio: 1 })
    await expectNotCovered(action)
    await action.click({ trial: true })
  }
}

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

    // Leave four devices for the review after removing one in Security.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("WebAuthn.enable")
    await signIn(page, email, password)
    await openProfile(page, "security")
    for (const count of [1, 2, 3, 4, 5]) {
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
      await page.locator("[data-e2e=sign-in-method-add-passkey]").click()
      await page.locator("[data-e2e=sign-in-method-link-password]").fill(password)
      await page.locator("[data-e2e=sign-in-method-link-submit]").click()
      await expect(page.locator("[data-e2e=sign-in-method-passkey]")).toHaveCount(count)
      await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
    }

    const desktop = page.viewportSize()!
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator(`[data-e2e^=sign-in-method-remove-passkey-]`).first().click()
    const unlink = page.locator(`[data-e2e=sign-in-method-unlink-confirm]`)
    const proof = unlink.locator(`input[type=password]`)
    const submit = unlink.locator(`[data-e2e=sign-in-method-unlink-submit]`)
    await proof.fill(`wrong password`)
    await submit.click()
    const wrong = `Wrong password. Try again.`
    await expect(proof).toHaveAccessibleDescription(wrong)
    await expect(unlink.locator(`[aria-live=polite]`)).toContainText([wrong])
    await expect(proof).toBeFocused()
    await expectActions(unlink.getByRole(`button`, { name: `Cancel`, exact: true }), submit)
    await proof.fill(password)
    await submit.click()
    await expect(page.locator(`[data-e2e=sign-in-method-passkey]`)).toHaveCount(4)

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
    const intro = dialog.locator("[data-e2e=sign-in-review-intro]")
    for (let visit = 0; visit < 2; visit++) {
      await review.press("Enter")
      // The form takes focus just after it draws: pressed sooner, Enter misses the link.
      await expect(intro).toBeFocused()
      await dialog.locator("[data-e2e=sign-in-review-security]").press("Enter")
      await expect(dialog).toBeHidden()
      await expect(page).toHaveURL("/profile/security")
      await expect(page.locator("main h1")).toBeFocused()
    }
    await gotoApp(page, "/notes", review)
    await review.press("Enter")
    await expect(intro).toBeFocused()
    await expect(dialog.locator("[data-e2e=sign-in-review-list] li")).toHaveCount(4)
    await expect(dialog.locator("[data-e2e=sign-in-review-list]")).toContainText("Passkey")
    await expectTabStaysIn(page, "[data-e2e=sign-in-review-dialog]")

    // Escape means later: the notice stays, and the password typed so far is forgotten.
    await field.fill("half a password")
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(review).toBeFocused()
    await review.press("Enter")
    await expect(intro).toBeFocused()
    await expect(field).toHaveValue("")

    const keep = dialog.locator("[data-e2e=sign-in-review-keep]")
    const remove = dialog.locator("[data-e2e=sign-in-review-remove]")
    /** Hold the request until focus has settled with the controls disabled. */
    const answer = async (choice: Locator) => {
      await expect(choice).toBeFocused()
      const held = Promise.withResolvers<void>()
      await page.route("**/api/auth/methods/review", async (route) => {
        await held.promise
        await route.continue()
      }, { times: 1 })
      try {
        await page.keyboard.press("Enter")
        await expect(choice).toBeDisabled()
        await expect(intro).toBeFocused()
      } finally {
        held.resolve()
      }
    }
    await keep.press("Enter")
    await expect(field).toBeFocused()
    await field.fill("not the password")
    await page.keyboard.press("Tab")
    await answer(keep)
    await expect(field).toHaveAccessibleDescription(/Wrong password\. Try again\./)
    await expect(dialog.locator(`[aria-live=polite]`)).toContainText([wrong])
    await expect(field).toBeFocused()
    await expect(field).toHaveValue("not the password")
    await expectActions(keep, remove)

    await field.fill(newPassword)
    await page.keyboard.press("Enter")
    await expect(field).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(field).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(keep).toBeFocused()
    await page.keyboard.press("Tab")
    await answer(remove)
    await expect(page.locator("[data-e2e=sign-in-review-removed]")).toBeVisible()
    await expect(dialog).toBeHidden()
    await expect(notice).toHaveCount(0)
    await expect(page.locator("main h1")).toBeFocused()

    await page.setViewportSize(desktop)
    await openProfile(page, "security")
    await expect(page.locator("[data-e2e=sign-in-method-add-passkey]")).toBeVisible()
    await expect(page.locator("[data-e2e=sign-in-method-passkey]")).toHaveCount(0)
    await expect(notice).toHaveCount(0)
  } finally {
    await cleanup(request, email, true)
  }
})
