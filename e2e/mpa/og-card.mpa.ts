import { expect, test } from "@playwright/test"
import {
  type BlogCard,
  blogCards,
  cardContext,
  openCard,
} from "../../apps/mpa/screenshots/blog-og-card.ts"

/**
 * Draws the link-preview cards of a few posts in a browser, as `deno task og:blog` does, and checks
 * the layout the fit promises. It uses no stack, only the card page, and no font files: the fonts
 * answer 404, so the text falls back to what the machine has. The CI image's fallback fonts differ
 * from a workstation's, so a size is checked to be one of the fit's steps, never one exact size.
 * (A spec is loaded with `require`, so nothing it imports may await at the top.)
 */
const SIZES = [60, 48, 40, 34, 30]
const NO_FONTS = `/og-card-test-has-no-font-files`

/** The post with this slug, or the pt-BR post with the longest title when `slug` is `longest`. */
async function sample(slug: string): Promise<BlogCard> {
  const cards = await blogCards()
  const card = slug === `longest-pt-BR`
    ? cards.filter((one) => one.lang === `pt-BR`)
      .reduce((a, b) => (b.title.length > a.title.length ? b : a))
    : cards.find((one) => one.slug === slug)
  if (!card) throw new Error(`no card for ${slug}`)
  return card
}

for (
  const slug of [
    `iadat-bina-financy-ala-seed-aljuz-1`,
    `financy-seed-saikochiku-1`,
    `financy-seed-chongjian-1`,
    `alternativy-saas-pegasus`,
    `longest-pt-BR`,
  ]
) {
  test(`the card ${slug} draws its title inside the card`, async ({ browser }) => {
    const card = await sample(slug)
    const context = await cardContext(browser, NO_FONTS)
    const { page, state } = await openCard(context, card)
    try {
      expect(state).toBe(`ready`)
      const h1 = page.locator(`h1`)
      expect([card.title, card.seoTitle]).toContain(await h1.textContent())
      const measured = await h1.evaluate((node) => ({
        size: parseFloat(getComputedStyle(node).fontSize),
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
      }))
      expect(SIZES).toContain(measured.size)
      expect(measured.scrollWidth).toBeLessThanOrEqual(measured.clientWidth)
      const box = (await h1.boundingBox())!
      const copy = (await page.locator(`.copy`).boundingBox())!
      const footer = (await page.locator(`footer`).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(copy.x)
      expect(box.y).toBeGreaterThanOrEqual(copy.y)
      expect(box.x + box.width).toBeLessThanOrEqual(copy.x + copy.width)
      expect(box.y + box.height).toBeLessThanOrEqual(copy.y + copy.height)
      expect(box.y + box.height).toBeLessThanOrEqual(footer.y)
      if (card.lang === `ar`) {
        await expect(page.locator(`html`)).toHaveAttribute(`dir`, `rtl`)
        expect(box.x).toBeGreaterThanOrEqual(600)
        const cover = (await page.locator(`.cover img`).boundingBox())!
        expect(cover.x + cover.width).toBeLessThanOrEqual(600)
      } else {
        expect(box.x + box.width).toBeLessThanOrEqual(600)
      }
    } finally {
      await page.close()
      await context.close()
    }
  })
}

test(`a title that fits at no size ends in the overflow state`, async ({ browser }) => {
  const card = await sample(`alternativy-saas-pegasus`)
  const context = await cardContext(browser, NO_FONTS)
  const { page, state } = await openCard(context, {
    ...card,
    title: `Unbreakable`.repeat(20),
    seoTitle: null,
  })
  try {
    expect(state).toBe(`overflow`)
  } finally {
    await page.close()
    await context.close()
  }
})
