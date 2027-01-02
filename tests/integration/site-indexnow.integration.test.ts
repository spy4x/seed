/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { sitemapXml } from "@spy4x/platform/universal/seo"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { DEFAULT_ITEM_PATH } from "@server/catalog/tracking.ts"
import { siteIndexNowJob } from "@server/jobs/site-indexnow-job.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The hourly `site.indexnow` job (docs/apps.md#indexnow) against a real Postgres, with a website
 * and an IndexNow that are fakes: what each run tells IndexNow, given the sitemap it reads.
 */

const SITE = `https://www.example.com`
const KEY = `0123456789abcdef`
const OLD = `2026-12-01`
const NEW = `2027-01-01`

/** One website: its sitemap's pages (path to `lastmod`), and every IndexNow call's addresses. */
interface Website {
  pages: Record<string, string>
  /** Replaces the sitemap's answer. */
  answer?: () => Response
  /** What IndexNow answers. */
  status: number
  pings: string[][]
  logged: string[]
  /** Requests for the sitemap. */
  reads: number
  run(on?: boolean): Promise<void>
}

async function withWebsite(
  body: (site: Website, sql: postgres.Sql) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `site_indexnow_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 2,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    if (request.url === `${SITE}/sitemap.xml`) {
      site.reads++
      return site.answer?.() ?? new Response(sitemapXml(
        Object.entries(site.pages).map(([path, day]) => ({
          url: `${SITE}${path}`,
          lastmod: new Date(`${day}T00:00:00Z`),
          alternates: [{ lang: `de`, url: `${SITE}/de${path}` }],
        })),
      ))
    }
    expect(new URL(request.url).hostname).toBe(`api.indexnow.org`)
    site.pings.push((await request.json()).urlList)
    return new Response(null, { status: site.status })
  }) as typeof fetch
  const site: Website = {
    pages: { "/": OLD, "/pricing": OLD, "/compare/other": OLD },
    status: 200,
    pings: [],
    logged: [],
    reads: 0,
    run: (on = true) =>
      Promise.resolve(
        siteIndexNowJob({
          sql,
          setup: on ? { key: KEY, siteUrl: SITE } : null,
          catalogPages: { itemPath: DEFAULT_ITEM_PATH, languages: [`en`] },
          log: (line) => site.logged.push(line),
          fetch: fakeFetch,
        })({} as OutboxEvent),
      ),
  }
  try {
    await createTestDatabase(admin, schema)
    await body(site, sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

Deno.test(`site indexnow: the first run remembers the pages and sends nothing`, async () => {
  await withWebsite(async (site, sql) => {
    await site.run()
    expect(site.pings).toEqual([])
    expect(await sql`SELECT url FROM site_indexnow_pages`).toHaveLength(3)
  })
})

Deno.test(`site indexnow: one ping names the changed and the new page, and the next run none`, async () => {
  await withWebsite(async (site) => {
    await site.run()
    site.pages = { ...site.pages, "/pricing": NEW, "/features/search": OLD }
    await site.run()
    expect(site.pings).toEqual([[`${SITE}/pricing`, `${SITE}/features/search`]])
    await site.run()
    expect(site.pings).toHaveLength(1)
  })
})

Deno.test(`site indexnow: a page that left the sitemap and came back unchanged is not sent`, async () => {
  await withWebsite(async (site) => {
    await site.run()
    const all = site.pages
    site.pages = { "/": OLD }
    await site.run()
    site.pages = all
    await site.run()
    expect(site.pings).toEqual([])
  })
})

Deno.test(`site indexnow: posts and catalog items are left to their own jobs`, async () => {
  await withWebsite(async (site, sql) => {
    await site.run()
    await sql`
      INSERT INTO blog_posts (id, slug, title, description, language, status, publish_at, published_at)
      VALUES (${uuidV7()}, 'hello', 'Hello', 'A post', 'en', 'published', now(), now())
    `
    const category = uuidV7()
    await sql`
      INSERT INTO catalog_categories (id, slug, name, position)
      VALUES (${category}, 'jackets', ${sql.json({ en: `Jackets` })}, 1)
    `
    await sql`
      INSERT INTO catalog_items (id, slug, category_id, name, price, status, published_at)
      VALUES (${uuidV7()}, 'zip', ${category}, ${sql.json({ en: `Zip` })}, 100, 'published', now())
    `
    site.pages = { ...site.pages, "/blog": NEW, "/blog/hello": NEW, "/jackets/zip": NEW }
    await site.run()
    expect(site.pings).toEqual([[`${SITE}/blog`]])
  })
})

Deno.test(`site indexnow: a refused ping is logged without the key and sent again by the next run`, async () => {
  await withWebsite(async (site) => {
    await site.run()
    site.pages = { ...site.pages, "/pricing": NEW }
    site.status = 403
    await site.run()
    expect(site.logged).toHaveLength(1)
    expect(site.logged[0]).toMatch(/^warning: IndexNow was not told about /)
    expect(site.logged[0]).not.toContain(KEY)
    site.status = 200
    await site.run()
    expect(site.pings).toEqual([[`${SITE}/pricing`], [`${SITE}/pricing`]])
  })
})

Deno.test(`site indexnow: a sitemap that cannot be read is logged and forgets nothing`, async () => {
  await withWebsite(async (site) => {
    await site.run()
    const answers = [
      () => new Response(`down`, { status: 502 }),
      () => new Response(`<html><body>Hello</body></html>`),
      () => new Response(`not xml`),
      () => {
        throw new TypeError(`no route`)
      },
    ]
    for (const answer of answers) {
      site.answer = answer
      await site.run()
    }
    expect(site.logged).toHaveLength(answers.length)
    for (const line of site.logged) expect(line).toMatch(/^warning: IndexNow: .*sitemap/)
    site.answer = undefined
    await site.run()
    expect(site.pings).toEqual([])
  })
})

Deno.test(`site indexnow: an address on another host is never sent`, async () => {
  await withWebsite(async (site) => {
    await site.run()
    site.answer = () =>
      new Response(sitemapXml([
        { url: `https://elsewhere.example/a`, lastmod: new Date(NEW) },
        { url: `${SITE}/pricing`, lastmod: new Date(NEW) },
      ]))
    await site.run()
    expect(site.pings).toEqual([[`${SITE}/pricing`]])
  })
})

Deno.test(`site indexnow: with IndexNow off it reads nothing`, async () => {
  await withWebsite(async (site) => {
    await site.run(false)
    expect(site.reads).toBe(0)
  })
})
