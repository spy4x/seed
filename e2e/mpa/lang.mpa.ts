import { expect, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { expectNotCovered } from "@jsr/spy4x__preact-playwright"
import en from "../../i18n/site/en.ts"
import ru from "../../i18n/site/ru.ts"
import es from "../../i18n/site/es.ts"
import de from "../../i18n/site/de.ts"
import ptBr from "../../i18n/site/pt-BR.ts"
import ar from "../../i18n/site/ar.ts"
import fr from "../../i18n/site/fr.ts"
import ja from "../../i18n/site/ja.ts"
import zhCn from "../../i18n/site/zh-CN.ts"

/**
 * One page per language: its address, the English page's address (`x-default`), its
 * direction and its heading from the language's catalog.
 */
const PAGES = [
  {
    language: `en`,
    path: `/pricing`,
    english: `/pricing`,
    dir: `ltr`,
    heading: en[`PricingHero.title`],
  },
  {
    language: `ru`,
    path: `/ru/features`,
    english: `/features`,
    dir: `ltr`,
    heading: ru[`FeaturesHero.title`],
  },
  { language: `es`, path: `/es`, english: `/`, dir: `ltr`, heading: es[`HomeHero.title`] },
  {
    language: `de`,
    path: `/de/pricing`,
    english: `/pricing`,
    dir: `ltr`,
    heading: de[`PricingHero.title`],
  },
  {
    language: `pt-BR`,
    path: `/pt-BR/compare`,
    english: `/compare`,
    dir: `ltr`,
    heading: ptBr[`Compare.heroTitle`],
  },
  {
    language: `ar`,
    path: `/ar/admin`,
    english: `/admin`,
    dir: `rtl`,
    heading: ar[`AdminTour.heroTitle`],
  },
  { language: `fr`, path: `/fr`, english: `/`, dir: `ltr`, heading: fr[`HomeHero.title`] },
  {
    language: `ja`,
    path: `/ja/pricing`,
    english: `/pricing`,
    dir: `ltr`,
    heading: ja[`PricingHero.title`],
  },
  {
    language: `zh-CN`,
    path: `/zh-CN/features`,
    english: `/features`,
    dir: `ltr`,
    heading: zhCn[`FeaturesHero.title`],
  },
] as const

test.describe(`the website in every language, without JavaScript`, () => {
  test.use({ javaScriptEnabled: false })

  for (const { language, path, english, dir, heading } of PAGES) {
    test(`${path} answers in ${language}, with its own canonical address and every alternate`, async ({ page }) => {
      const response = await page.goto(path)

      expect(response?.status()).toBe(200)
      await expect(page.locator(`html`)).toHaveAttribute(`lang`, language)
      await expect(page.locator(`html`)).toHaveAttribute(`dir`, dir)
      await expect(page.getByRole(`heading`, { level: 1 })).toHaveText(heading)
      const canonical = await page.locator(`link[rel=canonical]`).getAttribute(`href`)
      expect(new URL(canonical!).pathname).toBe(path)
      await expect(page.locator(`link[rel=alternate][hreflang]`)).toHaveCount(10)
      const fallback = await page.locator(`link[rel=alternate][hreflang=x-default]`)
        .getAttribute(`href`)
      expect(new URL(fallback!).pathname).toBe(english)
    })
  }

  test(`the footer's language picker opens the same page in another language`, async ({ page }) => {
    await page.goto(`/ar/pricing`)
    await page.locator(`[data-e2e=site-languages] a[hreflang=de]`).click()

    await expect(page).toHaveURL(/\/de\/pricing$/)
    await expect(page.getByRole(`heading`, { level: 1 })).toHaveText(de[`PricingHero.title`])
  })

  test(`the header's language menu opens the same page in another language`, async ({ page }) => {
    await page.goto(`/pricing`)
    const menu = page.locator(`[data-e2e=site-header-languages]`)
    await menu.locator(`summary`).click()
    await menu.locator(`a[hreflang=zh-CN]`).click()

    await expect(page).toHaveURL(/\/zh-CN\/pricing$/)
    await expect(page.getByRole(`heading`, { level: 1 })).toHaveText(zhCn[`PricingHero.title`])
  })

  for (const { language, path } of PAGES) {
    test(`${path} does not scroll sideways on a 320 px phone, and still offers every language`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await page.goto(path)

      expect(await page.evaluate(() => document.documentElement.scrollWidth), language).toBe(320)
      const picker = page.locator(`[data-e2e=site-languages]`)
      await expect(picker).toBeVisible()
      const offered = await picker.locator(`a[hreflang]`)
        .evaluateAll((links) => links.map((link) => link.getAttribute(`hreflang`)!))
      expect(offered.sort(), language).toEqual(PAGES.map((page) => page.language).sort())
    })
  }

  for (
    const { path, to, target, heading } of [
      { path: `/pricing`, to: `de`, target: `/de/pricing`, heading: de[`PricingHero.title`] },
      { path: `/de/pricing`, to: `ar`, target: `/ar/pricing`, heading: ar[`PricingHero.title`] },
      { path: `/ar/pricing`, to: `en`, target: `/pricing`, heading: en[`PricingHero.title`] },
    ]
  ) {
    test(`${path} on a 320 px phone offers every language in the header's menu, by keyboard`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.goto(path)
      const menu = page.locator(`summary[data-e2e=site-header-menu-button]`)
      const focused = page.locator(`:focus`)
      const phoneLink = page.locator(`[data-e2e=site-phone-languages] a:focus`)
      for (let tabs = 0; tabs < 10; tabs++) {
        await page.keyboard.press(`Tab`)
        if (await menu.evaluate((node) => node === document.activeElement)) break
      }
      await expect(menu).toBeFocused()
      await page.keyboard.press(`Enter`)

      // The menu's page links come first, then the languages.
      for (let tabs = 0; tabs < 20; tabs++) {
        await page.keyboard.press(`Tab`)
        if (await phoneLink.count()) break
      }
      for (const [index, { language }] of PAGES.entries()) {
        if (index > 0) await page.keyboard.press(`Tab`)
        await expect(phoneLink).toHaveAttribute(`hreflang`, language)
        await expectNotCovered(focused)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      const panel = await page.locator(`[data-e2e=site-header-panel]`)
        .evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }))
      expect(panel.scroll).toBeLessThanOrEqual(panel.client)

      for (let tabs = 0; tabs < PAGES.length; tabs++) {
        if (await phoneLink.getAttribute(`hreflang`) === to) break
        await page.keyboard.press(`Shift+Tab`)
      }
      await expect(phoneLink).toHaveAttribute(`hreflang`, to)
      await page.keyboard.press(`Enter`)

      await expect(page).toHaveURL((url) => url.pathname === target)
      await expect(page.getByRole(`heading`, { level: 1 })).toHaveText(heading)
    })
  }

  test(`the header offers one language picker just below and at 374 px`, async ({ page }) => {
    const globe = page.locator(`[data-e2e=site-header-languages]`)
    const links = page.locator(`[data-e2e=site-phone-languages]`)
    for (const width of [373, 374]) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`/pricing`)
      await page.locator(`[data-e2e=site-header-menu-button]`).click()
      await expect(page.locator(`[data-e2e=site-header-panel]`)).toBeVisible()

      await expect(links, `${width} px`).toBeVisible({ visible: width < 374 })
      await expect(globe, `${width} px`).toBeVisible({ visible: width >= 374 })
    }
  })

  test(`a legal page stays English at a translated address and says so`, async ({ page }) => {
    await page.goto(`/de/terms`)

    await expect(page.locator(`[data-e2e=english-only]`)).toHaveText(
      de[`LegalPage.englishOnly`],
    )
    await expect(page.locator(`link[rel=alternate][hreflang]`)).toHaveCount(0)
  })

  test(`/en/pricing answers 301 to /pricing, and /xx/pricing answers 404`, async ({ request }) => {
    const english = await request.get(`/en/pricing`, { maxRedirects: 0 })
    expect(english.status()).toBe(301)
    expect(english.headers()[`location`]).toBe(`/pricing`)

    expect((await request.get(`/xx/pricing`, { maxRedirects: 0 })).status()).toBe(404)
  })

  test(`an address with a trailing slash answers 301 to the address without it`, async ({ request }) => {
    for (
      const [path, target] of [[`/pricing/`, `/pricing`], [`/de/pricing/`, `/de/pricing`], [
        `/de/`,
        `/de`,
      ]]
    ) {
      const answer = await request.get(path, { maxRedirects: 0 })
      expect(answer.status(), path).toBe(301)
      expect(answer.headers()[`location`], path).toBe(target)
      expect((await request.get(target, { maxRedirects: 0 })).status(), target).toBe(200)
    }
  })
})

// axe-core runs in the page, so this check needs JavaScript.
test(`an Arabic page, read right to left, has no accessibility violations`, async ({ page }) => {
  await page.goto(`/ar`)

  const result = await new AxeBuilder({ page }).analyze()
  expect(result.violations.map((v) => v.id)).toEqual([])
})
