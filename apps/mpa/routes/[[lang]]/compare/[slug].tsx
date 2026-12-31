// Seed's own site: see docs/start-a-product.md
// A comparison page exists in every language the site serves: its words are keys of the `site`
// catalog, and its data comes from `compare-data.tsx`, the same as `/compare`'s.
import type { JSX } from "preact"
import type { Context } from "@spy4x/preact-server"
import type { Language } from "@domain/identity"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { IconArrowRight } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { breadcrumbListJsonLd } from "@spy4x/platform/universal/seo"
import { Band } from "../../../components/band.tsx"
import { CompareAlternatives } from "../../../components/compare-alternatives.tsx"
import { CtaBand } from "../../../components/cta-band.tsx"
import { SectionIntro } from "../../../components/section-intro.tsx"
import {
  alternatives,
  CompareHero,
  type ComparePage,
  comparePage,
  comparePageHead,
  comparePath,
  CompareTable,
  link,
  pageRows,
  useCheckedOn,
} from "../../../compare-data.tsx"
import { localePath, pathLanguage, siteTranslator } from "../../../languages.ts"
import {
  PERSON_JSON_LD,
  SITE_NAME,
  SiteFrame,
  softwareId,
  type SpaLinks,
  spaLinks,
} from "../../../site.tsx"
import { useSite } from "../../../use-site.tsx"
import { define, type State } from "../../../utils.ts"

/**
 * Seed against one alternative, built from the rows and facts `/compare` shows. Every language's
 * address answers in that language; a slug of no page, "build-it-yourself" and `constructor`
 * among them, answers 404.
 */
export const handler = define.handlers({
  GET(ctx) {
    const page = comparePage(ctx.params.slug ?? ``)
    if (!page) return renderNotFound(ctx)
    const { language } = ctx.state
    const t = siteTranslator(language)
    return ctx.render(
      <SiteFrame
        state={ctx.state}
        path={comparePath(page.slug)}
        head={{
          ...comparePageHead(t, page),
          og: `compare`,
          jsonLd: pageJsonLd(t, ctx.state.webAppOrigin, page, language),
        }}
      >
        <ComparePageBody page={page} spa={spaLinks(ctx.state)} />
      </SiteFrame>,
    )
  },
})

/** The page's structured data: the page and its check date, its trail and its author. */
function pageJsonLd(
  t: Translator<string>,
  origin: string,
  page: ComparePage,
  language: Language,
): unknown[] {
  const url = `${origin}${comparePath(page.slug, language)}`
  const head = comparePageHead(t, page)
  return [
    {
      "@type": `WebPage`,
      "@id": `${url}#webpage`,
      url,
      name: head.title,
      description: head.description,
      inLanguage: language,
      dateModified: page.checkedOn,
      author: { "@id": PERSON_JSON_LD[`@id`] },
      about: { "@id": softwareId(origin) },
    },
    PERSON_JSON_LD,
    breadcrumbListJsonLd(url, [
      { name: SITE_NAME, href: `${origin}${localePath(language, `/`)}` },
      { name: t.t(`Compare.crumb`), href: `${origin}${localePath(language, `/compare`)}` },
      { name: t.t(`ComparePage.vs`, { product: page.product }) },
    ]),
  ]
}

const LINK =
  `inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline sm:min-h-9`

/**
 * The hero, the two-column table with its notes, the product's facts card, the links to every
 * starter and every feature, and the way into the demo. Server-rendered; it needs no JavaScript.
 */
function ComparePageBody(
  { page, spa }: { page: ComparePage; spa: SpaLinks },
): JSX.Element {
  const site = useSite()
  const { t, rich, href } = site
  const checkedOn = useCheckedOn(page.checkedOn)
  const vs = t.t(`ComparePage.vs`, { product: page.product })
  const facts = alternatives(t).filter(({ id }) => id === page.slug)
  return (
    <>
      <CompareHero
        title={vs}
        lead={t.t(`ComparePage.lead`, { product: page.product })}
        spa={spa}
        checkedOn={page.checkedOn}
      />
      <Band id="table" labelledBy="table-title">
        <div class="flex flex-col gap-12">
          <SectionIntro
            id="table-title"
            eyebrow={t.t(`Compare.tableEyebrow`)}
            title={t.t(`Compare.tableTitle`)}
            lead={t.t(`Compare.tableLead`)}
          />
          <CompareTable
            caption={t.t(`ComparePage.caption`, { product: page.product, date: checkedOn })}
            products={[SITE_NAME, page.product]}
            rows={pageRows(site, page)}
            method={t.t(`ComparePage.method`, {
              heading: t.t(`ComparePage.factsTitle`, { product: page.product }),
            })}
            fit={t.t(`ComparePage.fit`)}
            day={page.checkedOn}
            class="max-w-3xl"
          />
          <ul class="flex max-w-3xl list-disc flex-col gap-2 ps-6 text-sm text-muted">
            <li>{rich(`Compare.gap`, { status: link(href(`/features#status`)) })}</li>
            {page.slug === `shipfast` && (
              <li>
                {rich(`Compare.shipfastPrices`, { sales: link(`https://shipfa.st/`) }, {
                  date: checkedOn,
                })}
              </li>
            )}
          </ul>
        </div>
      </Band>
      <Band tone="alt" id="alternatives" labelledBy="alternatives-title">
        <div class="flex flex-col gap-12">
          <SectionIntro
            id="alternatives-title"
            eyebrow={t.t(`Compare.fitEyebrow`)}
            title={t.t(`ComparePage.factsTitle`, { product: page.product })}
            lead={t.t(`ComparePage.factsLead`)}
          />
          <div class="max-w-xl">
            <CompareAlternatives items={facts} checkedOn={checkedOn} />
          </div>
          <p class="flex flex-wrap gap-x-6">
            <a href={href(`/compare`)} class={LINK} data-e2e="compare-page-all">
              {t.t(`ComparePage.all`)} <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
            <a href={href(`/features`)} class={LINK} data-e2e="compare-page-features">
              {t.t(`FeaturePage.all`)} <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
          </p>
        </div>
      </Band>
      <CtaBand
        {...spa.cta}
        title={t.t(`Compare.ctaTitle`)}
        lead={spa.try ? t.t(`Compare.ctaLead`) : undefined}
      />
    </>
  )
}

/** The 404 of an address with no comparison page, and the way to every starter compared. */
function renderNotFound(ctx: Context<State>): Response | Promise<Response> {
  const t = siteTranslator(ctx.state.language)
  return ctx.render(
    <SiteFrame
      state={ctx.state}
      path={pathLanguage(ctx.url.pathname).path}
      head={{
        title: t.t(`ComparePage.missingTitle`),
        description: t.t(`ComparePage.missingDescription`),
        noindex: true,
      }}
    >
      <section
        aria-labelledby="compare-missing"
        class="site-glow flex min-h-[60vh] items-center"
        data-e2e="compare-page-missing"
        data-analytics-view="not-found"
      >
        <div class="mx-auto flex w-full max-w-md flex-col items-start gap-6 px-4 py-16">
          <p class="font-mono text-6xl font-semibold text-muted" aria-hidden="true">404</p>
          <h1 id="compare-missing" class="text-3xl font-semibold tracking-tight text-balance">
            {t.t(`ComparePage.missingTitle`)}
          </h1>
          <p class="text-muted text-pretty">{t.t(`ComparePage.missingDescription`)}</p>
          <Button href={localePath(ctx.state.language, `/compare`)}>
            {t.t(`ComparePage.all`)}
          </Button>
        </div>
      </section>
    </SiteFrame>,
    { status: 404 },
  )
}
