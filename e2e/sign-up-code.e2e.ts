import type { APIRequestContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, SIGNED_IN_LANDING } from "./fixtures/app.ts"
import { lastMail, type Mail, nextCode } from "./fixtures/sign-up.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

const apiBase = "http://app.localhost"
const lastMailUrl = `${apiBase}/api/test/last-mail`
const password = "Passw0rd!"

async function cleanup(request: APIRequestContext, email: string, soft = false): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

/** Sends the sign-up form for `email` and answers the code mailed for it, newer than `before`. */
async function askForCode(
  page: Page,
  request: APIRequestContext,
  email: string,
  before: Mail | null,
): Promise<string> {
  await gotoApp(page, "/sign-up", page.locator("[data-e2e=auth-form-login]"))
  await page.locator("[data-e2e=auth-form-login]").fill(email)
  await page.locator("[data-e2e=auth-form-password]").fill(password)
  await page.locator("[data-e2e=auth-form-submit]").click()
  await expect(page.getByRole("heading", { level: 1, name: "Check your inbox" })).toBeVisible()
  return await nextCode(request, lastMailUrl, email, before)
}

/** Checks that the page shows the label written in the newest mail to `email`, its own. */
async function expectSameLabel(page: Page, request: APIRequestContext, email: string) {
  const label = page.locator("[data-e2e=sign-up-code-label]")
  await expect(label).toHaveText(/^\p{Extended_Pictographic}{3}$/u)
  const mail = await lastMail(request, lastMailUrl, email)
  const shown = (await label.textContent())!
  // After the code, which stays the second paragraph.
  expect(mail!.text.split(`\n\n`).findIndex((paragraph) => paragraph.includes(shown)))
    .toBeGreaterThan(1)
}

test(`sign-up puts focus on the email the server refused`, async ({ page }) => {
  const email = page.locator(`[data-e2e=auth-form-login]`)
  await gotoApp(page, `/sign-up`, email)
  await email.fill(`ada@example`)
  await page.locator(`[data-e2e=auth-form-password]`).fill(password)
  await page.locator(`[data-e2e=auth-form-submit]`).click()
  await expect(page.locator(`[data-e2e=auth-form-error]`)).toHaveText(
    `Enter a valid e-mail address`,
  )
  expect(await email.getAttribute(`aria-invalid`)).toBe(`true`)
  await expect(email).toBeFocused()
  await expect(email).toHaveAccessibleDescription(`Enter a valid e-mail address`)
})

test(`sign-up puts focus on the blank email after Start again`, async ({ page }) => {
  const restart = page.getByRole(`link`, { name: `Start again` })
  await gotoApp(page, `/sign-up/code?next=%2Fprofile`, restart)
  await restart.press(`Enter`)
  await expect(page).toHaveURL(`/sign-up?next=%2Fprofile`)
  const email = page.locator(`[data-e2e=auth-form-login]`)
  await expect(email).toHaveValue(``)
  await expect(email).toBeFocused()
})

test("the first sign-up code makes a new one wait, also after a reload", async ({ page, request }) => {
  const email = `e2e-sign-up-wait-${uuidV7().slice(-8)}@example.com`
  await cleanup(request, email)
  try {
    await askForCode(page, request, email, await lastMail(request, lastMailUrl, email))
    await expect(page.locator("[data-e2e=resend-button-waiting]")).toBeVisible()
    await expect(page.locator("[data-e2e=resend-button-send]")).toHaveCount(0)

    await page.reload()
    await expect(page.locator("[data-e2e=mailed-code-step-code]")).toBeVisible()
    await expect(page.locator("[data-e2e=resend-button-waiting]")).toBeVisible()
    await expect(page.locator("[data-e2e=resend-button-send]")).toHaveCount(0)
  } finally {
    await cleanup(request, email, true)
  }
})

test("a code page that could not load opens the code form from the keyboard, with no new mail", async ({ page, request }) => {
  test.setTimeout(120_000)
  const email = `e2e-sign-up-retry-${uuidV7().slice(-8)}@example.com`
  await cleanup(request, email)
  try {
    const before = await lastMail(request, lastMailUrl, email)
    await gotoApp(page, "/sign-up?next=%2Fprofile", page.locator("[data-e2e=auth-form-login]"))
    // The form's POST passes; only the code page's read of the waiting sign-up fails.
    await page.route(
      "**/api/auth/password/sign-up",
      (route) =>
        route.request().method() === "GET" ? route.abort("internetdisconnected") : route.fallback(),
    )
    await page.locator("[data-e2e=auth-form-login]").fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page.locator("[data-e2e=sign-up-code] [role=alert]"))
      .toHaveText("Can't reach the server. Try again.")
    await nextCode(request, lastMailUrl, email, before)
    const mailed = await lastMail(request, lastMailUrl, email)

    await page.unroute("**/api/auth/password/sign-up")
    await page.locator("[data-e2e=sign-up-code-retry]").focus()
    await page.keyboard.press("Enter")

    await expect(page.locator("[data-e2e=mailed-code-step-code]")).toBeFocused()
    await expect(page).toHaveURL("/sign-up/code?next=%2Fprofile")
    expect(await lastMail(request, lastMailUrl, email)).toEqual(mailed)
  } finally {
    await cleanup(request, email, true)
  }
})

test("two sign-ups of one address: each page shows its own mail's label, the first code signs in, the second finds the account and hands the address to sign-in", async ({ browser, request }) => {
  // A fresh address each run: each sign-up spends one of the client's three code mails an hour.
  const email = `e2e-sign-up-race-${uuidV7().slice(-8)}@example.com`
  await cleanup(request, email)
  const first = await browser.newContext({ baseURL: apiBase })
  const second = await browser.newContext({ baseURL: apiBase })
  try {
    const firstPage = await first.newPage()
    const secondPage = await second.newPage()
    const firstCode = await askForCode(
      firstPage,
      request,
      email,
      await lastMail(request, lastMailUrl, email),
    )
    // Each page shows the label of the mail that answers it, so the owner can tell them apart.
    await expectSameLabel(firstPage, request, email)
    const secondCode = await askForCode(
      secondPage,
      request,
      email,
      await lastMail(request, lastMailUrl, email),
    )
    await expectSameLabel(secondPage, request, email)

    await firstPage.locator("[data-e2e=mailed-code-step-code]").pressSequentially(firstCode)
    await gotoApp(
      firstPage,
      "/notes",
      firstPage.locator("[data-e2e=shell-ws-status]"),
      async () => {
        await firstPage.locator("[data-e2e=mailed-code-step-code]").press("Enter")
        await firstPage.waitForURL(SIGNED_IN_LANDING)
      },
    )

    await secondPage.locator("[data-e2e=mailed-code-step-code]").pressSequentially(secondCode)
    await secondPage.locator("[data-e2e=mailed-code-step-code]").press("Enter")
    await expect(secondPage.getByRole("heading", { level: 1, name: "You already have an account" }))
      .toBeVisible()
    const signIn = secondPage.locator("[data-e2e=sign-up-exists-sign-in]")
    await expect(signIn).toBeFocused()
    await signIn.click()
    await expect(secondPage).toHaveURL("/sign-in")
    await expect(secondPage.locator("[data-e2e=auth-form-login]")).toHaveValue(email)
    await expect(secondPage.locator("[data-e2e=auth-form-password]")).toBeFocused()
  } finally {
    await first.close()
    await second.close()
    await cleanup(request, email, true)
  }
})
