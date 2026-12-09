// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight } from "@spy4x/preact-icons"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/site-text.ts"
import type { Language } from "@domain/identity"
import { BUILT_WITH, type BuiltWithProduct, NO_TRANSLATE } from "../../built-with.ts"
import { Band } from "../../components/band.tsx"
import { Shot } from "../../components/shot.tsx"
import {
  PERSON_JSON_LD,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  softwareId,
} from "../../site.tsx"
import { useSite } from "../../use-site.tsx"
import { define } from "../../utils.ts"

/** The day this page's list or wording last changed: the sitemap's `lastmod`. */
export const BUILT_WITH_UPDATED = `2026-12-07`

/** The page's title and description in the language of `t`. */
export function builtWithHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`BuiltWith.title`), description: t.t(`BuiltWith.description`) }
}

/** The page's head in English, for the page list. */
export const BUILT_WITH_HEAD = builtWithHead(siteEnglishText())

/** The link to a product's own site: the entry's main link. */
const MAIN_LINK = `inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline`

/** A demo or code link: quieter than the site's. */
const QUIET_LINK =
  `inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-primary`

/**
 * The page's structured data: each product as software based on Seed, by the author, in the
 * page's order, and the page's place.
 */
function builtWithJsonLd(t: Translator<string>, origin: string, language: Language): unknown[] {
  return [
    {
      "@type": `ItemList`,
      name: t.t(`BuiltWith.heading`),
      itemListElement: BUILT_WITH.map((product, index) => ({
        "@type": `ListItem`,
        position: index + 1,
        item: {
          // Open code makes it source code too, which is what `codeRepository` belongs to.
          "@type": product.code
            ? [`SoftwareApplication`, `SoftwareSourceCode`]
            : `SoftwareApplication`,
          name: product.name,
          url: product.site,
          description: t.t(product.text.what),
          author: { "@id": PERSON_JSON_LD[`@id`] },
          isBasedOn: { "@id": softwareId(origin) },
          ...(product.code
            ? { codeRepository: product.code.url, license: product.code.licence }
            : {}),
        },
      })),
    },
    PERSON_JSON_LD,
    siteBreadcrumbsJsonLd(origin, `/built-with`, t.t(`BuiltWith.crumb`), language),
  ]
}

/**
 * One product's band: its name, what it does, its status, its links, what Seed gave it and what it
 * added, then its screenshot beside the text from `lg`. A product nobody else can see gets no
 * frame, and its text keeps to a reading width.
 */
function Entry(
  { product, tone }: { product: BuiltWithProduct; tone: `plain` | `alt` },
): JSX.Element {
  const { t, rich } = useSite()
  const { id, name, site, domain, demo, code, shot, text } = product
  return (
    <Band labelledBy={id} tone={tone}>
      <div class={shot ? `grid gap-12 lg:grid-cols-2 lg:items-center` : `max-w-2xl`}>
        <div class="flex flex-col gap-4">
          <h2
            id={id}
            class="scroll-mt-16 text-2xl font-semibold tracking-tight lg:text-4xl"
            {...NO_TRANSLATE}
          >
            {name}
          </h2>
          <p class="text-lg text-pretty">{t.t(text.what)}</p>
          <p class="text-muted text-pretty">{t.t(text.status)}</p>
          <div class="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <a href={site} class={MAIN_LINK}>
              {rich(`BuiltWith.visit`, {
                name: (value: string) => <bdi {...NO_TRANSLATE}>{value}</bdi>,
              }, { site: domain })} <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
            {demo && <a href={demo} class={QUIET_LINK}>{t.t(`BuiltWith.demo`)}</a>}
            {code && <a href={code.url} class={QUIET_LINK}>{t.t(`BuiltWith.code`)}</a>}
          </div>
          <dl class="grid gap-6 pt-2 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <dt class="text-sm font-semibold text-muted">{t.t(`BuiltWith.gave`)}</dt>
              <dd class="text-pretty">{t.t(text.gave)}</dd>
            </div>
            <div class="flex flex-col gap-2">
              <dt class="text-sm font-semibold text-muted">{t.t(`BuiltWith.added`)}</dt>
              <dd class="text-pretty">{t.t(text.added)}</dd>
            </div>
          </dl>
        </div>
        {shot && (
          <WindowFrame variant="browser" title={domain}>
            <Shot
              name={shot.name}
              height={shot.height}
              alt={t.t(shot.alt)}
              sizes="(min-width: 1024px) 560px, 100vw"
            />
          </WindowFrame>
        )}
      </div>
    </Band>
  )
}

/** The closing line, with its one quiet link to starting a product. */
function End({ tone }: { tone: `plain` | `alt` }): JSX.Element {
  const { rich, href } = useSite()
  return (
    <Band tone={tone} width="3xl">
      <p class="text-lg text-pretty">
        {rich(`BuiltWith.end`, {
          link: (text: string) => (
            <a href={href(`/docs/products`)} class={MAIN_LINK}>
              {text} <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
          ),
        })}
      </p>
    </Band>
  )
}

/** Which tone the band at `index` takes, so the bands take turns. */
const toneAt = (index: number) => index % 2 === 0 ? `plain` : `alt`

/**
 * The products built on Seed, from `BUILT_WITH`: proof that a real product ships on it. Links
 * only, so it works without JavaScript.
 */
export default define.page(function BuiltWith({ state }) {
  const { t, language } = useSite()
  const head: SitePageHead = {
    ...builtWithHead(t),
    jsonLd: builtWithJsonLd(t, state.webAppOrigin, language),
  }
  return (
    <SiteFrame state={state} path="/built-with" head={head}>
      <PageHero class="site-glow" title={t.t(`BuiltWith.heading`)} lead={t.t(`BuiltWith.lead`)} />
      {BUILT_WITH.map((product, index) => (
        <Entry key={product.id} product={product} tone={toneAt(index)} />
      ))}
      <End tone={toneAt(BUILT_WITH.length)} />
    </SiteFrame>
  )
})
