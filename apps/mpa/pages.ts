import { API_DOCS_HEAD, API_DOCS_PATH } from "./api-docs.ts"
import { ADMIN_HEAD, ADMIN_UPDATED } from "./routes/[[lang]]/admin.tsx"
import { COMPARE_HEAD } from "./routes/[[lang]]/compare.tsx"
import { CHECKED_ON, COMPARE_PAGES, comparePageHead, comparePath } from "./compare-data.tsx"
import { CHECKLIST_HEAD, CHECKLIST_UPDATED } from "./routes/[[lang]]/saas-launch-checklist.tsx"
import { CHECKLIST_PATH } from "./launch-checklist.ts"
import { FEATURES_HEAD, FEATURES_UPDATED } from "./routes/[[lang]]/features.tsx"
import { FEATURE_PAGES, featurePageIn, featurePath } from "./features-data.tsx"
import { HOME_HEAD, HOME_UPDATED } from "./routes/index.tsx"
import { PRICING_HEAD, PRICING_UPDATED } from "./routes/[[lang]]/pricing.tsx"
import { FOR_FOUNDERS_HEAD, FOR_FOUNDERS_UPDATED } from "./routes/[[lang]]/for-founders.tsx"
import { BUILT_WITH_HEAD, BUILT_WITH_UPDATED } from "./routes/[[lang]]/built-with.tsx"
import { PRIVACY_HEAD } from "./routes/[[lang]]/privacy.tsx"
import { TERMS_HEAD } from "./routes/[[lang]]/terms.tsx"
import { SUBSCRIBE_HEAD, SUBSCRIBE_UPDATED } from "./subscribers.tsx"
import { CHANGELOG, CHANGELOG_PATH } from "./changelog.ts"
import { DOC_SLUGS, DOCS_PATH, readDoc } from "./docs-site.ts"
import { CHANGELOG_HEAD } from "./routes/[[lang]]/changelog.tsx"
import { DOCS_HEAD } from "./routes/[[lang]]/docs/index.tsx"
import { docTitle } from "./routes/[[lang]]/docs/[slug].tsx"
import { siteEnglishText } from "@ui/site-text.ts"
import { FORM_ACTIONS } from "@ui/progressive.tsx"

/** One public page, as `sitemap.xml` and `llms.txt` describe it. */
export interface SitePage {
  path: string
  /** The page's `<title>`, taken from its head. */
  title: string
  /** The page's meta description, taken from its head. */
  description: string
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

/** A page entry from its head, so the title and description are written once, on the page. */
function sitePage(
  path: string,
  head: { title: string; description: string },
  updated: string,
  oneLanguage?: boolean,
): SitePage {
  return { path, title: head.title, description: head.description, updated, oneLanguage }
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
  sitePage(`/`, HOME_HEAD, HOME_UPDATED),
  sitePage(`/features`, FEATURES_HEAD, FEATURES_UPDATED),
  ...FEATURE_PAGES.map((page) =>
    sitePage(featurePath(page.slug), featurePageIn(siteEnglishText(), page), page.updated)
  ),
  sitePage(`/admin`, ADMIN_HEAD, ADMIN_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/compare`, COMPARE_HEAD, CHECKED_ON),
  ...COMPARE_PAGES.map((page) =>
    sitePage(comparePath(page.slug), comparePageHead(siteEnglishText(), page), CHECKED_ON)
  ),
  sitePage(`/pricing`, PRICING_HEAD, PRICING_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/for-founders`, FOR_FOUNDERS_HEAD, FOR_FOUNDERS_UPDATED),
  // Seed's own site: see docs/start-a-product.md
  sitePage(`/built-with`, BUILT_WITH_HEAD, BUILT_WITH_UPDATED),
  sitePage(CHECKLIST_PATH, CHECKLIST_HEAD, CHECKLIST_UPDATED),
  sitePage(API_DOCS_PATH, API_DOCS_HEAD, API_DOCS_HEAD.updated, true),
  sitePage(DOCS_PATH, DOCS_HEAD, day(DOC_PAGES.map(({ updated }) => updated).sort().at(-1)), true),
  ...DOC_PAGES,
  sitePage(CHANGELOG_PATH, CHANGELOG_HEAD, day(CHANGELOG.entries[0]?.date), true),
  sitePage(`/subscribe`, SUBSCRIBE_HEAD, SUBSCRIBE_UPDATED),
  sitePage(`/privacy`, PRIVACY_HEAD, PRIVACY_HEAD.updated, true),
  sitePage(`/terms`, TERMS_HEAD, TERMS_HEAD.updated, true),
]

/**
 * The pages a visitor can open now: {@link SITE_PAGES} without the newsletter page while
 * subscriptions are off, and without the API reference while the notes are off.
 */
export function livePages(flags: { newsletter: boolean; notes: boolean }): readonly SitePage[] {
  return SITE_PAGES
    .filter(({ path }) => flags.newsletter || path !== FORM_ACTIONS.subscribe)
    .filter(({ path }) => flags.notes || path !== API_DOCS_PATH)
}
