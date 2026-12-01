import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"

// The guides come from the docs index, never by name: a product replaces Seed's list
// (`apps/mpa/docs-list.ts`) and keeps this spec as it is.

/** The WCAG A and AA rules axe-core checks a page against. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

/** Every axe-core violation on the page, as `rule: target` lines a failure message can show. */
async function accessibilityViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`)
  )
}

/** The address of every guide the docs index links to, in its order: the first guide's band first. */
async function guidePaths(page: Page): Promise<string[]> {
  await page.goto("/docs")
  const hrefs = await page.locator(`main [lang="en"] a[href^="/docs/"]`).evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")!)
  )
  return [...new Set(hrefs)].filter((href) => href !== "/docs/api")
}

/** The first guide of the index that holds `selector`; fails when no guide holds one. */
async function firstGuideWith(page: Page, selector: string): Promise<string> {
  for (const path of await guidePaths(page)) {
    await page.goto(path)
    if (await page.locator(selector).count() > 0) return path
  }
  throw new Error(`no published guide holds ${selector}`)
}

/** The parts of the page's English column that lie outside a 390 px screen, as `left..right`. */
function partsOutside(page: Page): Promise<string[]> {
  // A right-to-left page clips what overflows to the right instead of scrolling to it, so the
  // English column's parts are measured too: each must lie inside the screen.
  return page.locator(`main [lang="en"] > *`).evaluateAll((parts) =>
    parts.map((part) => part.getBoundingClientRect())
      .filter(({ left, right }) => left < 0 || right > 390)
      .map(({ left, right }) => `${left}..${right}`)
  )
}

for (const path of ["/changelog", "/docs"]) {
  test(`${path} fits a 390 px phone without sideways scrolling or cut-off parts`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    expect(await partsOutside(page)).toEqual([])
  })
}

test("every guide fits a 390 px phone, and the widest table fits the right-to-left frame too", async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const misfits: string[] = []
  let widest = { path: "", width: -1 }
  for (const path of await guidePaths(page)) {
    await page.goto(path)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    if (width > 390) misfits.push(`${path}: ${width} px`)
    misfits.push(...(await partsOutside(page)).map((part) => `${path}: ${part}`))
    const table = await page.locator("main table").evaluateAll((tables) =>
      Math.max(-1, ...tables.map((table) => table.scrollWidth))
    )
    if (table > widest.width) widest = { path, width: table }
  }
  // The guide with the widest table, or the first guide when none has a table; /ar/ is the
  // right-to-left frame around English.
  await page.goto(`/ar${widest.path}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  misfits.push(...(await partsOutside(page)).map((part) => `/ar${widest.path}: ${part}`))

  expect(misfits).toEqual([])
})

/** The pages the accessibility checks open: two fixed ones, then the first guide and a table's. */
const AXE_PAGES: { name: string; path: (page: Page) => Promise<string> }[] = [
  { name: "/changelog", path: () => Promise.resolve("/changelog") },
  { name: "/docs", path: () => Promise.resolve("/docs") },
  { name: "the first guide", path: async (page) => (await guidePaths(page))[0] },
  { name: "the first guide with a table", path: (page) => firstGuideWith(page, "main table") },
]

// The dark theme needs the theme script, so these run with JavaScript, in both colour schemes.
for (const { name, path } of AXE_PAGES) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const width of [390, 1440]) {
      test(`${name} has no accessibility violations in the ${colorScheme} theme at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ colorScheme })
        await page.goto(await path(page))
        if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/)
        else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)

        expect(await accessibilityViolations(page)).toEqual([])
      })
    }
  }
}

for (const width of [390, 1440]) {
  test(`a visitor at ${width} px opens Docs from the header and starts with the first guide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/features")
    if (width < 1024) await page.locator("header summary").last().click()
    const nav = page.getByRole("navigation", { name: "Main navigation" }).filter({ visible: true })
    await nav.getByRole("link", { name: "Docs", exact: true }).click()

    await expect(page).toHaveURL(/\/docs$/)
    const first = page.locator("[data-e2e=docs-first]").getByRole("link")
    const title = (await first.textContent())!.trim()
    const href = (await first.getAttribute("href"))!
    await first.click()
    await expect(page).toHaveURL(new RegExp(`${href}$`))
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
    if (width < 1024) await page.locator("header summary").last().click()
    await expect(nav.getByRole("link", { name: "Docs", exact: true })).toHaveAttribute(
      "aria-current",
      "true",
    )
  })
}

test("a reader moves from the docs index to a guide, through its sections, to the next guide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/docs")
  // The first card whose guide has sections and a next guide; the band's guide is not a card.
  const cards = page.locator("[data-e2e=docs-group] a")
  const sections = page.getByRole("navigation", { name: "On this page" })
  for (let index = 0;; index++) {
    expect(index, "no guide on the index has sections and a next guide").toBeLessThan(
      await cards.count(),
    )
    const card = cards.nth(index)
    const title = (await card.locator("span").first().textContent())!.trim()
    const href = (await card.getAttribute("href"))!
    if (href === "/docs/api") continue
    await card.click()

    await expect(page).toHaveURL(new RegExp(`${href}$`))
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
    const links = sections.getByRole("link").filter({ visible: true })
    if (await links.count() > 0 && await page.locator("a[rel=next]").count() > 0) {
      await links.first().click()
      await expect(page).toHaveURL(new RegExp(`${href}#.+`))
      await page.locator("a[rel=next]").click()
      await expect(page).not.toHaveURL(new RegExp(`${href}(#|$)`))
      await expect(page).toHaveURL(/\/docs\/[a-z0-9-]+$/)
      return
    }
    await page.goto("/docs")
  }
})

test("an internal doc answers 404 with the way back to the docs", async ({ page }) => {
  const response = await page.goto("/docs/handoff")

  expect(response?.status()).toBe(404)
  await page.getByRole("link", { name: "See all docs" }).click()
  await expect(page).toHaveURL(/\/docs$/)
})

test("a press on a guide's copy button copies the command and says it did", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL })
  await page.goto(await firstGuideWith(page, "main [data-prose-code]"))
  const block = page.locator("main [data-prose-code]").first()

  await block.getByRole("button", { name: "Copy" }).click()

  await expect(block.getByRole("status")).toHaveText("Copied")
  const command = (await block.locator("pre").textContent())?.replace(/\n$/, "")
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
})

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false })

  test("a guide shows no copy button that could not work", async ({ page }) => {
    await page.goto(await firstGuideWith(page, "main button[data-prose-copy]"))

    const buttons = page.locator("main button[data-prose-copy]")
    expect(await buttons.count()).toBeGreaterThan(0)
    await expect(buttons.filter({ visible: true })).toHaveCount(0)
  })

  test("the API reference names its copy buttons in English at every language's address", async ({ page }) => {
    await page.goto("/de/docs/api")

    await expect(page.locator("main button[data-prose-copy]").first()).toHaveAttribute(
      "aria-label",
      "Copy",
    )
  })
})
