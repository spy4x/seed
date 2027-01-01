import type { BrowserContext } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The interface language: a browser's languages pick the first frame's language, a choice
 * kept on the device before sign-up becomes the account's, the account's language follows the
 * person to a new device and into the admin app, and an operator sees it on the person's screen.
 * The preferences' Language row and the operator's menu switch the page at once. An empty
 * required field's message comes in the app's language, not the browser's.
 * The screens' own switching at once is covered by `libs/ui/shell/i18n.test.tsx`.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const siteBase = "http://site.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

test.describe("the interface language", () => {
  test("a browser that prefers Russian or Arabic gets the sign-in page in it", async ({ browser }) => {
    const russian = await browser.newContext({ locale: "ru-RU" })
    const arabic = await browser.newContext({ locale: "ar-EG" })
    try {
      const page = await russian.newPage()
      await page.goto(`${appBase}/sign-in`)
      await expect(page.locator("[data-e2e=auth-form-submit]")).toHaveText("Войти")
      await expect(page.locator("html")).toHaveAttribute("lang", "ru")
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr")

      const rtl = await arabic.newPage()
      await rtl.goto(`${appBase}/sign-in`)
      await expect(rtl.locator("html")).toHaveAttribute("lang", "ar")
      await expect(rtl.locator("html")).toHaveAttribute("dir", "rtl")
    } finally {
      await russian.close()
      await arabic.close()
    }
  })

  test("an empty required field says so in the app's language, not the browser's", async ({ browser }) => {
    const english = await browser.newContext({ locale: "en-GB" })
    try {
      await english.addInitScript(() => localStorage.setItem("language", "es"))
      const page = await english.newPage()
      await page.goto(`${appBase}/forgot-password`)
      await expect(page.locator("html")).toHaveAttribute("lang", "es")
      const email = page.locator("[data-e2e=forgot-password-email]")
      await page.locator("[data-e2e=forgot-password-submit]").click()
      // preact-ui's Spanish `EnhancedForm.requiredField`, where the browser would say "Please fill
      // out this field."
      await expect.poll(() => email.evaluate((input: HTMLInputElement) => input.validationMessage))
        .toBe("Completa este campo.")
    } finally {
      await english.close()
    }
  })

  test("a language chosen on the device wins over a link's", async ({ browser }) => {
    const english = await browser.newContext({ locale: "en-GB" })
    try {
      await english.addInitScript(() => localStorage.setItem("language", "es"))
      const page = await english.newPage()
      await page.goto(`${appBase}/sign-up?lang=de`)
      await expect(page.locator("html")).toHaveAttribute("lang", "es")
      await expect(page).toHaveURL(`${appBase}/sign-up`)
    } finally {
      await english.close()
    }
  })

  test("a language chosen on the device before sign-in is the account's, on every device and in the admin app", async ({ browser, request }) => {
    // Three sign-ins and the admin app's first load can pass the config's 120 s on a busy host.
    test.setTimeout(240_000)
    const email = `e2e-language-${uuidV7().slice(-8)}@example.com`
    const devices: BrowserContext[] = []
    try {
      const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok(), await signUp.text()).toBe(true)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: email, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      // An English browser whose person picked German and a dark theme on this device before
      // signing in. Set once: every signed-out start wipes the device but the choices it keeps,
      // and sign-in loads the page again right after the record's first save.
      const laptop = await browser.newContext({ locale: "en-GB" })
      devices.push(laptop)
      const page = await laptop.newPage()
      await page.goto(`${appBase}/sign-in`)
      await page.evaluate(() => {
        localStorage.setItem("language", "de")
        localStorage.setItem("theme", "dark")
      })
      await signIn(page, email, password)
      await expect(page.locator("html")).toHaveAttribute("lang", "de")
      await expect(page.getByRole("link", { name: "Notizen" }).first()).toBeVisible()
      // The device still keeps German after its saves: a reload opens in it too.
      await page.reload()
      await expect(page.getByRole("link", { name: "Notizen" }).first()).toBeVisible()

      // A new English device follows the account's language once it signs in.
      const phone = await browser.newContext({ locale: "en-GB" })
      devices.push(phone)
      const other = await phone.newPage()
      await signIn(other, email, password)
      await expect(other.locator("html")).toHaveAttribute("lang", "de")
      await expect(other.getByRole("link", { name: "Notizen" }).first()).toBeVisible()

      // The admin app speaks the operator's language, and shows the person's on their screen.
      const admin = await browser.newContext({ locale: "en-GB" })
      devices.push(admin)
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator("[data-e2e=auth-form-login]").fill(email)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops).toHaveURL(`${adminBase}/`)
      await expect(ops.locator("html")).toHaveAttribute("lang", "de")
      await ops.goto(`${adminBase}/users?q=${encodeURIComponent(email)}`)
      const row = ops.locator("[data-e2e=admin-users-list] tbody tr")
      await expect(row).toHaveCount(1)
      await row.getByRole("link").first().click()
      await expect(ops.locator("[data-e2e=admin-user-preferences-language]")).toContainText(
        "Deutsch",
      )
      await expect(ops.locator("[data-e2e=admin-user-preferences-formats]")).toContainText(
        "bei der Registrierung",
      )

      // Choosing Arabic in the preferences switches the page at once, right to left, unreloaded.
      await page.goto(`${appBase}/profile/region`)
      await page.locator("html").evaluate((html) => html.setAttribute("data-unreloaded", "yes"))
      await page.locator("[data-e2e=preferences-language-change]").click()
      const dialog = page.locator("[data-e2e=language-dialog]")
      await dialog.getByRole("option", { name: "العربية", exact: true }).click()
      await expect(page.locator("html")).toHaveAttribute("lang", "ar")
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
      await expect(page.locator("html")).toHaveAttribute("data-unreloaded", "yes")
      await expect(page.locator("[data-e2e=preferences-language-name]")).toHaveText("العربية")
      await dialog.locator("[data-e2e=language-dialog-done]").click()
      await expect(dialog).toBeHidden()

      // The operator's own menu sets the admin app's language on this device, over the account's.
      await ops.locator("[data-e2e=rail-shell-bottom] [data-e2e=account-menu-button]").click()
      await ops.locator("[data-e2e=account-menu-language]").click()
      await ops.locator("[data-e2e=language-dialog]").getByRole("option", {
        name: "Español",
        exact: true,
      }).click()
      await expect(ops.locator("html")).toHaveAttribute("lang", "es")
    } finally {
      for (const device of devices) await device.close()
      const response = await request.post(`${appBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      expect.soft(response.status(), await response.text()).toBe(200)
    }
  })
})

test.describe("registering from the website", () => {
  test.skip(
    process.env.E2E_SITE !== "1",
    `needs the public website: E2E_SITE=1 deno task e2e:local e2e/i18n.e2e.ts`,
  )

  test("a visitor of the German website gets the app's sign-up form in German", async ({ browser }) => {
    test.setTimeout(120_000)
    const english = await browser.newContext({ locale: "en-GB" })
    try {
      const page = await english.newPage()
      await page.goto(`${siteBase}/de`)
      await page.locator("button[data-e2e=site-search-open]").click()
      const palette = page.locator("dialog[data-e2e=site-search]")
      await palette.getByRole("combobox").fill("Registrieren")
      await palette.getByRole("option", { name: /^Registrieren( |$)/ }).click()
      const submit = page.locator("[data-e2e=auth-form-submit]")
      // The app's first load on this stack can take far longer than one assertion waits by default.
      await expect(submit).toHaveText("Konto erstellen", { timeout: 60_000 })
      await expect(page.locator("html")).toHaveAttribute("lang", "de")
      await expect(page).toHaveURL(`${appBase}/sign-up`)
      await page.reload()
      await expect(submit).toHaveText("Konto erstellen")
    } finally {
      await english.close()
    }
  })
})
