import { API_DOCS_HEAD, API_DOCS_PATH } from "./api-docs.ts"
import { ADMIN_UPDATED, adminHead } from "./routes/[[lang]]/admin.tsx"
import { compareHead } from "./routes/[[lang]]/compare.tsx"
import { CHECKED_ON, COMPARE_PAGES, comparePageHead, comparePath } from "./compare-data.tsx"
import { CHECKLIST_UPDATED, checklistHead } from "./routes/[[lang]]/saas-launch-checklist.tsx"
import { CHECKLIST_PATH } from "./launch-checklist.ts"
import { FEATURES_UPDATED, featuresHead } from "./routes/[[lang]]/features.tsx"
import { FEATURE_PAGES, featurePageIn, featurePath } from "./features-data.tsx"
import { HOME_UPDATED, homeHead } from "./routes/index.tsx"
import { PRICING_UPDATED, pricingHead } from "./routes/[[lang]]/pricing.tsx"
import { FOR_FOUNDERS_UPDATED, forFoundersHead } from "./routes/[[lang]]/for-founders.tsx"
import { GET_APP_PATH, GET_APP_UPDATED, getAppHead } from "./routes/[[lang]]/app.tsx"
import { BUILT_WITH_UPDATED, builtWithHead } from "./routes/[[lang]]/built-with.tsx"
import { PRIVACY_HEAD } from "./routes/[[lang]]/privacy.tsx"
import { TERMS_HEAD } from "./routes/[[lang]]/terms.tsx"
import { SUBSCRIBE_UPDATED, subscribeHead } from "./subscribers.tsx"
import { CHANGELOG, CHANGELOG_PATH } from "./changelog.ts"
import { DOC_SLUGS, DOCS_PATH, readDoc } from "./docs-site.ts"
import { CHANGELOG_HEAD } from "./routes/[[lang]]/changelog.tsx"
import { DOCS_HEAD } from "./routes/[[lang]]/docs/index.tsx"
import { docTitle } from "./routes/[[lang]]/docs/[slug].tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import { apiDocsOn, FORM_ACTIONS } from "@ui/shell/progressive.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"

/** A page's title and description. */
interface PageHead {
  title: string
  description: string
}

/** One public page, as `sitemap.xml` and `llms.txt` describe it. */
export interface SitePage {
  path: string
  /** The page's English `<title>`, taken from its head. */
  title: string
  /** The page's English meta description, taken from its head. */
  description: string
  /** The page's head in the language of `t`; only a page that is translated has one. */
  headIn?: (t: Translator<string>) => PageHead
  /**
   * The day the page's content last changed, `YYYY-MM-DD`: the sitemap's `lastmod`. Set by hand
   * when the content changes, never the build date: a date that changes on every deploy tells a
   * crawler nothing.
   */
  updated: string
  /**
   * The page is English at every language's address, such as a legal page, so only its English
   * address is listed. Every other page is listed once per language.
   */
  oneLanguage?: boolean
}

/**
 * A page entry from its head, so the title and description are written once, on the page. A
 * translated page passes its head function, a page that is English everywhere its English head.
 */
function sitePage(
  path: string,
  head: PageHead | ((t: Translator<string>) => PageHead),
  updated: string,
  oneLanguage?: boolean,
): SitePage {
  const headIn = typeof head === `function` ? head : undefined
  const { title, description } = headIn?.(siteEnglishText()) ?? head as PageHead
  return { path, title, description, headIn, updated, oneLanguage }
}

/**
 * The day the changelog and the docs were first published: their date when the build had no
 * history to read (`deno task changelog` did not run), so the sitemap still dates them.
 */
export const DOCS_PUBLISHED = `2026-11-01`

/** The day `iso` falls on, `YYYY-MM-DD`, or {@link DOCS_PUBLISHED} without one. */
function day(iso: string | undefined): string {
  return iso?.slice(0, 10) ?? DOCS_PUBLISHED
}

/** Every published guide, each English at every language's address. */
const DOC_PAGES: readonly SitePage[] = DOC_SLUGS.map((slug) => {
  const doc = readDoc(slug, (path) => path)!
  return sitePage(
    `${DOCS_PATH}/${slug}`,
    { title: docTitle(doc.title), description: doc.description },
    day(doc.updated),
    true,
  )
})

/**
 * The website's public pages, in the order a visitor meets them. It lives apart from `site.tsx`
 * because it reads every page's head, and every page imports `site.tsx`.
 */
export const SITE_PAGES: readonly SitePage[] = [
  sitePage(`/`, homeHead, HOME_UPDATED),
  sitePage(`/features`, featuresHead, FEATURES_UPDATED),
  ...FEATURE_PAGES.map((page) =>
    sitePage(featurePath(page.slug), (t) => featurePageIn(t, page), page.updated)
  ),
  sitePage(`/admin`, adminHead, ADMIN_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/compare`, compareHead, CHECKED_ON),
  ...COMPARE_PAGES.map((page) =>
    sitePage(comparePath(page.slug), (t) => comparePageHead(t, page), page.checkedOn)
  ),
  sitePage(`/pricing`, pricingHead, PRICING_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/for-founders`, forFoundersHead, FOR_FOUNDERS_UPDATED),
  sitePage(GET_APP_PATH, getAppHead, GET_APP_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/built-with`, builtWithHead, BUILT_WITH_UPDATED),
  sitePage(CHECKLIST_PATH, checklistHead, CHECKLIST_UPDATED),
  sitePage(API_DOCS_PATH, API_DOCS_HEAD, API_DOCS_HEAD.updated, true),
  sitePage(DOCS_PATH, DOCS_HEAD, day(DOC_PAGES.map(({ updated }) => updated).sort().at(-1)), true),
  ...DOC_PAGES,
  sitePage(CHANGELOG_PATH, CHANGELOG_HEAD, day(CHANGELOG.entries[0]?.date), true),
  sitePage(`/subscribe`, subscribeHead, SUBSCRIBE_UPDATED),
  sitePage(`/privacy`, PRIVACY_HEAD, PRIVACY_HEAD.updated, true),
  sitePage(`/terms`, TERMS_HEAD, TERMS_HEAD.updated, true),
]

/**
 * The pages a visitor can open now: {@link SITE_PAGES} without the newsletter page while
 * subscriptions are off, and without the API reference while it has no content (`apiDocsOn`).
 */
export function livePages(flags: { newsletter: boolean; notes: boolean }): readonly SitePage[] {
  return SITE_PAGES
    .filter(({ path }) => flags.newsletter || path !== FORM_ACTIONS.subscribe)
    .filter(({ path }) => apiDocsOn(flags.notes) || path !== API_DOCS_PATH)
}
