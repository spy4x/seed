// Seed's own site: see docs/start-a-product.md
import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { BOOK_CALL_URL, HIRE_PRICES, hirePrice } from "../../apps/mpa/hire.ts"

/** The WCAG A and AA rules axe-core checks a page against. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

/** Every axe-core violation on the page, as `rule: target` lines a failure message can show. */
async function accessibilityViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`)
  )
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("the header's For founders link opens the founders page", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto("/features")
    await page.getByRole("banner").getByRole("link", { name: "For founders" }).click()

    await expect(page).toHaveURL(/\/for-founders$/)
    await expect(page.getByRole("heading", { level: 1 }))
      .toHaveText("Your product, built on parts that already work")
  })

  test("/for-founders shows the starting price from hire.ts", async ({ page }) => {
    await page.goto("/for-founders")

    await expect(page.locator("[data-e2e=founders-price]"))
      .toContainText(hirePrice(HIRE_PRICES.mvpFrom, "en"))
  })

  test("both booking buttons of /for-founders open the booking page", async ({ page }) => {
    await page.goto("/for-founders")

    for (const from of ["top", "end"]) {
      await expect(page.locator(`[data-e2e=founders-book-${from}]`))
        .toHaveAttribute("href", BOOK_CALL_URL)
    }
  })

  test("/for-founders fits a 375 px phone without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto("/for-founders")

    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(pageWidth).toBeLessThanOrEqual(375)
  })
})

// The dark theme needs the theme script, so these run with JavaScript, in both colour schemes.
for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [375, 1280]) {
    test(`/for-founders has no accessibility violations in the ${colorScheme} theme at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ colorScheme })
      await page.goto("/for-founders")
      if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/)
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)

      expect(await accessibilityViolations(page)).toEqual([])
    })
  }
}
