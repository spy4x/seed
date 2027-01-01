import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import en from "../../i18n/site/en.ts"
import ru from "../../i18n/site/ru.ts"
import es from "../../i18n/site/es.ts"
import de from "../../i18n/site/de.ts"
import ptBr from "../../i18n/site/pt-BR.ts"
import ar from "../../i18n/site/ar.ts"
import fr from "../../i18n/site/fr.ts"
import ja from "../../i18n/site/ja.ts"
import zhCn from "../../i18n/site/zh-CN.ts"

/** The header's search trigger: a link to `/search` before hydration, a button after. */
const TRIGGER = `[data-e2e=site-search-open]`
/** The palette's dialog. */
const PALETTE = `dialog[data-e2e=site-search]`

/** Opens `path` and waits until the search island has hydrated. */
async function ready(page: Page, path = `/`) {
  await page.goto(path)
  await expect(page.locator(`button${TRIGGER}`)).toBeVisible()
}

/**
 * Runs in the page: how many lines the visible text of each shown header link, of the demo button
 * and of the language menu's button takes, and how far the page scrolls sideways. Text read only
 * by a screen reader sits in a 1 px box and is not counted.
 */
async function measureHeader() {
  await document.fonts.ready
  const header = document.querySelector(`header:has([data-e2e=site-brand])`)!
  const lines = (element: Element) => {
    const rects: DOMRect[] = []
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const box = node.parentElement!
      if (!node.textContent!.trim() || !box.checkVisibility()) continue
      if (box.getBoundingClientRect().width <= 1) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      rects.push(...range.getClientRects())
    }
    // A rect starts a new line when it begins below the line before it.
    let count = 0
    let bottom = -Infinity
    for (const rect of rects.sort((a, b) => a.top - b.top)) {
      if (rect.top < bottom - rect.height / 2) continue
      count++
      bottom = rect.bottom
    }
    return count
  }
  const shown = (selector: string) =>
    [...header.querySelectorAll(selector)].filter((element) => element.checkVisibility())
  return {
    links: shown(`nav a`).map((link) => ({ text: link.textContent, lines: lines(link) })),
    demo: shown(`[data-e2e=site-try-demo]`).map(lines),
    language: shown(`[data-e2e=site-header-languages] summary`).map(lines),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
}

/**
 * Types `query` into the palette and clicks the result named `label`. Pages list above sections,
 * so a section is not always the first row.
 */
async function pick(page: Page, query: string, label: string) {
  await page.keyboard.press(`ControlOrMeta+k`)
  const palette = page.locator(PALETTE)
  await expect(palette).toBeVisible()
  await palette.getByRole(`combobox`).fill(query)
  // A row is named by everything it shows, its title first.
  await palette.getByRole(`option`, { name: new RegExp(`^${label}( |$)`) }).click()
}

test.describe(`the header's search trigger`, () => {
  test(`is an icon named Search at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await ready(page)
    await expect(page.locator(TRIGGER)).toHaveAccessibleName(`Search…`)
    const box = (await page.locator(TRIGGER).boundingBox())!
    expect(box.width).toBeLessThanOrEqual(44)
    await expect(page.locator(`${TRIGGER} kbd`).first()).toBeHidden()
  })

  test(`is a field with the shortcut at 1440 px`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await ready(page)
    const box = (await page.locator(TRIGGER).boundingBox())!
    expect(box.width).toBeGreaterThan(200)
    await expect(page.locator(`${TRIGGER} kbd`).first()).toBeVisible()
  })

  test(`is an icon with a tooltip at 1024 px and a field again at 1280 px`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await ready(page)
    const trigger = page.locator(TRIGGER)
    const tooltip = page.getByRole(`tooltip`).filter({ hasText: `Search…` })
    await expect(trigger).toHaveAccessibleName(`Search…`)
    await expect(tooltip).toBeHidden()
    await trigger.hover()
    await expect(tooltip).toBeVisible()
    await expect(tooltip.locator(`kbd`).first()).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(trigger.locator(`kbd`).first()).toBeVisible()
    await expect(tooltip).toHaveCount(0)
  })

  const catalogs = { en, ru, es, de, "pt-BR": ptBr, ar, fr, ja, "zh-CN": zhCn }
  for (const [language, catalog] of Object.entries(catalogs)) {
    const prefix = language === `en` ? `` : `/${language}`

    test(`keeps every header item on one line at 1024, 1280 and 1440 px in ${language}`, async ({ page }) => {
      for (const path of [prefix || `/`, `${prefix}/pricing`]) {
        for (const width of [1024, 1280, 1440]) {
          const where = `${path} at ${width} px`
          await page.setViewportSize({ width, height: 800 })
          await ready(page, path)
          // A site with posts, as the deployed one is, also links the blog; this stack has none.
          await page.evaluate((label) => {
            const nav = document.querySelector(`header:has([data-e2e=site-brand]) nav`)!
            if (nav.querySelector(`a[href$="/blog"]`)) return
            const docs = nav.querySelector(`a[href$="/docs"]`)!
            const blog = docs.cloneNode() as HTMLAnchorElement
            blog.textContent = label
            docs.after(blog)
          }, catalog[`SiteNav.blog`])
          const sizes = await page.evaluate(measureHeader)
          expect(sizes.links.length, where).toBeGreaterThan(3)
          expect(sizes.links.filter(({ lines }) => lines !== 1), where).toEqual([])
          expect(sizes.demo, where).toEqual([1])
          // The language button is its icon alone at some widths.
          expect(sizes.language, where).toHaveLength(1)
          expect(sizes.language[0], where).toBeLessThanOrEqual(1)
          expect(sizes.overflow, where).toBe(0)
          if (width === 1024) {
            const trigger = page.locator(TRIGGER)
            expect((await trigger.boundingBox())!.width, where).toBeLessThanOrEqual(44)
            await expect(trigger, where).toHaveAccessibleName(/\S/)
          }
        }
      }
    })

    test(`shows its whole placeholder and fits the header at 1280 px in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await ready(page, prefix || `/`)
      const sizes = await page.evaluate((trigger) => {
        const label = document.querySelector(`${trigger} span`)!
        const header = document.querySelector(`header`)!
        const page = document.documentElement
        return {
          label: label.scrollWidth - label.clientWidth,
          header: header.scrollWidth - header.clientWidth,
          page: page.scrollWidth - page.clientWidth,
        }
      }, TRIGGER)
      expect(sizes).toEqual({ label: 0, header: 0, page: 0 })
    })
  }
})

test.describe(`the search palette`, () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  for (const key of [`ControlOrMeta+k`, `/`]) {
    test(`opens with ${key}`, async ({ page }) => {
      await ready(page)
      await page.keyboard.press(key)
      await expect(page.locator(PALETTE)).toBeVisible()
      await expect(page.locator(PALETTE).getByRole(`combobox`)).toBeFocused()
    })
  }

  const CASES = [
    {
      query: `free`,
      label: `Seed pricing: a free, MIT-licensed SaaS starter`,
      path: `/pricing`,
      heading: null,
    },
    {
      query: `stripe`,
      label: `Per-member billing, through Stripe`,
      path: `/features`,
      heading: `billing-title`,
    },
    {
      query: `self-host`,
      label: `One server, one command`,
      path: `/features`,
      heading: `deploy-title`,
    },
    { query: `supastarter`, label: `Supastarter`, path: `/compare`, heading: `supastarter-title` },
  ] as const
  for (const { query, label, path, heading } of CASES) {
    test(`“${query}” opens ${path}${heading ? `#${heading}` : ``} below the sticky header`, async ({ page }) => {
      await ready(page)
      await pick(page, query, label)
      await expect(page).toHaveURL(new RegExp(`${path}${heading ? `#${heading}` : `$`}`))
      if (heading === null) return
      const target = page.locator(`#${heading}`)
      await expect(target).toBeVisible()
      const header = page.locator(`header:has([data-e2e=site-brand])`)
      // Wait for the jump to the heading, then compare the edges.
      await expect.poll(async () => (await target.boundingBox())!.y).toBeLessThan(200)
      const top = (await target.boundingBox())!.y
      const bottom = (await header.boundingBox())!
      expect(top).toBeGreaterThanOrEqual(bottom.y + bottom.height)
    })
  }

  test(`keeps every letter typed right after a cold Ctrl+K`, async ({ page }) => {
    await ready(page)
    await page.keyboard.press(`ControlOrMeta+k`)
    await page.keyboard.type(`stripe`)
    await expect(page.locator(PALETTE).getByRole(`combobox`)).toHaveValue(`stripe`)
  })

  test(`offers the docs, then the demo, when nothing matches`, async ({ page }) => {
    await ready(page)
    await page.keyboard.press(`ControlOrMeta+k`)
    const palette = page.locator(PALETTE)
    await palette.getByRole(`combobox`).fill(`zzqqxx`)
    await expect(palette.getByRole(`option`)).toHaveText([`Read the docs`, `Try the live demo`])
  })

  for (const colorScheme of [`light`, `dark`] as const) {
    test(`has no accessibility violations while open in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await ready(page)
      if (colorScheme === `dark`) await expect(page.locator(`html`)).toHaveClass(/\bdark\b/)
      await page.keyboard.press(`ControlOrMeta+k`)
      await page.locator(PALETTE).getByRole(`combobox`).fill(`pricing`)
      await expect(page.locator(PALETTE).getByRole(`option`).first()).toBeVisible()
      const result = await new AxeBuilder({ page }).include(PALETTE).analyze()
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(`, `)}`))
        .toEqual([])
    })
  }
})

test.describe(`without JavaScript`, () => {
  test.use({ javaScriptEnabled: false })

  test(`the trigger links to /search, which lists the results for “stripe”`, async ({ page }) => {
    await page.goto(`/`)
    await expect(page.locator(`a${TRIGGER}`)).toHaveAttribute(`href`, /^\/search\b/)
    await page.goto(`/search?q=stripe`)
    const results = page.locator(`[data-e2e=search-page-results] a`)
    await expect(results.first()).toHaveAttribute(`href`, `/features#billing-title`)
    await results.first().click()
    await expect(page).toHaveURL(/\/features#billing-title$/)
  })

  test(`/search offers the docs and the demo when nothing matches`, async ({ page }) => {
    await page.goto(`/search?q=zzqqxx`)
    const none = page.locator(`[data-e2e=search-page-none]`)
    await expect(none.getByRole(`link`)).toHaveCount(2)
    await expect(none.getByRole(`link`).last()).toHaveAttribute(`href`, /\/try$/)
  })
})
