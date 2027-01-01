import { expect, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"

/** The 404 page's "Search the site": a link to `/search?q=` before hydration, the same after. */
const SEARCH = `[data-e2e=not-found-search]`
/** The "Maybe you were looking for" list. */
const SUGGESTIONS = `[data-e2e=not-found-suggestions]`
/** The header's search palette. */
const PALETTE = `dialog[data-e2e=site-search]`

test.describe(`the 404 page without JavaScript`, () => {
  test.use({ javaScriptEnabled: false })

  test(`/pricng lists Pricing first, and “Search the site” opens /search with its words`, async ({ page }) => {
    const response = await page.goto(`/pricng`)
    expect(response?.status()).toBe(404)
    await expect(page.getByRole(`heading`, { level: 2, name: `Maybe you were looking for` }))
      .toBeVisible()
    const links = page.locator(`${SUGGESTIONS} a`)
    await expect(links).toHaveCount(3)
    await expect(links.first()).toHaveAttribute(`href`, `/pricing`)

    await page.locator(SEARCH).click()
    await expect(page).toHaveURL(/\/search\?q=pricng$/)
    await expect(page.locator(`[data-e2e=search-page-query]`)).toHaveValue(`pricng`)
  })
})

test.describe(`the 404 page with JavaScript`, () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test(`“Search the site” opens the search palette with the address's words`, async ({ page }) => {
    await page.goto(`/compare-shipfst`)
    // The header's trigger is a button once the search island has hydrated; `data-ready` says this
    // page's island has too, so the click below is the island's, not the link's.
    await expect(page.locator(`button[data-e2e=site-search-open]`)).toBeVisible()
    await expect(page.locator(`${SEARCH}[data-ready]`)).toBeVisible()
    await page.locator(SEARCH).click()
    const palette = page.locator(PALETTE)
    await expect(palette).toBeVisible()
    await expect(palette.getByRole(`combobox`)).toHaveValue(`compare shipfst`)
    await expect(palette.getByRole(`option`).first()).toBeVisible()
    await expect(page).toHaveURL(/\/compare-shipfst$/)
  })

  test(`“Search the site” opens the palette from the keyboard and the URL stays`, async ({ page }) => {
    await page.goto(`/compare-shipfst`)
    await expect(page.locator(`button[data-e2e=site-search-open]`)).toBeVisible()
    await expect(page.locator(`${SEARCH}[data-ready]`)).toBeVisible()
    await page.locator(SEARCH).focus()
    await page.keyboard.press(`Enter`)
    await expect(page.locator(PALETTE).getByRole(`combobox`)).toHaveValue(`compare shipfst`)
    await expect(page).toHaveURL(/\/compare-shipfst$/)
  })

  for (const colorScheme of [`light`, `dark`] as const) {
    test(`has no accessibility violations in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(`/pricng`)
      if (colorScheme === `dark`) await expect(page.locator(`html`)).toHaveClass(/\bdark\b/)
      await expect(page.locator(SUGGESTIONS)).toBeVisible()
      const result = await new AxeBuilder({ page }).include(`main`).analyze()
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(`, `)}`))
        .toEqual([])
    })
  }
})
