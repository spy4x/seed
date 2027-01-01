// Seed's own site: see docs/start-a-product.md
// The comparison with other SaaS starters, shared by `/compare` and each `/compare/<slug>` page:
// the check date, the table's columns and rows, the facts of each alternative and the parts both
// pages draw the same way.
import type { ComponentChildren, JSX } from "preact"
import { IconGitHub } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { type ComparisonRow, ComparisonTable } from "@spy4x/preact-ui/comparison-table"
import { useFormat } from "@spy4x/preact-ui/format"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { Language } from "@domain/identity"
import type { Alternative } from "./components/compare-alternatives.tsx"
import { DEFAULT_LANGUAGE, languageList, localePath } from "./languages.ts"
import { REPOSITORY_URL, SITE_AUTHOR, SITE_NAME, type SpaLinks } from "./site.tsx"
import { type Site, useSite } from "./use-site.tsx"

/**
 * The day every row was read off the products' own pages: the hero's "Checked" line, the JSON-LD
 * `dateModified` and the sitemap's `lastmod`. Re-check at least every three months. The one-time
 * purchases and merchant of record rows were read on 2026-12-31.
 */
export const CHECKED_ON = `2026-10-16`

/** The day the pages of {@link PAGE_PRODUCTS} were read: each page and card says so itself. */
const MORE_STARTERS_CHECKED_ON = `2026-12-16`

/** `day` (by default {@link CHECKED_ON}) as the hero's "Checked" line shows it, so a page names a day one way. */
export function useCheckedOn(day = CHECKED_ON): string {
  return useFormat().utc().date(day)
}

/** The columns of the table on `/compare`, Seed first: the table highlights the first one as ours. */
export const PRODUCTS = [
  SITE_NAME,
  `ShipFast`,
  `Supastarter`,
  `Makerkit`,
  `Next.js SaaS Starter`,
  `Open SaaS`,
] as const

/** The starters that have a page of their own and no column on `/compare`, whose table is full. */
const PAGE_PRODUCTS = [`create-t3-app`, `Bullet Train`, `ixartz SaaS Boilerplate`] as const

/** Every product with values in {@link rows}: the columns of {@link PRODUCTS}, then these. */
const ALL_PRODUCTS = [...PRODUCTS, ...PAGE_PRODUCTS] as const

/** One product of {@link ALL_PRODUCTS}. */
type Product = typeof ALL_PRODUCTS[number]

/** A row's note and the products it explains. */
interface RowNote {
  text: string
  /**
   * The products whose value the note explains, such as Makerkit for "Makerkit: the Lite kit
   * only". Left out, the note explains the capability itself and holds for every product.
   */
  about?: readonly Product[]
}

/** A row of the table: its values and notes, from which a page picks the note of its columns. */
export interface CompareRow extends Omit<ComparisonRow, `note`> {
  notes: readonly RowNote[]
}

/** A row's note: its catalog key, the products it explains and the values its message fills in. */
interface Note {
  key: string
  about?: readonly Product[]
  values?: Record<string, string>
}

/**
 * One row per capability, one value per product in the order of {@link ALL_PRODUCTS}. "No" means
 * the product's own pages do not list it; every "Partial" is
 * explained in the row's note. Seed's values match the README and the code on the check date.
 */
export function rows({ t, language }: Site): readonly CompareRow[] {
  const row = (key: string, values: ComparisonRow[`values`], ...notes: Note[]): CompareRow => ({
    capability: t.t(key),
    values,
    notes: notes.map(({ key, about, values }) => ({ text: t.t(key, values), about })),
  })
  const makerkitLite: Note = { key: `CompareRow.makerkitLite`, about: [`Makerkit`] }
  return [
    row(
      `CompareRow.free`,
      [`yes`, `no`, `no`, `partial`, `yes`, `yes`, `yes`, `yes`, `yes`],
      makerkitLite,
    ),
    row(
      `CompareRow.openSource`,
      [`yes`, `no`, `no`, `partial`, `yes`, `yes`, `yes`, `yes`, `yes`],
      makerkitLite,
    ),
    row(`CompareRow.password`, [`yes`, `no`, `yes`, `yes`, `yes`, `yes`, `no`, `yes`, `yes`]),
    row(`CompareRow.magicLinks`, [`yes`, `yes`, `yes`, `yes`, `no`, `no`, `no`, `no`, `yes`]),
    row(`CompareRow.social`, [`yes`, `yes`, `yes`, `yes`, `no`, `yes`, `yes`, `yes`, `yes`], {
      key: `CompareRow.socialNote`,
      about: [SITE_NAME],
    }),
    row(`CompareRow.totp`, [`yes`, `no`, `yes`, `yes`, `no`, `no`, `no`, `yes`, `yes`]),
    row(`CompareRow.passkeys`, [`yes`, `no`, `yes`, `yes`, `no`, `no`, `no`, `no`, `yes`]),
    row(`CompareRow.groups`, [`yes`, `no`, `yes`, `yes`, `partial`, `no`, `no`, `yes`, `yes`], {
      key: `CompareRow.groupsNote`,
      about: [`Next.js SaaS Starter`],
    }),
    row(`CompareRow.perMember`, [`yes`, `no`, `yes`, `yes`, `no`, `no`, `no`, `yes`, `no`]),
    row(`CompareRow.oneTime`, [`yes`, `yes`, `yes`, `yes`, `no`, `yes`, `no`, `no`, `no`]),
    row(
      `CompareRow.merchantOfRecord`,
      [`yes`, `yes`, `yes`, `yes`, `no`, `yes`, `no`, `no`, `no`],
      {
        key: `CompareRow.merchantOfRecordNote`,
        about: [SITE_NAME],
      },
    ),
    row(`CompareRow.admin`, [`yes`, `no`, `yes`, `yes`, `partial`, `yes`, `no`, `no`, `no`], {
      key: `CompareRow.adminNote`,
      about: [`Next.js SaaS Starter`],
    }),
    row(`CompareRow.i18n`, [`yes`, `no`, `yes`, `yes`, `no`, `no`, `no`, `yes`, `yes`], {
      key: `CompareRow.i18nNote`,
      about: [SITE_NAME],
      values: { languages: languageList(language) },
    }),
    row(`CompareRow.jobs`, [`yes`, `no`, `yes`, `no`, `no`, `yes`, `no`, `yes`, `no`]),
    row(`CompareRow.uploads`, [`yes`, `no`, `yes`, `partial`, `no`, `yes`, `no`, `yes`, `no`], {
      key: `CompareRow.uploadsNoteSeed`,
      about: [SITE_NAME],
    }, { key: `CompareRow.uploadsNoteMakerkit`, about: [`Makerkit`] }),
    row(`CompareRow.blog`, [`yes`, `yes`, `yes`, `yes`, `no`, `yes`, `no`, `no`, `no`]),
    row(`CompareRow.audit`, [`yes`, `no`, `no`, `no`, `yes`, `no`, `no`, `yes`, `no`]),
    row(`CompareRow.realtime`, [`yes`, `no`, `no`, `no`, `no`, `no`, `no`, `yes`, `no`]),
    row(`CompareRow.instant`, [`yes`, `no`, `no`, `no`, `no`, `no`, `no`, `no`, `no`], {
      key: `CompareRow.instantNote`,
    }),
    row(`CompareRow.offline`, [`yes`, `no`, `no`, `no`, `no`, `no`, `no`, `no`, `no`], {
      key: `CompareRow.offlineNote`,
    }),
    row(
      `CompareRow.ops`,
      [`yes`, `no`, `partial`, `partial`, `no`, `no`, `no`, `no`, `partial`],
      { key: `CompareRow.opsNoteSupastarter`, about: [`Supastarter`] },
      { key: `CompareRow.opsNoteMakerkit`, about: [`Makerkit`] },
      { key: `CompareRow.opsNoteIxartz`, about: [`ixartz SaaS Boilerplate`] },
    ),
  ]
}

/** One product's "alternatives" blog post: the slug of its version in each language. */
export interface AlternativesPost {
  /** The English original's slug without `-alternatives`, such as `shipfast`. */
  id: string
  name: string
  slugs: Readonly<Record<Language, string>>
}

/** The "<product> alternatives" posts `/compare` links to, one version per language. */
export const ALTERNATIVES_POSTS: readonly AlternativesPost[] = [
  {
    id: `shipfast`,
    name: `ShipFast`,
    slugs: {
      en: `shipfast-alternatives`,
      de: `shipfast-alternative`,
      es: `alternativas-a-shipfast`,
      fr: `alternatives-a-shipfast`,
      "pt-BR": `alternativas-ao-shipfast`,
      ru: `alternativy-shipfast`,
      ja: `shipfast-daitai`,
      "zh-CN": `shipfast-tidai`,
      ar: `badail-shipfast`,
    },
  },
  {
    id: `supastarter`,
    name: `Supastarter`,
    slugs: {
      en: `supastarter-alternatives`,
      de: `supastarter-alternative`,
      es: `alternativas-a-supastarter`,
      fr: `alternatives-a-supastarter`,
      "pt-BR": `alternativas-ao-supastarter`,
      ru: `alternativy-supastarter`,
      ja: `supastarter-daitai`,
      "zh-CN": `supastarter-tidai`,
      ar: `badail-supastarter`,
    },
  },
  {
    id: `makerkit`,
    name: `Makerkit`,
    slugs: {
      en: `makerkit-alternatives`,
      de: `makerkit-alternative`,
      es: `alternativas-a-makerkit`,
      fr: `alternatives-a-makerkit`,
      "pt-BR": `alternativas-ao-makerkit`,
      ru: `alternativy-makerkit`,
      ja: `makerkit-daitai`,
      "zh-CN": `makerkit-tidai`,
      ar: `badail-makerkit`,
    },
  },
  {
    id: `nextjs-saas-starter`,
    name: `Next.js SaaS Starter`,
    slugs: {
      en: `nextjs-saas-starter-alternatives`,
      de: `nextjs-saas-starter-alternativen`,
      es: `alternativas-a-nextjs-saas-starter`,
      fr: `alternatives-a-nextjs-saas-starter`,
      "pt-BR": `alternativas-ao-nextjs-saas-starter`,
      ru: `alternativy-nextjs-saas-starter`,
      ja: `nextjs-saas-starter-daitai`,
      "zh-CN": `nextjs-saas-starter-tidai`,
      ar: `badail-nextjs-saas-starter`,
    },
  },
  {
    id: `open-saas`,
    name: `Open SaaS`,
    slugs: {
      en: `open-saas-alternatives`,
      de: `open-saas-alternativen`,
      es: `alternativas-a-open-saas`,
      fr: `alternatives-a-open-saas`,
      "pt-BR": `alternativas-ao-open-saas`,
      ru: `alternativy-open-saas`,
      ja: `open-saas-daitai`,
      "zh-CN": `open-saas-tidai`,
      ar: `badail-open-saas`,
    },
  },
  {
    id: `saas-pegasus`,
    name: `SaaS Pegasus`,
    slugs: {
      en: `saas-pegasus-alternatives`,
      de: `saas-pegasus-alternativen`,
      es: `alternativas-a-saas-pegasus`,
      fr: `alternative-a-saas-pegasus`,
      "pt-BR": `alternativas-ao-saas-pegasus`,
      ru: `alternativy-saas-pegasus`,
      ja: `saas-pegasus-daitai`,
      "zh-CN": `saas-pegasus-tidai`,
      ar: `badael-saas-pegasus`,
    },
  },
]

/** One comparison guide post: the slug of its version in each language. */
export interface GuidePost {
  /** The English original's slug, such as `hono-saas-starter`. */
  id: string
  /** The catalog key of the link's text. */
  label: string
  slugs: Readonly<Record<Language, string>>
}

/** The comparison guides `/compare` links under "More comparisons", one version per language. */
export const GUIDE_POSTS: readonly GuidePost[] = [
  {
    id: `hono-saas-starter`,
    label: `Compare.guideHono`,
    slugs: {
      en: `hono-saas-starter`,
      ru: `shablon-saas-na-hono`,
      es: `plantilla-saas-con-hono`,
      "pt-BR": `template-saas-com-hono`,
      fr: `boilerplate-saas-hono`,
      de: `hono-saas-boilerplate`,
      ja: `hono-saas-starter-erabikata`,
      "zh-CN": `hono-saas-moban`,
      ar: `qalib-saas-hono`,
    },
  },
  {
    id: `shipfast-vs-supastarter-vs-makerkit`,
    label: `Compare.guideShipfastSupastarterMakerkit`,
    slugs: {
      en: `shipfast-vs-supastarter-vs-makerkit`,
      ru: `shipfast-supastarter-makerkit-sravnenie`,
      es: `comparativa-shipfast-supastarter-makerkit`,
      "pt-BR": `comparativo-shipfast-supastarter-makerkit`,
      fr: `comparatif-shipfast-supastarter-makerkit`,
      de: `shipfast-supastarter-makerkit-vergleich`,
      ja: `shipfast-supastarter-makerkit-hikaku`,
      "zh-CN": `shipfast-supastarter-makerkit-duibi`,
      ar: `muqarana-shipfast-supastarter-makerkit`,
    },
  },
  {
    id: `best-open-source-saas-boilerplates`,
    label: `Compare.guideOpenSource`,
    slugs: {
      en: `best-open-source-saas-boilerplates`,
      ru: `luchshie-open-source-shablony-saas`,
      es: `mejores-boilerplates-saas-open-source`,
      "pt-BR": `melhores-boilerplates-saas-open-source`,
      fr: `meilleurs-boilerplates-saas-open-source`,
      de: `beste-open-source-saas-boilerplates`,
      ja: `saas-boilerplate-osusume`,
      "zh-CN": `kaiyuan-saas-moban-tuijian`,
      ar: `afdal-qawalib-saas-maftuha-almasdar`,
    },
  },
]

/** The facts that are not a yes or a no, and when each alternative is the better pick. */
export function alternatives(t: Translator<string>): readonly Alternative[] {
  const cards: readonly Alternative[] = [
    {
      id: `shipfast`,
      name: `ShipFast`,
      price: t.t(`CompareAlt.shipfastPrice`),
      licence: t.t(`CompareAlt.shipfastLicence`),
      stack: t.t(`CompareAlt.shipfastStack`),
      hosting: t.t(`CompareAlt.shipfastHosting`),
      pickWhen: t.t(`CompareAlt.shipfastPick`),
      sources: [
        { label: t.t(`CompareAlt.salesPage`), href: `https://shipfa.st/` },
        { label: t.t(`CompareAlt.licencePage`), href: `https://shipfa.st/license` },
        { label: t.t(`CompareAlt.docs`), href: `https://shipfa.st/docs` },
      ],
    },
    {
      id: `supastarter`,
      name: `Supastarter`,
      price: t.t(`CompareAlt.supastarterPrice`),
      licence: t.t(`CompareAlt.supastarterLicence`),
      stack: t.t(`CompareAlt.supastarterStack`),
      hosting: t.t(`CompareAlt.supastarterHosting`),
      pickWhen: t.t(`CompareAlt.supastarterPick`),
      sources: [
        { label: t.t(`CompareAlt.salesPage`), href: `https://supastarter.dev/` },
        { label: t.t(`CompareAlt.licencePage`), href: `https://supastarter.dev/legal/license` },
      ],
    },
    {
      id: `makerkit`,
      name: `Makerkit`,
      price: t.t(`CompareAlt.makerkitPrice`),
      licence: t.t(`CompareAlt.makerkitLicence`),
      stack: t.t(`CompareAlt.makerkitStack`),
      hosting: t.t(`CompareAlt.makerkitHosting`),
      pickWhen: t.t(`CompareAlt.makerkitPick`),
      sources: [
        { label: t.t(`CompareAlt.pricing`), href: `https://makerkit.dev/pricing` },
        {
          label: t.t(`CompareAlt.docs`),
          href: `https://makerkit.dev/docs/next-supabase-turbo/introduction`,
        },
      ],
    },
    {
      id: `nextjs-saas-starter`,
      name: `Next.js SaaS Starter`,
      price: t.t(`CompareAlt.free`),
      licence: `MIT`,
      stack: t.t(`CompareAlt.nextStack`),
      hosting: t.t(`CompareAlt.nextHosting`),
      pickWhen: t.t(`CompareAlt.nextPick`),
      sources: [{ label: `README`, href: `https://github.com/nextjs/saas-starter` }],
    },
    {
      id: `open-saas`,
      name: `Open SaaS`,
      price: t.t(`CompareAlt.free`),
      licence: `MIT`,
      stack: t.t(`CompareAlt.openSaasStack`),
      hosting: t.t(`CompareAlt.openSaasHosting`),
      pickWhen: t.t(`CompareAlt.openSaasPick`),
      sources: [
        { label: `README`, href: `https://github.com/wasp-lang/open-saas` },
        {
          label: t.t(`CompareAlt.deployGuide`),
          href: `https://docs.opensaas.sh/guides/deploying/`,
        },
      ],
    },
    {
      id: `create-t3-app`,
      name: `create-t3-app`,
      price: t.t(`CompareAlt.free`),
      licence: `MIT`,
      stack: t.t(`CompareAlt.t3Stack`),
      hosting: t.t(`CompareAlt.t3Hosting`),
      pickWhen: t.t(`CompareAlt.t3Pick`),
      sources: [
        { label: `README`, href: `https://github.com/t3-oss/create-t3-app` },
        { label: t.t(`CompareAlt.docs`), href: `https://create.t3.gg/en/usage/next-auth` },
        {
          label: t.t(`CompareAlt.deployGuide`),
          href: `https://create.t3.gg/en/deployment/vercel`,
        },
      ],
    },
    {
      id: `bullet-train`,
      name: `Bullet Train`,
      price: t.t(`CompareAlt.free`),
      licence: `MIT`,
      stack: t.t(`CompareAlt.bulletTrainStack`),
      hosting: t.t(`CompareAlt.bulletTrainHosting`),
      pickWhen: t.t(`CompareAlt.bulletTrainPick`),
      sources: [
        { label: t.t(`CompareAlt.salesPage`), href: `https://bullettrain.co/` },
        { label: `README`, href: `https://github.com/bullet-train-co/bullet_train` },
        { label: t.t(`CompareAlt.docs`), href: `https://bullettrain.co/docs/authentication` },
      ],
    },
    {
      id: `ixartz-saas-boilerplate`,
      name: `ixartz SaaS Boilerplate`,
      price: t.t(`CompareAlt.ixartzPrice`),
      licence: `MIT`,
      stack: t.t(`CompareAlt.ixartzStack`),
      hosting: t.t(`CompareAlt.ixartzHosting`),
      pickWhen: t.t(`CompareAlt.ixartzPick`),
      sources: [{ label: `README`, href: `https://github.com/ixartz/SaaS-Boilerplate` }],
    },
    {
      id: `build-it-yourself`,
      name: t.t(`CompareAlt.diy`),
      price: t.t(`CompareAlt.diyPrice`),
      licence: t.t(`CompareAlt.diyLicence`),
      stack: t.t(`CompareAlt.diyChoice`),
      hosting: t.t(`CompareAlt.diyChoice`),
      pickWhen: t.t(`CompareAlt.diyPick`),
      sources: [],
    },
  ]
  // A card read on another day than the table says so.
  return cards.map((card) => ({ ...card, checkedOn: comparePage(card.id)?.checkedOn }))
}

/** One page of Seed against one alternative: `/compare/<slug>`. */
export interface ComparePage {
  /** The page's address and the id of the alternative's card in {@link alternatives}. Never renamed. */
  slug: string
  /** The alternative's column in {@link ALL_PRODUCTS}. */
  product: Exclude<Product, typeof SITE_NAME>
  /** The day its pages were read: the page's "Checked" line, `dateModified` and sitemap `lastmod`. */
  checkedOn: string
}

/**
 * The alternatives with a page of their own: each one with values in the table, a column on
 * `/compare` for those of {@link PRODUCTS}. "Build it yourself" has none, as it has no values to
 * set beside Seed's.
 */
export const COMPARE_PAGES: readonly ComparePage[] = [
  { slug: `shipfast`, product: `ShipFast`, checkedOn: CHECKED_ON },
  { slug: `supastarter`, product: `Supastarter`, checkedOn: CHECKED_ON },
  { slug: `makerkit`, product: `Makerkit`, checkedOn: CHECKED_ON },
  { slug: `nextjs-saas-starter`, product: `Next.js SaaS Starter`, checkedOn: CHECKED_ON },
  { slug: `open-saas`, product: `Open SaaS`, checkedOn: CHECKED_ON },
  { slug: `create-t3-app`, product: `create-t3-app`, checkedOn: MORE_STARTERS_CHECKED_ON },
  { slug: `bullet-train`, product: `Bullet Train`, checkedOn: MORE_STARTERS_CHECKED_ON },
  {
    slug: `ixartz-saas-boilerplate`,
    product: `ixartz SaaS Boilerplate`,
    checkedOn: MORE_STARTERS_CHECKED_ON,
  },
]

/** The page at `/compare/<slug>`, or `undefined` for an address that has none. */
export function comparePage(slug: string): ComparePage | undefined {
  return COMPARE_PAGES.find((page) => page.slug === slug)
}

/** The address of the page `slug` in `language`: `/compare/<slug>`, `/de/compare/<slug>`. */
export function comparePath(slug: string, language: Language = DEFAULT_LANGUAGE): string {
  return localePath(language, `/compare/${slug}`)
}

/** The page's title and description, as search results and social previews show them. */
export function comparePageHead(
  t: Translator<string>,
  page: ComparePage,
): { title: string; description: string } {
  return {
    title: t.t(`ComparePage.title`, { product: page.product }),
    description: t.t(`ComparePage.description`, { product: page.product }),
  }
}

/**
 * A row's notes that explain a product in `shown` or the capability itself (no `about`), joined by
 * `CompareRow.noteJoin`; a note that explains only other products is left out, as the table shows
 * no column it could explain.
 */
function noteOf(
  { notes }: CompareRow,
  shown: readonly Product[],
  t: Translator<string>,
): string | undefined {
  return notes
    .filter(({ about }) => !about || about.some((product) => shown.includes(product)))
    .map(({ text }) => text)
    .reduce<string | undefined>(
      (first, next) => first === undefined ? next : t.t(`CompareRow.noteJoin`, { first, next }),
      undefined,
    )
}

/** The table of `/compare`: {@link rows} cut to the columns of {@link PRODUCTS}. */
export function tableRows(site: Site): readonly ComparisonRow[] {
  return rows(site).map((row) => ({
    capability: row.capability,
    values: row.values.slice(0, PRODUCTS.length),
    note: noteOf(row, PRODUCTS, site.t),
  }))
}

/**
 * The table of {@link rows} cut to two columns, Seed's and the page's product, each value taken
 * from the full table, with the notes that explain Seed or the page's product.
 */
export function pageRows(site: Site, page: ComparePage): readonly ComparisonRow[] {
  const column = ALL_PRODUCTS.indexOf(page.product)
  return rows(site).map((row) => ({
    capability: row.capability,
    values: [row.values[0], row.values[column]],
    note: noteOf(row, [SITE_NAME, page.product], site.t),
  }))
}

/** A link inside a sentence, in the page's link style. */
export function link(href: string): (text: string) => JSX.Element {
  return (text) => <a href={href} class="text-primary underline">{text}</a>
}

/**
 * The hero of a comparison page: its title and lead, the author and the check date, the note on
 * where to report a wrong row, and the demo and GitHub buttons.
 */
export function CompareHero(
  { title, lead, spa, checkedOn = CHECKED_ON }: {
    title: string
    lead: string
    spa: SpaLinks
    checkedOn?: string
  },
): JSX.Element {
  const { t, rich } = useSite()
  return (
    <PageHero
      class="site-glow"
      eyebrow={t.t(`Compare.crumb`)}
      title={title}
      lead={lead}
      author={SITE_AUTHOR}
      updated={checkedOn}
      labels={{ updated: t.t(`Compare.checked`) }}
      note={rich(`Compare.heroNote`, { issue: link(`${REPOSITORY_URL}/issues`) })}
    >
      <div class="mt-2 flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
        <Button
          {...spa.primary}
          size="lg"
          data-e2e={spa.try ? "compare-try-demo" : undefined}
          data-umami-event-from="hero"
        >
          {t.t(spa.label)}
        </Button>
        <Button
          href={REPOSITORY_URL}
          variant="outline"
          size="lg"
          data-umami-event="github"
          data-umami-event-from="hero"
        >
          <IconGitHub class="size-5" aria-hidden="true" /> {t.t(`Compare.github`)}
        </Button>
      </div>
    </PageHero>
  )
}

/** The comparison table with the method, the fit and the legend every comparison page shows. */
export function CompareTable(
  { caption, products, rows, method, fit, day = CHECKED_ON, class: className }: {
    caption: ComponentChildren
    products: readonly string[]
    rows: readonly ComparisonRow[]
    /** How the rows were read, and the heading it points to for the pages read. */
    method: string
    /** When a product other than Seed fits better. */
    fit: string
    /** The day the rows were read. */
    day?: string
    class?: string
  },
): JSX.Element {
  const { t, language } = useSite()
  const checkedOn = useCheckedOn(day)
  return (
    <ComparisonTable
      caption={caption}
      products={products}
      rows={rows}
      checkedOn={new Date(`${day}T00:00:00Z`)}
      locale={language === DEFAULT_LANGUAGE ? `en-GB` : language}
      labels={{
        // The table formats its own date in long form; the page's one form replaces it.
        checkedOn: () => t.t(`Compare.checkedOn`, { date: checkedOn }),
        yesMeaning: t.t(`Compare.yesMeaning`),
        partialMeaning: t.t(`Compare.partialMeaning`),
        noMeaning: t.t(`Compare.noMeaning`),
      }}
      method={method}
      fit={fit}
      class={className}
    />
  )
}
