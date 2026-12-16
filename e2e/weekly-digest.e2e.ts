import { expect, test } from "./fixtures/stack.ts"
import { gotoApp } from "./fixtures/app.ts"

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
