import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { pay, signUpWithCode } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

const app = "http://app.localhost"
const admin = "http://admin.localhost"

test("clearing Billing status restores paying groups matching the search", async ({ page, request }) => {
  const email = `admin-billing-${uuidV7()}@example.com`
  const password = "Passw0rd!"
  try {
    const signup = await signUpWithCode(request, `${app}/api/auth/password/sign-up`, {
      headers: { origin: app, "sec-fetch-site": "same-origin" },
      data: { email, password },
    }, { keepFree: true })
    expect(signup.ok(), await signup.text()).toBe(true)
    const promoted = await request.post(`${app}/api/test/set-role`, {
      data: { login: email, role: 4 },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    const selected = await request.get(`${app}/api/groups/selected`)
    const { groupId } = await selected.json()
    await pay(request, app, groupId)

    const login = page.locator("[data-e2e=auth-form-login]")
    await gotoApp(page, `${admin}/sign-in`, login)
    await login.fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page).toHaveURL(`${admin}/`)

    const filters = page.locator("[data-e2e=admin-billing-filters]")
    await gotoApp(page, `${admin}/billing`, filters)
    const search = filters.locator("[data-e2e=filter-search]")
    const count = filters.locator("[data-e2e=admin-billing-count]")
    const rows = page.locator("[data-e2e=admin-billing-list] tbody tr")
    await search.fill(`missing-${email}`)
    await expect(count).toHaveText("0 groups")
    await expect(rows).toHaveCount(0)

    await search.fill(email)
    await expect(count).toHaveText("1 group")
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText(email)

    await filters.locator("[data-e2e=filter-status]").click()
    await page.getByRole("menuitemradio", { name: /^Past due/ }).click()
    await expect(count).toHaveText("0 groups")
    await expect(rows).toHaveCount(0)

    await filters.getByRole("button", { name: "Clear filters" }).click()
    await expect(count).toHaveText("1 group")
    await expect(search).toHaveValue(email)
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText(email)
  } finally {
    const cleanup = await request.post(`${app}/api/test/cleanup-user`, { data: { login: email } })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
