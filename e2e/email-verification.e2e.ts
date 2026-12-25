import type { APIRequestContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, SIGNED_IN_LANDING, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import {
  CODE_SUBJECTS,
  lastMail,
  nextCode,
  refusedCodeSelected,
  signUpWithCode,
} from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"
const password = "Passw0rd!"
const CODE_SUBJECT = CODE_SUBJECTS.en

async function cleanup(request: APIRequestContext, email: string, soft = false): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

/** The code in the newest code mail to `email`, once the worker sent it. */
async function codeFor(request: APIRequestContext, email: string): Promise<string> {
  let text = ""
  await expect.poll(async () => {
    const response = await request.post(`${apiBase}/api/test/last-mail`, { data: { email } })
    if (!response.ok()) return response.status()
    const mail = (await response.json()) as { subject: string; text: string }
    text = mail.text
    return mail.subject
  }, { timeout: 20_000, message: "the worker mails the code" }).toBe(CODE_SUBJECT)
  // The mail is the request, the code, how long it is valid and what to do if unasked.
  return text.split("\n\n")[1].trim()
}

async function enterCode(page: Page, code: string): Promise<void> {
  await page.locator("[data-e2e=email-code]").fill(code)
  await page.locator("[data-e2e=email-verify]").click()
}

test("a new account proves its address with the mailed code before it exists, then moves to a new one", async ({ page, request }) => {
  // Fresh addresses each run: the per-address limit allows three code mails an hour.
  const id = uuidV7().slice(-8)
  const email = `e2e-verify-${id}@example.com`
  const next = `e2e-verify-next-${id}@example.com`
  await cleanup(request, email)
  await cleanup(request, next)
  try {
    // Sign-up asks for the code before it creates anything; a wrong one is refused there.
    await gotoApp(page, "/sign-up", page.locator("[data-e2e=auth-form-login]"))
    await page.locator("[data-e2e=auth-form-login]").fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    const lastMailUrl = `${apiBase}/api/test/last-mail`
    const before = await lastMail(request, lastMailUrl, email)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page).toHaveURL("/sign-up/code")
    await expect(page.locator("[data-e2e=sign-up-code]")).toContainText(email)
    const code = await nextCode(request, lastMailUrl, email, before)
    const field = page.locator("[data-e2e=mailed-code-step-code]")
    await expect(field).toBeFocused()
    await field.pressSequentially("wrong-00")
    await field.press("Enter")
    await expect(page.getByText("This code is wrong or has expired. Ask for a new one."))
      .toBeVisible()
    await refusedCodeSelected(field, "wrong-00")
    await field.pressSequentially(code)
    await gotoApp(page, "/notes", page.locator("[data-e2e=shell-ws-status]"), async () => {
      await field.press("Enter")
      await page.waitForURL(SIGNED_IN_LANDING)
    })

    // The code proved the address: no page asks for it again.
    await expect(page.locator("[data-e2e=email-banner]")).toHaveCount(0)
    await gotoApp(page, "/profile/account", page.locator("[data-e2e=email-state]"))
    await expect(page.locator("[data-e2e=email-state]")).toHaveText("Verified")

    // A change moves the dialog on to the code mailed to the new address; until the code is
    // entered the account keeps the old one.
    await page.locator("[data-e2e=email-change-open]").click()
    await expect(page.locator("[data-e2e=email-new]")).toBeFocused()
    await page.locator("[data-e2e=email-new]").fill(next)
    await page.locator("[data-e2e=email-password]").fill(password)
    await page.locator("[data-e2e=email-change]").click()
    await expect(page.locator("[data-e2e=email-verify-card]")).toContainText(next)
    await expect(page.locator("[data-e2e=email-code]")).toBeFocused()
    await expect(page.locator("[data-e2e=email-current]")).toContainText(email)

    await enterCode(page, await codeFor(request, next))
    await expect(page.locator("[data-e2e=email-verified]")).toContainText("Email verified")
    await expect(page.locator("[data-e2e=email-change-dialog]")).toBeHidden()
    await expect(page.locator("[data-e2e=email-current]")).toContainText(next)

    // The new address signs in; the old one no longer does.
    await page.locator("[data-e2e=account-menu-button]").click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    // Signing out leaves the profile for plain sign-in: whoever signs in next must not be
    // sent back to this person's page.
    await expect(page).toHaveURL("/sign-in")
    await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))
    await page.locator("[data-e2e=auth-form-login]").fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page.getByText("Invalid e-mail, username or password")).toBeVisible()
    await signIn(page, next, password)
  } finally {
    await cleanup(request, email, true)
    await cleanup(request, next, true)
  }
})

test("a new code's notice is in the page's language, not the server's English", async ({ page, request }) => {
  const id = uuidV7().slice(-8)
  const email = `e2e-resend-${id}@example.com`
  const next = `e2e-resend-next-${id}@example.com`
  try {
    const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers: { origin: apiBase, "sec-fetch-site": "same-origin" },
      data: { email, password },
    })
    expect(signUp.ok(), await signUp.text()).toBe(true)
    await page.addInitScript(() => localStorage.setItem("language", "de"))
    await signIn(page, email, password)
    await gotoApp(page, "/profile/account", page.locator("[data-e2e=email-change-open]"))
    await page.locator("[data-e2e=email-change-open]").click()
    await page.locator("[data-e2e=email-new]").fill(next)
    await page.locator("[data-e2e=email-password]").fill(password)
    await page.locator("[data-e2e=email-change]").click()
    await expect(page.locator("[data-e2e=email-code]")).toBeFocused()

    await page.locator("[data-e2e=email-send]").click()
    await expect(page.locator("[data-e2e=email-send-notice]")).toHaveText(
      `Ein neuer Code ist an ${next} unterwegs.`,
    )
  } finally {
    await cleanup(request, email, true)
    await cleanup(request, next, true)
  }
})

test("a link to the address dialog opens it once, focused on the new address, and a reload leaves it shut", async ({ page, request }) => {
  const id = uuidV7().slice(-8)
  const email = `e2e-ask-${id}@example.com`
  try {
    const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers: { origin: apiBase, "sec-fetch-site": "same-origin" },
      data: { email, password },
    })
    expect(signUp.ok(), await signUp.text()).toBe(true)
    await signIn(page, email, password)
    const dialog = page.locator("dialog[data-e2e=email-change-dialog]")
    await gotoApp(page, "/profile/account?email", dialog)

    await expect(page.locator("[data-e2e=email-new]")).toBeFocused()
    await expect(page).toHaveURL("/profile/account")
    await gotoApp(page, "/profile/account", page.locator("[data-e2e=email-change-open]"))
    await expect(dialog).toBeHidden()

    // The same for the code a link asks for, once a new address waits for one.
    await page.locator("[data-e2e=email-change-open]").click()
    await page.locator("[data-e2e=email-new]").fill(`e2e-ask-next-${id}@example.com`)
    await page.locator("[data-e2e=email-password]").fill(password)
    await page.locator("[data-e2e=email-change]").click()
    await expect(page.locator("[data-e2e=email-code]")).toBeFocused()
    await gotoApp(page, "/profile/account?verify", dialog)
    await expect(page.locator("[data-e2e=email-code]")).toBeFocused()
    await expect(page).toHaveURL("/profile/account")
    await gotoApp(page, "/profile/account", page.locator("[data-e2e=email-change-open]"))
    await expect(dialog).toBeHidden()
  } finally {
    await cleanup(request, email, true)
  }
})
// Temporary: CI measurement, reverted by the next commit.
