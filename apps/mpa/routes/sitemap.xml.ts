import { sitemapXml } from "@spy4x/platform/universal/seo"
import { blogPages } from "../blog.ts"
import { catalogPages } from "../catalog.ts"
import { livePages } from "../pages.ts"
import { languageAlternates } from "../site.tsx"
import { define } from "../utils.ts"
import { localePath, SITE_LANGUAGES } from "../languages.ts"

/**
 * Lists the website's public pages, each at its address on this website's own origin, with the
 * day it last changed. A page is listed once per language (`/pricing`,
 * `/de/pricing`, …), except one that is English at every address: the legal pages and the API
 * reference, the docs and the changelog are listed at their English address only; every other page
 * names its language versions (`hreflang`), as its own head does. The newsletter page is left out while
 * subscriptions are off, and the API reference while it has no content (`apiDocsOn`). The blog's index in each language with a live post follows, then each
 * post at its own language's address, with the day it was published or last significantly
 * updated; a translated post names itself and each live translation (`hreflang`), with
 * `x-default` when one is English. With no live post, or while the API cannot answer, the blog is
 * left out. The catalog's
 * page, each category's and each item's follow, in every language both the site and the catalog
 * keep, each item with its cover photo; while the catalog is off, has no published item, or the
 * API cannot answer, the catalog is left out. The home and admin panel videos have their own sitemap, `/video-sitemap.xml`.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const origin = ctx.state.webAppOrigin
    const everyLanguage = (path: string, oneLanguage = false) =>
      oneLanguage ? [path] : SITE_LANGUAGES.map((language) => localePath(language, path))
    /** An entry's `hreflang` links, the key left out when the page has none. */
    const linked = (path: string, head: Parameters<typeof languageAlternates>[2]) => {
      const alternates = languageAlternates(origin, path, head)
        .map(({ hreflang, href }) => ({ lang: hreflang, url: href }))
      return alternates.length > 0 ? { alternates } : {}
    }
    const body = sitemapXml([
      ...livePages(ctx.state).flatMap(({ path, updated, oneLanguage }) => {
        const alternates = linked(path, { oneLanguage })
        return everyLanguage(path, oneLanguage).map((address) => ({
          url: `${origin}${address}`,
          lastmod: new Date(`${updated}T00:00:00Z`),
          ...alternates,
        }))
      }),
      // An index names no versions: `[]`, since `undefined` would mean every site language.
      ...(await blogPages(ctx.state.api)).map(({ path, lastmod, versions = [] }) => ({
        url: `${origin}${path}`,
        lastmod: new Date(lastmod),
        ...linked(path, { alternates: versions }),
      })),
      ...(await catalogPages(ctx.state.api)).flatMap(({ path, languages, lastmod, images }) => {
        const alternates = linked(path, {
          alternates: languages.map((language) => ({ language, path })),
        })
        return languages.map((language) => ({
          url: `${origin}${localePath(language, path)}`,
          lastmod: new Date(lastmod),
          ...(images.length > 0 ? { images: images.map((image) => `${origin}${image}`) } : {}),
          ...alternates,
        }))
      }),
    ])
    return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } })
  },
})
