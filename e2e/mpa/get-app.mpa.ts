import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"

/** User agents of the three device families the install page tells apart. */
const AGENTS = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  desktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
}

/** The WCAG A and AA rules axe-core checks a page against. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

/** Every axe-core violation on the page, as `rule: target` lines a failure message can show. */
async function accessibilityViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`)
  )
}

/** The device sections' ids, in the order the page shows them. */
function sectionOrder(page: Page): Promise<string[]> {
  return page.locator("section#iphone, section#android, section#computer")
    .evaluateAll((sections) => sections.map((section) => section.id))
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("the footer's Get the app link opens the install page", async ({ page }) => {
    await page.goto("/features")
    await page.getByRole("contentinfo").getByRole("link", { name: "Get the app" }).click()

    await expect(page).toHaveURL(/\/app$/)
    await expect(page.getByRole("heading", { level: 1 }))
      .toHaveText("Install Seed on your phone or computer")
  })

  test.describe("on an iPhone", () => {
    test.use({ userAgent: AGENTS.iphone })

    test("the iPhone section comes first with the Your device badge", async ({ page }) => {
      await page.goto("/app")

      expect(await sectionOrder(page)).toEqual(["iphone", "android", "computer"])
      await expect(page.locator("section#iphone")).toContainText("Your device")
      await expect(page.getByText("Your device", { exact: true })).toHaveCount(1)
    })
  })

  test.describe("on a computer", () => {
    test.use({ userAgent: AGENTS.desktop })

    test("the Computer section comes first with the Your device badge", async ({ page }) => {
      await page.goto("/app")

      expect(await sectionOrder(page)).toEqual(["computer", "iphone", "android"])
      await expect(page.locator("section#computer")).toContainText("Your device")
    })
  })

  for (const path of ["/app", "/ar/app"]) {
    test(`${path} fits a 390 px phone without sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(path)

      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(pageWidth).toBeLessThanOrEqual(390)
    })
  }
})

// The dark theme needs the theme script, so these run with JavaScript, in both colour schemes.
for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`/app has no accessibility violations in the ${colorScheme} theme at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ colorScheme })
      await page.goto("/app")
      if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/)
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)

      expect(await accessibilityViolations(page)).toEqual([])
    })
  }
}
