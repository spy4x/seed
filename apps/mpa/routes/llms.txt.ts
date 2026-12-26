import { apiDocsOn, FORM_ACTIONS } from "@ui/shell/progressive.tsx"
import { llmsTxt } from "@spy4x/platform/universal/seo"
import { REPOSITORY_URL, SITE_NAME } from "../brand.ts"
import { blogPages } from "../blog.ts"
import { CATALOG_HEAD, catalogPages } from "../catalog.ts"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import { API_DOCS_PATH } from "../api-docs.ts"
import { DOCS_PATH } from "../docs-site.ts"
import { SITE_PAGES, type SitePage } from "../pages.ts"
import { define } from "../utils.ts"
import { HOME_HEAD } from "./index.tsx"

/**
 * The website for AI assistants (llmstxt.org): what Seed is, then every public page with its
 * description, on this website's own origin. The newsletter page is left out while subscriptions
 * are off, and the API reference while it has no content (`apiDocsOn`). The published guides follow in a Docs section. The blog's live posts follow in a section of their own, which is left out while no post
 * is live or the API cannot answer. A Catalog section names the catalog's page and each category's,
 * and is left out while the catalog is off, has no published item, or the API cannot answer.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const [blog, catalog] = await Promise.all([
      blogPages(ctx.state.api),
      catalogPages(ctx.state.api),
    ])
    const link = ({ path, title, description }: SitePage) => ({
      title,
      url: `${ctx.state.webAppOrigin}${path}`,
      description,
    })
    const body = llmsTxt({
      title: SITE_NAME,
      summary: HOME_HEAD.description,
      sections: [
        {
          title: `Pages`,
          links: SITE_PAGES
            .filter(({ path }) => ctx.state.newsletter || path !== FORM_ACTIONS.subscribe)
            .filter(({ path }) => apiDocsOn(ctx.state.notes) || path !== API_DOCS_PATH)
            .filter(({ path }) => !path.startsWith(`${DOCS_PATH}/`) || path === API_DOCS_PATH)
            .map(link),
        },
        {
          title: `Docs`,
          links: SITE_PAGES
            .filter(({ path }) => path.startsWith(`${DOCS_PATH}/`) && path !== API_DOCS_PATH)
            .map(link),
        },
        ...(blog.length === 0 ? [] : [{
          title: `Blog`,
          links: blog.map(({ path, title, description }) => ({
            title,
            url: `${ctx.state.webAppOrigin}${path}`,
            description,
          })),
        }]),
        ...(catalog.length === 0 ? [] : [{
          title: CATALOG_HEAD.title,
          links: catalog.filter(({ kind }) => kind !== `item`).map(({ path, title, kind }) => ({
            title,
            url: `${ctx.state.webAppOrigin}${path}`,
            description: kind === `catalog`
              ? CATALOG_HEAD.description
              : siteEnglishText().t(`Catalog.categoryIntro`, { category: title }),
          })),
        }]),
        {
          // Seed's own site: see docs/start-a-product.md
          title: `Source code`,
          links: [{
            title: `${SITE_NAME} on GitHub`,
            url: REPOSITORY_URL,
            description: `The code, the README and the docs, under the MIT licence.`,
          }],
        },
      ],
    })
    return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } })
  },
})
