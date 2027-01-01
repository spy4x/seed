// Seed's own site: see docs/start-a-product.md
/**
 * Draws one link-preview card in a browser: the part of `blog-og.ts` that `e2e/mpa/og-card.mpa.ts`
 * runs too. It imports nothing that awaits at the top (Playwright loads a spec with `require`).
 */
import type { Browser, BrowserContext, Page } from "playwright"
import { join } from "@std/path"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { readSeedPosts, SEED_COVERS_DIR } from "@server/blog/seed-posts.ts"
import { blogBodyLength } from "@server/blog/render.ts"
import { siteTranslator } from "../languages.ts"

const SCREENSHOTS = new URL(".", import.meta.url).pathname
const ORIGIN = `http://og.invalid`

/** The words on one post's card. */
export interface BlogCard {
  slug: string
  lang: string
  title: string
  /** The post's shorter search title: the card's fallback when `title` fits nowhere. */
  seoTitle: string | null
  /** "seedsaas.com · 6 min read", in the post's language. */
  footer: string
  coverFile: string
}

/** Every Seed post's card, read from its file. A post without a cover gets none. */
export async function blogCards(): Promise<BlogCard[]> {
  const posts = await readSeedPosts(denoFileSystem)
  return posts.flatMap(({ fields, coverFile }) => {
    if (coverFile === null) return []
    const { readingMinutes } = blogBodyLength(fields.bodyMd)
    const minutes = siteTranslator(fields.language).t(`Blog.minutes`, { count: readingMinutes })
    return [{
      slug: fields.slug,
      lang: fields.language,
      title: fields.title,
      seoTitle: fields.seoTitle ?? null,
      footer: `seedsaas.com ${minutes}`,
      coverFile,
    }]
  })
}

/**
 * A 1200×630 browser context that serves the card page. The made-up origin maps to this folder,
 * `fontsDir` and the covers; a file that is missing (a font, say) answers 404 and nothing else
 * loads.
 */
export async function cardContext(browser: Browser, fontsDir: string): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  })
  await context.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    const file = path.startsWith(`/fonts/`)
      ? join(fontsDir, path.slice(7))
      : path.startsWith(`/covers/`)
      ? join(SEED_COVERS_DIR, path.slice(8))
      : join(SCREENSHOTS, path.slice(1))
    await route.fulfill({ path: file }).catch(() => route.fulfill({ status: 404 }))
  })
  await context.route((url) => !url.href.startsWith(ORIGIN), (route) => route.abort())
  return context
}

/**
 * Opens a card in `context` and waits until its title is fitted. The state is `ready` (drawn),
 * `error` (the cover did not load) or `overflow` (the title fits at no size). The caller closes
 * the page.
 */
export async function openCard(
  context: BrowserContext,
  card: Omit<BlogCard, `slug`>,
): Promise<{ page: Page; state: `ready` | `error` | `overflow` }> {
  const page = await context.newPage()
  const query = new URLSearchParams({
    lang: card.lang,
    title: card.title,
    footer: card.footer,
    cover: `/covers/${card.coverFile}`,
  })
  if (card.seoTitle) query.set(`seoTitle`, card.seoTitle)
  await page.goto(`${ORIGIN}/blog-og.html?${query}`)
  await page.locator(`body[data-ready], body[data-error], body[data-overflow]`)
    .waitFor({ state: `attached` })
  if (await page.locator(`body[data-error]`).count()) return { page, state: `error` }
  if (await page.locator(`body[data-overflow]`).count()) return { page, state: `overflow` }
  return { page, state: `ready` }
}
