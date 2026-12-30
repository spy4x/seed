import { expectFitsInLanguages, expectNotCovered } from "@jsr/spy4x__preact-playwright"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, submitAuthForm } from "./fixtures/app.ts"
import { currentStep, totpCode } from "./fixtures/totp.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"

test.describe("two-factor sign-in", () => {
  // A trace or failure screenshot could include a setup secret or a recovery code.
  test.use({ trace: "off", screenshot: "off", video: "off" })
  test("signs in with a one-time code after the password step", async ({ page, request }) => {
    // A fresh address each run, so the code mail read below is this run's.
    const email = `e2e-two-factor-${uuidV7().slice(-8)}@example.com`
    const password = "Passw0rd!"
    const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }

    // The route answers 200 also when the user does not exist yet; anything else fails the spec.
    // `soft` in `finally`: a failed cleanup is reported next to the spec's own error, not over it.
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(page.request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)

      // Two-factor auth needs a proven address; the sign-up code proved it.
      await gotoApp(page, "/profile/account", page.locator("[data-e2e=email-state]"))
      await expect(page.locator("[data-e2e=email-state]")).toHaveText("Verified")

      // Turn two-factor auth on through the profile screen and read the secret it shows.
      // Without an authenticator app the page offers Enable only, never Disable next to it.
      await gotoApp(page, "/profile/security", page.locator("[data-e2e=totp-start]"))
      await expect(page.locator("[data-e2e=totp-disable]")).toHaveCount(0)
      await page.locator("[data-e2e=totp-start]").click()
      // Turning it on asks for the password first.
      await page.locator("[data-e2e=totp-start-password]").fill(password)
      await page.locator("[data-e2e=totp-start-submit]").click()
      const secret = (await page.locator("[data-e2e=totp-secret]").innerText()).trim()
      const enrolStep = currentStep()
      await page.locator("[data-e2e=totp-connect-otp]").fill(await totpCode(secret, enrolStep))
      await page.locator("[data-e2e=totp-connect-finish]").click()
      await page.locator("[data-e2e=totp-connect-finish]").waitFor({ state: "detached" })
      const list = page.locator("[data-e2e=recovery-codes]")
      const codes = list.locator("code")
      await expect(page.locator("[data-e2e=recovery-heading]")).toBeFocused()
      await expect(codes).toHaveCount(10)
      const languages = ["ar", "de", "es", "fr", "ja", "pt-BR", "ru", "zh-CN", "en"]
      const chooseLanguage = async (language: string) => {
        const picker = page.locator("[data-e2e=language-dialog]")
        await picker.locator(`[role=option][data-value="${language}"]`).click()
        await expect(page.locator("html")).toHaveAttribute("lang", language)
        await picker.locator("[data-e2e=language-dialog-done]").click()
        await expect(picker).toBeHidden()
      }
      await expectFitsInLanguages(page, {
        languages,
        open: async (language) => {
          await page.keyboard.press("Escape")
          await page.locator("[data-e2e=rail-shell-more]").click()
          await page.locator("[data-e2e=app-shell-sheet-language]").click()
          await chooseLanguage(language)
          await expect(list.locator("ul")).toHaveAttribute("dir", "ltr")
        },
        target: () => list,
      })
      await page.keyboard.press("Escape")
      await page.locator("[data-e2e=recovery-heading]").focus()
      const saved = await codes.allTextContents()
      expect(new Set(saved).size).toBe(10)
      await page.keyboard.press("Tab")
      const download = page.locator("[data-e2e=download-codes]")
      await expect(download).toBeFocused()
      const file = page.waitForEvent("download")
      await page.keyboard.press("Enter")
      const stream = await (await file).createReadStream()
      let text = ""
      for await (const chunk of stream) text += chunk
      expect(text === saved.join("\n")).toBe(true)
      await expect(codes).toHaveCount(10)
      await page.keyboard.press("Tab")
      await expect(page.locator("[data-e2e=saved-codes]")).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(list).toHaveCount(0)
      await expect(page.locator("[data-e2e=totp-disable]")).toBeFocused()
      // Once the app is connected the page offers Disable only.
      await expect(page.locator("[data-e2e=totp-disable]")).toBeVisible()
      await expect(page.locator("[data-e2e=totp-start]")).toHaveCount(0)

      const startChallenge = async () => {
        await page.locator("[data-e2e=account-menu-button]").click()
        await page.getByRole("menuitem", { name: "Sign out" }).click()
        await page.locator("[data-e2e=auth-form-login]").waitFor()
        await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))
        await page.locator("[data-e2e=auth-form-login]").fill(email)
        await page.locator("[data-e2e=auth-form-password]").fill(password)
        await submitAuthForm(page, "/totp", page.locator("[data-e2e=auth-form-code]"))
        // A page for signed-in people sends a session that owes its code to the code page.
        await gotoApp(page, "/profile/security", page.locator("[data-e2e=auth-form-code]"))
        await expect(page).toHaveURL("/totp?next=%2Fprofile%2Fsecurity")
        await page.locator("[data-e2e=use-recovery]").press("Enter")
      }

      await startChallenge()
      const field = page.locator("[data-e2e=recovery-code]")
      await expect(field).toBeFocused()
      await field.press("Enter")
      const error = page.locator("#recovery-code-error")
      await expect(error).toHaveText("Enter a recovery code.")
      await expectFitsInLanguages(page, {
        languages,
        open: async (language) => {
          await page.locator("[data-e2e=public-language]").click()
          await chooseLanguage(language)
          if (language === "ar") {
            await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
            await expect(field).toHaveAttribute("dir", "ltr")
          }
          await expectNotCovered(field)
        },
        target: () => page.locator("main"),
      })
      const rejected =
        "This code is incorrect or has already been used. Check it or try another recovery code."
      await field.fill("wrong")
      await field.press("Enter")
      await expect(error).toHaveText(rejected)
      await expect(field).toBeFocused()
      await field.fill(saved[0])
      await gotoApp(
        page,
        "/profile/security",
        page.locator("[data-e2e=totp-disable]"),
        async () => {
          await field.press("Enter")
          await page.waitForURL("/profile/security")
        },
      )
      await expect(list).toHaveCount(0)

      await startChallenge()
      await field.fill(saved[0])
      await field.press("Enter")
      await expect(error).toHaveText(rejected)
      await page.locator("[data-e2e=use-authenticator]").press("Enter")
      await expect(page.locator("[data-e2e=auth-form-code]")).toBeFocused()
      await gotoApp(page, "/notes", page.locator("[data-e2e=auth-form-code]"))
      await expect(page).toHaveURL("/totp?next=%2Fnotes")
      await expect(page.getByRole("heading", { level: 1, name: "No code needed" }))
        .toHaveCount(0)

      // A code for the step the enrolment used is refused as a replay, so use a later step. The
      // server accepts one step ahead.
      const step = Math.max(currentStep(), enrolStep + 1)
      await page.locator("[data-e2e=auth-form-code]").fill(await totpCode(secret, step))
      await submitAuthForm(
        page,
        "/notes",
        page.getByRole("heading", { level: 1, name: "Notes", exact: true }),
      )

      const me = await page.request.get("/api/auth/me")
      expect(me.status()).toBe(200)
    } finally {
      await cleanup({ soft: true })
    }
  })
})
