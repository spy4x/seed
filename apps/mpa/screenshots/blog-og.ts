// Seed's own site: see docs/start-a-product.md
/**
 * Draws the link-preview card of each of Seed's own posts: `deno task og:blog` in
 * `apps/mpa`. It renders `blog-og.html` at 1200×630 once per post file, each language's own words
 * over the post's shared cover, and writes `libs/server/blog/seed-posts/og/<slug>.jpg`, which the
 * website serves at `/blog/og/<slug>.jpg` as the post's `og:image`.
 *
 * The cards are files in the repository, made here and never on a request, so no address of the
 * website renders text it was sent. Run it again after a post's title, cover or length changes;
 * `og-cards.test.ts` fails while a post has no card. Needs `magick`; the fonts come
 * from the pinned `geist` package that `capture.ts` downloads.
 */
import { chromium } from "playwright"
import { join } from "@std/path"
import { SEED_POSTS_DIR } from "@server/blog/seed-posts.ts"
import { CACHE, geistFonts, MASTERS, run } from "./capture.ts"
import { blogCards, cardContext, openCard } from "./blog-og-card.ts"

const OG_DIR = join(SEED_POSTS_DIR, `og`)
/** A card stays under this, so a link preview loads at once. */
const BUDGET = 150 * 1024

async function main(): Promise<void> {
  for (const dir of [MASTERS, CACHE, OG_DIR]) await Deno.mkdir(dir, { recursive: true })
  await geistFonts()
  const cards = await blogCards()
  const failures: string[] = []
  const browser = await chromium.launch()
  try {
    const context = await cardContext(browser, CACHE)
    for (const card of cards) {
      const { page, state } = await openCard(context, card)
      // A cut title is never written: the card fails instead.
      if (state !== `ready`) {
        failures.push(
          state === `error`
            ? `${card.slug}: the cover ${card.coverFile} did not load`
            : `${card.slug}: the title fits the card at no size`,
        )
        await page.close()
        continue
      }
      const master = join(MASTERS, `blog-og-${card.slug}.png`)
      await page.screenshot({ path: master })
      await page.close()
      const target = join(OG_DIR, `${card.slug}.jpg`)
      let quality = 85
      for (;;) {
        await run(`magick`, [master, `-strip`, `-quality`, String(quality), target])
        if ((await Deno.stat(target)).size <= BUDGET || quality <= 60) break
        quality -= 5
      }
      if ((await Deno.stat(target)).size > BUDGET) failures.push(`${target} is over 150 KB`)
    }
    await context.close()
  } finally {
    await browser.close()
  }
  console.log(`${cards.length - failures.length} of ${cards.length} cards in ${OG_DIR}`)
  if (failures.length) {
    console.error(failures.join(`\n`))
    Deno.exit(1)
  }
}

if (import.meta.main) await main()
