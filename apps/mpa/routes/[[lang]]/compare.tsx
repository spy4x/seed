// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import { Band } from "../../components/band.tsx"
import { CompareAlternatives } from "../../components/compare-alternatives.tsx"
import { CtaBand } from "../../components/cta-band.tsx"
import { SectionIntro } from "../../components/section-intro.tsx"
import { postAddress } from "../../blog.ts"
import {
  alternatives,
  ALTERNATIVES_POSTS,
  CHECKED_ON,
  CompareHero,
  comparePage,
  comparePath,
  CompareTable,
  GUIDE_POSTS,
  link,
  PRODUCTS,
  tableRows,
  useCheckedOn,
} from "../../compare-data.tsx"
import {
  PERSON_JSON_LD,
  REPOSITORY_URL,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  softwareId,
  spaLinks,
} from "../../site.tsx"
import { define } from "../../utils.ts"
import { localePath, siteTranslator } from "../../languages.ts"
import { plainText, useSite } from "../../use-site.tsx"
import { siteEnglishText } from "@ui/site-text.ts"
import type { Language } from "@domain/identity"
import type { Translator } from "@spy4x/platform/universal/i18n"

/** The page's title and description, as search results and social previews show them. */
export function compareHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Compare.title`), description: t.t(`Compare.description`) }
}

/** The page's head in English, for the page list. */
export const COMPARE_HEAD = compareHead(siteEnglishText())

/** The questions by their catalog keys, each written out so the catalog test finds it. */
const FAQ = [
  { id: `faq-neutral`, question: `CompareFaq.neutralQuestion`, answer: `CompareFaq.neutralAnswer` },
  { id: `faq-wrong-row`, question: `CompareFaq.wrongQuestion`, answer: `CompareFaq.wrongAnswer` },
  { id: `faq-paid-kits`, question: `CompareFaq.paidQuestion`, answer: `CompareFaq.paidAnswer` },
] as const

/** The questions in the language of `t`, each answer as plain text for the structured data. */
function faqItems(t: Translator<string>) {
  return FAQ.map(({ id, question, answer }) => ({
    id,
    answer,
    question: t.t(question),
    answerText: plainText(t, answer),
  }))
}

/** The page's structured data: the page and its date, the trail to it, its author and the FAQ. */
function compareJsonLd(t: Translator<string>, origin: string, language: Language): unknown[] {
  const url = `${origin}${localePath(language, `/compare`)}`
  const head = compareHead(t)
  return [
    {
      "@type": `WebPage`,
      "@id": `${url}#webpage`,
      url,
      name: head.title,
      description: head.description,
      inLanguage: language,
      dateModified: CHECKED_ON,
      author: { "@id": PERSON_JSON_LD["@id"] },
      about: { "@id": softwareId(origin) },
    },
    siteBreadcrumbsJsonLd(origin, `/compare`, t.t(`Compare.crumb`), language),
    PERSON_JSON_LD,
    faqPageJsonLd(
      faqItems(t).map(({ id, question, answerText }) => ({ id, question, answerText })),
    ),
  ]
}

function Table(): JSX.Element {
  const site = useSite()
  const { t, rich, href } = site
  const checkedOn = useCheckedOn()
  return (
    <Band id="table" labelledBy="table-title">
      <div class="flex flex-col gap-12">
        <SectionIntro
          id="table-title"
          eyebrow={t.t(`Compare.tableEyebrow`)}
          title={t.t(`Compare.tableTitle`)}
          lead={t.t(`Compare.tableLead`)}
        />
        <CompareTable
          caption={t.t(`Compare.caption`, { date: checkedOn })}
          products={PRODUCTS}
          rows={tableRows(site)}
          method={t.t(`Compare.method`)}
          fit={t.t(`Compare.fit`)}
        />
        <ul class="flex max-w-3xl list-disc flex-col gap-2 ps-6 text-sm text-muted">
          <li>{rich(`Compare.gap`, { status: link(href(`/features#status`)) })}</li>
          <li>
            {rich(`Compare.shipfastPrices`, { sales: link(`https://shipfa.st/`) }, {
              date: checkedOn,
            })}
          </li>
          <li>
            {rich(`Compare.more`, {
              features: link(href(`/features`)),
              pricing: link(href(`/pricing`)),
            })}
          </li>
        </ul>
      </div>
    </Band>
  )
}

function Alternatives(): JSX.Element {
  const { t, language } = useSite()
  const checkedOn = useCheckedOn()
  // Each alternative with a column links to its own page; "Build it yourself" has none.
  const items = alternatives(t).map((item) =>
    comparePage(item.id) ? { ...item, page: comparePath(item.id, language) } : item
  )
  return (
    <Band tone="alt" id="alternatives" labelledBy="alternatives-title">
      <div class="flex flex-col gap-12">
        <SectionIntro
          id="alternatives-title"
          eyebrow={t.t(`Compare.fitEyebrow`)}
          title={t.t(`Compare.fitTitle`)}
          lead={t.t(`Compare.fitLead`)}
        />
        <CompareAlternatives items={items} checkedOn={checkedOn} />
        <div class="flex flex-col gap-2">
          <h3 class="text-lg font-semibold">{t.t(`Compare.postsTitle`)}</h3>
          <ul class="flex flex-wrap gap-x-6">
            {ALTERNATIVES_POSTS.map(({ id, name, slugs }) => (
              <li key={id}>
                <a
                  href={postAddress({ language, slug: slugs[language] })}
                  class="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-9"
                  data-e2e="compare-alternatives-post"
                >
                  {t.t(`Compare.postLink`, { product: name })}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div class="flex flex-col gap-2">
          <h3 class="text-lg font-semibold">{t.t(`Compare.guidesTitle`)}</h3>
          <ul class="flex flex-wrap gap-x-6">
            {GUIDE_POSTS.map(({ id, label, slugs }) => (
              <li key={id}>
                <a
                  href={postAddress({ language, slug: slugs[language] })}
                  class="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-9"
                  data-e2e="compare-guide-post"
                >
                  {t.t(label)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Band>
  )
}

function Questions(): JSX.Element {
  const { t, rich } = useSite()
  return (
    <Band id="faq" labelledBy="faq-title" width="3xl">
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="faq-title"
          eyebrow={t.t(`Compare.faqEyebrow`)}
          title={t.t(`Compare.faqTitle`)}
        />
        <FaqList
          items={faqItems(t).map((item) => ({
            id: item.id,
            question: item.question,
            answer: <p>{rich(item.answer, { issue: link(`${REPOSITORY_URL}/issues`) })}</p>,
          }))}
        />
      </div>
    </Band>
  )
}

/**
 * The comparison with other SaaS starters: the check date and why to trust it first, then the
 * table with its method and fit, when another starter is the better pick, the questions and the
 * way into the demo. Server-rendered; it needs no JavaScript.
 */
export default define.page(function Compare({ state }) {
  const spa = spaLinks(state)
  const t = siteTranslator(state.language)
  const head: SitePageHead = {
    ...compareHead(t),
    og: `compare`,
    jsonLd: compareJsonLd(t, state.webAppOrigin, state.language),
  }
  return (
    <SiteFrame state={state} path="/compare" head={head}>
      <CompareHero
        title={t.t(`Compare.heroTitle`)}
        lead={t.t(`Compare.heroLead`)}
        demoHref={spa.try}
      />
      <Table />
      <Alternatives />
      <Questions />
      <CtaBand
        demoHref={spa.try}
        title={t.t(`Compare.ctaTitle`)}
        lead={t.t(`Compare.ctaLead`)}
      />
    </SiteFrame>
  )
})
