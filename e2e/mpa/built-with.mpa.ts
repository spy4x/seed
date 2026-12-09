// Seed's own site: see docs/start-a-product.md
import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"

// Written out, as founders.mpa.ts does: importing apps/mpa/built-with.ts pulls in the site's
// modules, which this runner cannot load. apps/mpa/site.test.ts ties these to built-with.ts.
/** Pursekin's site, demo and code. */
const PURSEKIN = {
  site: "https://pursekin.com",
  demo: "https://demo.pursekin.com",
  code: "https://github.com/spy4x/pursekin",
}
/** Issuemill's site: its only link. */
const ISSUEMILL_SITE = "https://issuemill.com"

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

  test("the footer's Built with Seed link on the home page opens /built-with", async ({ page }) => {
    await page.goto("/")
    await page.getByRole("contentinfo").getByRole("link", { name: "Built with Seed" }).click()

    await expect(page).toHaveURL(/\/built-with$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Products built with Seed")
  })

  test("the home band's Every product link opens /built-with", async ({ page }) => {
    await page.goto("/")
    await page.locator("[data-e2e=built-on-seed-all]").click()

    await expect(page).toHaveURL(/\/built-with$/)
  })

  test("/built-with gives Pursekin its site, demo, code and screenshot", async ({ page }) => {
    await page.goto("/built-with")
    const entry = page.getByRole("region", { name: "Pursekin" })

    await expect(entry.getByRole("link", { name: "Visit pursekin.com" }))
      .toHaveAttribute("href", PURSEKIN.site)
    await expect(entry.getByRole("link", { name: "Open the demo" }))
      .toHaveAttribute("href", PURSEKIN.demo)
    await expect(entry.getByRole("link", { name: "Source on GitHub" }))
      .toHaveAttribute("href", PURSEKIN.code)
    await expect(entry.getByRole("img")).toHaveAttribute("alt", /^Pursekin's overview/)
  })

  test("/built-with gives Issuemill its site only, with no screenshot", async ({ page }) => {
    await page.goto("/built-with")
    const entry = page.getByRole("region", { name: "Issuemill" })

    await expect(entry.getByRole("link")).toHaveCount(1)
    await expect(entry.getByRole("link", { name: "Visit issuemill.com" }))
      .toHaveAttribute("href", ISSUEMILL_SITE)
    await expect(entry.getByRole("img")).toHaveCount(0)
  })

  test("/built-with ends with a link to starting a product", async ({ page }) => {
    await page.goto("/built-with")
    await page.getByRole("main").getByRole("link", { name: "Start a product from Seed" }).click()

    await expect(page).toHaveURL(/\/docs\/products$/)
  })

  test("/built-with fits a 360 px phone without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto("/built-with")

    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(pageWidth).toBeLessThanOrEqual(360)
  })
})

// The dark theme needs the theme script, so these run with JavaScript, in both colour schemes.
for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [375, 1280]) {
    test(`/built-with has no accessibility violations in the ${colorScheme} theme at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ colorScheme })
      await page.goto("/built-with")
      if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/)
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)

      expect(await accessibilityViolations(page)).toEqual([])
    })
  }
}
