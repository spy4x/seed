import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

const app = "http://app.localhost"
const admin = "http://admin.localhost"

test("clearing Catalog status and sold-out sizes keeps the search", async ({ page, request }) => {
  const email = `admin-catalog-${uuidV7()}@example.com`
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

    // The stack has Catalog off. The browser filters the entire list locally.
    await page.route(
      "**/api/admin/modules",
      (route) => route.fulfill({ json: { ids: ["catalog"] } }),
    )
    await page.route("**/api/admin/catalog", (route) =>
      route.fulfill({
        json: {
          settings: { currency: "USD", languages: ["en"] },
          categories: [],
          sources: [],
          tracking: false,
          posts: false,
          items: [
            ["Red hat", "draft", "in-stock"],
            ["Red scarf", "hidden", "sold-out"],
            ["Blue hat", "draft", "in-stock"],
          ].map(([name, status, stock]) => ({
            id: uuidV7(),
            slug: name.toLowerCase().replace(" ", "-"),
            name: { en: name },
            status,
            stock,
            categoryId: null,
            price: 1000,
            photoCount: 0,
            coverId: null,
            publishedAt: null,
            updatedAt: 0,
          })),
        },
      }))

    const login = page.locator("[data-e2e=auth-form-login]")
    await gotoApp(page, `${admin}/sign-in`, login)
    await login.fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page).toHaveURL(`${admin}/`)

    const filters = page.locator("[data-e2e=catalog-filters]")
    await gotoApp(page, `${admin}/catalog`, filters)
    const search = filters.locator("[data-e2e=filter-search]")
    const count = filters.locator("[data-e2e=catalog-count]")
    const rows = page.locator("[data-e2e=catalog-row] [data-e2e=catalog-edit]")
    await expect(count).toHaveText("3 items")
    await expect(rows).toHaveText(["Red hat", "Red scarf", "Blue hat"])

    await search.fill("Red")
    await expect(count).toHaveText("2 items")
    await expect(rows).toHaveText(["Red hat", "Red scarf"])

    await filters.getByRole("button", { name: /Sold-out sizes/ }).click()
    await expect(count).toHaveText("1 item")
    await expect(rows).toHaveText(["Red scarf"])

    await filters.locator("[data-e2e=filter-status]").click()
    await page.getByRole("menuitemradio", { name: /^Draft/ }).click()
    await expect(count).toHaveText("0 items")
    await expect(rows).toHaveCount(0)

    await filters.getByRole("button", { name: "Clear filters" }).click()
    await expect(search).toHaveValue("Red")
    await expect(count).toHaveText("2 items")
    await expect(rows).toHaveText(["Red hat", "Red scarf"])
  } finally {
    const cleanup = await request.post(`${app}/api/test/cleanup-user`, { data: { login: email } })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
