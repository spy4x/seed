import type postgres from "postgres"
import { childElement, childElements, parseXml, textContent } from "@spy4x/platform/universal/xml"
import { INDEXNOW_MAX_URLS } from "@spy4x/integrations/indexnow"
import type { Language } from "@domain/identity"
import { blogPostUrls } from "../blog/blog-indexnow-job.ts"
import { catalogItemUrls, type CatalogPages } from "../catalog/catalog-indexnow-job.ts"
import { type IndexNowSetup, pingIndexNow } from "./indexnow.ts"
import type { JobHandler } from "./jobs.ts"

/** The hourly job that tells IndexNow which of the website's own pages are new or changed. */
export const SITE_INDEXNOW_JOB = `site.indexnow`

const SITEMAP_NS = `http://www.sitemaps.org/schemas/sitemap/0.9`

/** How long the job waits for the website's sitemap. */
const SITEMAP_TIMEOUT_MS = 10_000

/** What the `site.indexnow` job needs. */
export interface SiteIndexNowJobDeps {
  sql: postgres.Sql
  /** `null` while IndexNow is off: the job reads and sends nothing. */
  setup: IndexNowSetup | null
  /** How the website names a catalog item's pages, which `catalog.indexnow` sends. */
  catalogPages: CatalogPages
  /** Told once when the sitemap cannot be read or a ping fails. Never gets the key. */
  log: (line: string) => void
  /** Defaults to `globalThis.fetch`; tests pass a fake. */
  fetch?: typeof fetch
}

/**
 * The website's own addresses in its sitemap, each with its `lastmod` (empty without one), or why
 * the sitemap could not be read. An address on another host is left out: IndexNow refuses a whole
 * call that holds one.
 */
async function readSitemap(
  siteUrl: string,
  fetcher: typeof fetch,
): Promise<{ success: true; output: Map<string, string> } | { success: false; error: string }> {
  let xml: string
  try {
    const response = await fetcher(`${siteUrl}/sitemap.xml`, {
      redirect: `manual`,
      signal: AbortSignal.timeout(SITEMAP_TIMEOUT_MS),
    })
    xml = await response.text()
    if (response.status !== 200) {
      return { success: false, error: `the sitemap answered ${response.status}` }
    }
  } catch (error) {
    return { success: false, error: `the sitemap did not answer (${(error as Error).name})` }
  }
  const parsed = parseXml(xml)
  if (!parsed.success || parsed.output.name !== `urlset`) {
    return { success: false, error: `the sitemap is not one a search engine can read` }
  }
  const pages = new Map<string, string>()
  for (const entry of childElements(parsed.output, SITEMAP_NS, `url`)) {
    const text = (name: string) => {
      const element = childElement(entry, SITEMAP_NS, name)
      return element ? textContent(element).trim() : ``
    }
    const url = text(`loc`)
    if (url.startsWith(`${siteUrl}/`)) pages.set(url, text(`lastmod`))
  }
  return { success: true, output: pages }
}

/** The addresses the `blog.indexnow` and `catalog.indexnow` jobs send themselves. */
async function addressesOfOtherJobs(
  { sql, catalogPages }: SiteIndexNowJobDeps,
  siteUrl: string,
): Promise<Set<string>> {
  const posts = await sql<{ language: Language; slug: string }[]>`
    SELECT language, slug FROM blog_posts WHERE published_at IS NOT NULL
  `
  const items = await sql<{ slug: string; categorySlug: string | null }[]>`
    SELECT i.slug, c.slug AS category_slug
    FROM catalog_items i LEFT JOIN catalog_categories c ON c.id = i.category_id
    WHERE i.published_at IS NOT NULL
  `
  return new Set([
    ...posts.flatMap((post) => blogPostUrls(post, [], siteUrl)),
    ...items.flatMap((item) => catalogItemUrls(item, catalogPages, siteUrl)),
  ])
}

/**
 * The `site.indexnow` job: it reads the website's sitemap and tells IndexNow about each page that
 * is new or whose `lastmod` changed since the last run, so a deploy that changes a page defined in
 * code is announced within the hour. Posts and catalog items are left to their own jobs.
 *
 * The first run only remembers the pages. A page is remembered once IndexNow took it, so a refused
 * ping is logged and sent again by the next run. A page that leaves the sitemap stays remembered:
 * the sitemap leaves the blog and the catalog out while the API cannot answer, and their return is
 * no change. A sitemap that cannot be read is logged, and the next run reads it again.
 */
export function siteIndexNowJob(deps: SiteIndexNowJobDeps): JobHandler {
  return async () => {
    const { sql, setup, log } = deps
    if (!setup) return
    const sitemap = await readSitemap(setup.siteUrl, deps.fetch ?? globalThis.fetch)
    if (!sitemap.success) {
      log(`warning: IndexNow: ${sitemap.error}, so no changed page was sent`)
      return
    }
    const remember = async (pages: [url: string, lastmod: string][]) => {
      await sql`
        INSERT INTO site_indexnow_pages (url, lastmod)
        SELECT * FROM unnest(
          ${pages.map(([url]) => url)}::text[], ${pages.map(([, lastmod]) => lastmod)}::text[]
        )
        ON CONFLICT (url) DO UPDATE SET lastmod = EXCLUDED.lastmod
      `
    }
    const rows = await sql<{ url: string; lastmod: string }[]>`
      SELECT url, lastmod FROM site_indexnow_pages
    `
    if (rows.length === 0) return await remember([...sitemap.output])

    const known = new Map(rows.map(({ url, lastmod }) => [url, lastmod]))
    const changed = [...sitemap.output].filter(([url, lastmod]) => known.get(url) !== lastmod)
    if (changed.length === 0) return
    const others = await addressesOfOtherJobs(deps, setup.siteUrl)
    const own = changed.filter(([url]) => !others.has(url))
    for (let from = 0; from < own.length; from += INDEXNOW_MAX_URLS) {
      const pages = own.slice(from, from + INDEXNOW_MAX_URLS)
      const urls = pages.map(([url]) => url)
      if (!await pingIndexNow(setup, urls, `${urls.length} changed page(s)`, deps)) return
      await remember(pages)
    }
  }
}
