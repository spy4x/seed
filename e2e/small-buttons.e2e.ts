import type { Locator } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { signUpInPage } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

const app = "http://app.localhost"
const admin = "http://admin.localhost"

/** Checks that a finger can hit the button: at least 44 by 44 px. */
async function expectTouchTarget(button: Locator, label: string): Promise<void> {
  const box = await button.boundingBox()
  expect.soft(box?.width, `${label}: width`).toBeGreaterThanOrEqual(44)
  expect.soft(box?.height, `${label}: height`).toBeGreaterThanOrEqual(44)
}

test("small buttons are 44 px touch targets on a phone", async ({ page }) => {
  const email = `e2e-small-buttons-${uuidV7()}@example.com`
  const password = "Passw0rd!"
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await signUpInPage(page, email, password, page.locator("[data-e2e=shell-ws-status]"))

    const language = page.locator("[data-e2e=preferences-language-change]")
    await gotoApp(page, `${app}/profile/region`, language)
    await expectTouchTarget(language, "Change language")

    const promoted = await page.request.post(`${app}/api/test/set-role`, {
      data: { login: email, role: 4 },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)
    const login = page.locator("[data-e2e=auth-form-login]")
    await gotoApp(page, `${admin}/sign-in`, login)
    await login.fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page).toHaveURL(`${admin}/`)

    const runJob = page.locator("[data-e2e^=admin-repeating-run-]").first()
    await gotoApp(page, `${admin}/jobs?tab=repeating`, runJob)
    await expectTouchTarget(runJob, "Run now")

    const publishPost = page.locator("[data-e2e=admin-blog-publish]")
    await gotoApp(page, `${admin}/blog/new`, publishPost)
    await expectTouchTarget(publishPost, "blog globe")

    // The stack has the catalog off, so the page gets one draft item from here.
    const item = {
      id: uuidV7(),
      slug: "red-hat",
      name: { en: "Red hat" },
      description: {},
      material: {},
      fit: {},
      care: {},
      status: "draft",
      categoryId: null,
      price: 1000,
      colours: [],
      sizes: [],
      soldOut: [],
      photos: [],
      publishedAt: null,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
      version: 1,
    }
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
          items: [],
        },
      }))
    await page.route(
      `**/api/admin/catalog/items/${item.id}`,
      (route) => route.fulfill({ json: { item } }),
    )
    const publishItem = page.locator("[data-e2e=catalog-item-publish]")
    await gotoApp(page, `${admin}/catalog/${item.id}`, publishItem)
    await expectTouchTarget(publishItem, "catalog globe")
  } finally {
    const cleanup = await page.request.post(`${app}/api/test/cleanup-user`, {
      data: { login: email },
    })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
