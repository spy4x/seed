import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, openProfile, signIn } from "./fixtures/app.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

test("a person turns the digest on, picks a weekday and an hour, and it survives a reload; an operator turns it off and the audit shows it", async ({ browser, request }) => {
  // Two sign-ups by code, two browsers and a reload: longer than the default 30 seconds.
  test.setTimeout(120_000)
  const personEmail = `e2e-digest-ada-${uuidV7().slice(-8)}@example.com`
  const operatorEmail = `e2e-digest-ops-${uuidV7().slice(-8)}@example.com`
  const signUp = (email: string) =>
    signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    })
  const cleanup = async (email: string) => {
    const response = await request.post(`${appBase}/api/test/cleanup-user`, {
      data: { login: email },
    })
    expect.soft(response.status(), await response.text()).toBe(200)
  }
  const person = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "en-GB" })
  const operator = await browser.newContext({ baseURL: adminBase })
  try {
    expect((await signUp(personEmail)).ok()).toBe(true)
    expect((await signUp(operatorEmail)).ok()).toBe(true)
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: operatorEmail, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    // The person turns it on for Friday at 18:00 and sees when the next one goes.
    const page = await person.newPage()
    await signIn(page, personEmail, password)
    await openProfile(page, "notifications")
    await expect(page.locator("[data-e2e=digest-weekday]")).toHaveCount(0)
    await page.locator("[data-e2e=digest-on] [role=switch]").click()
    await page.locator("[data-e2e=digest-weekday]").selectOption({ label: "Friday" })
    await page.locator("[data-e2e=digest-hour]").selectOption({ label: "18:00" })
    await page.locator("[data-e2e=digest-save]").click()
    await expect(page.locator("[data-e2e=digest-next]")).toBeVisible()

    // A reload shows the same choice, read from the server.
    await page.reload()
    await expect(page.locator("[data-e2e=digest-weekday]")).toHaveValue("5")
    await expect(page.locator("[data-e2e=digest-hour]")).toHaveValue("18")
    await expect(page.locator("[data-e2e=digest-time-zone] input")).toHaveValue(/Berlin/)

    // The operator finds it on the person's Notifications tab and turns it off after a confirm.
    const ops = await operator.newPage()
    await ops.goto(`${adminBase}/sign-in`)
    await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
    await ops.locator("[data-e2e=auth-form-password]").fill(password)
    await ops.locator("[data-e2e=auth-form-submit]").click()
    await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
    await ops.goto(`${adminBase}/users?q=${encodeURIComponent(personEmail)}`)
    await ops.locator("[data-e2e=admin-users-list] a", { hasText: personEmail }).click()
    await ops.getByRole("tab", { name: "Notifications" }).click()
    const digest = ops.locator("[data-e2e=admin-person-digest]")
    await expect(digest).toContainText("Friday")
    await ops.locator("[data-e2e=admin-person-digest-off]").click()
    await ops.locator("[data-e2e=admin-person-digest-confirm]").click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Weekly digest turned off.")
    await expect(digest).toContainText("The weekly digest is off.")
    await expect(digest).toBeFocused()

    // The person's activity names it, and the person's own screen shows it off.
    await ops.reload()
    await ops.getByRole("tab", { name: "Activity" }).click()
    await expect(ops.locator("[data-e2e=admin-user-audits]"))
      .toContainText("Weekly digest turned off by an operator")
    await page.reload()
    await expect(page.locator("[data-e2e=digest-weekday]")).toHaveCount(0)
  } finally {
    await person.close()
    await operator.close()
    await cleanup(personEmail)
    await cleanup(operatorEmail)
  }
})

test("a forged digest link asks first, then says it is not recognised", async ({ page }) => {
  await gotoApp(
    page,
    "/digest/unsubscribe?token=forged",
    page.locator("[data-e2e=digest-unsubscribe-submit]"),
  )
  await page.locator("[data-e2e=digest-unsubscribe-submit]").click()
  await expect(page.locator("[data-e2e=digest-unsubscribe-not-recognised]")).toBeVisible()
})

test("a digest link without a token is not recognised, and posts nothing", async ({ page }) => {
  const posts: string[] = []
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url())
  })

  await gotoApp(
    page,
    "/digest/unsubscribe",
    page.locator("[data-e2e=digest-unsubscribe-not-recognised]"),
  )

  expect(posts.filter((url) => url.includes("/api/weekly-digest/"))).toEqual([])
})
// Temporary: CI measurement, reverted by the next commit.
