// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight, IconCheck, IconExternalLink } from "@spy4x/preact-icons"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Button } from "@spy4x/preact-ui/button"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { Steps } from "@spy4x/preact-ui/steps"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import type { Language } from "@domain/identity"
import { Band } from "../../components/band.tsx"
import { PURSEKIN } from "../../built-with.ts"
import { BuiltOnSeed } from "../../components/built-on-seed.tsx"
import { SectionIntro } from "../../components/section-intro.tsx"
import { Shot } from "../../components/shot.tsx"
import { BOOK_CALL_URL, HIRE_CURRENCY, HIRE_PAGE_URL, HIRE_PRICES, hirePrice } from "../../hire.ts"
import { languageList } from "../../languages.ts"
import {
  AUTHOR_URL,
  PERSON_JSON_LD,
  SITE_AUTHOR,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  type SpaLinks,
  spaLinks,
  TRY_REL,
} from "../../site.tsx"
import { plainText, type Site, useSite } from "../../use-site.tsx"
import { define } from "../../utils.ts"

/** The day this page's offer or wording last changed: the sitemap's `lastmod`. */
export const FOR_FOUNDERS_UPDATED = `2026-12-02`

/** The owner's photo in `static/anton/`, copied from antonshubin.com, with each file's size. */
const PHOTO = {
  small: { src: `/anton/photo-64.webp`, width: 64, height: 64 },
  /** The 160 px portrait at device scale 2: a phone loaded the 640 px file before. */
  portrait: { src: `/anton/photo-320.webp`, width: 320, height: 480 },
  medium: { src: `/anton/photo-mobile.webp`, width: 640, height: 960 },
  large: { src: `/anton/photo-big.webp`, width: 1200, height: 1800 },
} as const

/** The page's title and description in the language of `t`, with the price and weeks filled in. */
export function forFoundersHead(t: Translator<string>): { title: string; description: string } {
  return {
    title: t.t(`ForFounders.title`),
    description: t.t(`ForFounders.description`, offerValues(t)),
  }
}

/** The page's head in English, for the page list. */
export const FOR_FOUNDERS_HEAD = forFoundersHead(siteEnglishText())

/** The starting price and the weeks to a first version, as the page's language writes them. */
function offerValues(t: Translator<string>): { price: string; weeks: string } {
  return {
    price: hirePrice(HIRE_PRICES.mvpFrom, t.language),
    weeks: t.t(`Hire.weeks`, { count: HIRE_PRICES.mvpWeeks }),
  }
}

/** What a founder's customers get, each a bold lead and the rest of the sentence. */
const GETS = [
  `ForFounders.getSignUp`,
  `ForFounders.getPay`,
  `ForFounders.getTeams`,
  `ForFounders.getPhone`,
  `ForFounders.getLanguages`,
  `ForFounders.getAdmin`,
] as const

/** The four promises of the offer, in the offer's own words. */
const PROMISES = [
  `ForFounders.promiseRefund`,
  `ForFounders.promiseMilestone`,
  `ForFounders.promiseOwned`,
  `ForFounders.promiseFixes`,
] as const

/** The three steps from the first call to working software. */
const STEPS = [
  { title: `ForFounders.step1Title`, text: `ForFounders.step1Text` },
  { title: `ForFounders.step2Title`, text: `ForFounders.step2Text` },
  { title: `ForFounders.step3Title`, text: `ForFounders.step3Text` },
] as const

/** The questions by their catalog keys, each written out so the catalog test finds it. */
const FAQ = [
  { id: `faq-tech`, question: `ForFounders.techQuestion`, answer: `ForFounders.techAnswer` },
  { id: `faq-real`, question: `ForFounders.realQuestion`, answer: `ForFounders.realAnswer` },
  {
    id: `faq-handover`,
    question: `ForFounders.handoverQuestion`,
    answer: `ForFounders.handoverAnswer`,
  },
  {
    id: `faq-running`,
    question: `ForFounders.runningQuestion`,
    answer: `ForFounders.runningAnswer`,
  },
] as const

/**
 * The page's structured data: the service, offered by the owner from his starting price, the owner
 * himself, the questions and the page's place.
 */
function forFoundersJsonLd(
  t: Translator<string>,
  origin: string,
  language: Language,
  faq: readonly (typeof FAQ)[number][],
): unknown[] {
  return [
    {
      "@type": `Service`,
      name: t.t(`ForFounders.title`),
      description: t.t(`ForFounders.description`, offerValues(t)),
      url: `${origin}/for-founders`,
      provider: { "@id": PERSON_JSON_LD[`@id`] },
      areaServed: `Worldwide`,
      offers: {
        "@type": `Offer`,
        priceSpecification: {
          "@type": `PriceSpecification`,
          minPrice: HIRE_PRICES.mvpFrom / 100,
          priceCurrency: HIRE_CURRENCY,
        },
      },
    },
    PERSON_JSON_LD,
    faqPageJsonLd(
      faq.map(({ id, question, answer }) => ({
        id,
        question: t.t(question),
        answerText: plainText(t, answer),
      })),
    ),
    siteBreadcrumbsJsonLd(origin, `/for-founders`, t.t(`ForFounders.crumb`), language),
  ]
}

/**
 * The booking button, the page's one filled button: at the top and at the end. Its label and icon
 * are one item, the icon held to the last word by a no-break space: as two items, a label that
 * wraps (German at 390 px) took the full width and pushed the icon to the far edge.
 */
function BookCall({ from }: { from: `top` | `end` }): JSX.Element {
  const { t } = useSite()
  return (
    <Button
      href={BOOK_CALL_URL}
      size="lg"
      data-e2e={`founders-book-${from}`}
      data-umami-event="book-call"
      data-umami-event-from={from}
    >
      <span class="text-center">
        {t.t(`ForFounders.book`)}
        {` `}
        <IconExternalLink class="inline size-5 align-text-bottom" aria-hidden="true" />
      </span>
      <span class="sr-only">{t.t(`SiteNav.hireHint`)}</span>
    </Button>
  )
}

/** A list of ticks, each a sentence whose bold start names it. */
function Ticks({ items }: { items: readonly JSX.Element[] }): JSX.Element {
  return (
    <ul class="grid gap-4">
      {items.map((item, index) => (
        <li key={index} class="flex items-start gap-3">
          <IconCheck class="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span class="text-pretty">{item}</span>
        </li>
      ))}
    </ul>
  )
}

/** The bold start of a tick: the `<b>` span of its message. */
const bold = { b: (text: string) => <strong class="font-semibold">{text}</strong> }

function Hero({ spa }: { spa: SpaLinks }): JSX.Element {
  const { t } = useSite()
  return (
    <PageHero
      class="site-glow"
      eyebrow={t.t(`ForFounders.eyebrow`)}
      title={t.t(`ForFounders.heading`)}
      lead={t.t(`ForFounders.lead`)}
    >
      <p class="text-lg font-semibold text-pretty" data-e2e="founders-price">
        {t.t(`ForFounders.price`, offerValues(t))}
      </p>
      <div class="flex w-full flex-col gap-4 sm:w-auto sm:flex-row sm:items-center">
        <BookCall from="top" />
        {(spa.try || spa.signUp) && (
          <a
            {...spa.primary}
            class="inline-flex min-h-11 items-center justify-center gap-1 font-medium text-primary hover:underline"
            data-umami-event-from="hero"
          >
            {t.t(spa.label)} <IconArrowRight class="size-4" aria-hidden="true" />
          </a>
        )}
      </div>
      <p class="flex items-center gap-3 pt-2 text-sm text-muted">
        <Avatar src={PHOTO.small.src} name={SITE_AUTHOR.name} alt="" size="lg" />
        <span>{t.t(`ForFounders.byline`)}</span>
      </p>
    </PageHero>
  )
}

function Gets(): JSX.Element {
  const { t, rich, language } = useSite()
  return (
    <Band id="what-you-get" labelledBy="gets-title">
      <div class="grid items-center gap-12 lg:grid-cols-2">
        <div class="flex flex-col gap-8">
          <SectionIntro id="gets-title" title={t.t(`ForFounders.getsTitle`)} />
          <Ticks
            items={GETS.map((key) => rich(key, bold, { languages: languageList(language) }))}
          />
        </div>
        <WindowFrame variant="plain">
          <Shot
            name="billing"
            alt={t.t(`FeatureBilling.alt`)}
            sizes="(min-width: 1280px) 560px, (min-width: 1024px) 45vw, 100vw"
          />
        </WindowFrame>
      </div>
    </Band>
  )
}

function Offer(): JSX.Element {
  const { t, rich, language } = useSite()
  return (
    <Band id="price" labelledBy="price-title" tone="alt">
      <div class="grid gap-12 lg:grid-cols-2">
        <div class="flex flex-col gap-4">
          <SectionIntro id="price-title" title={t.t(`ForFounders.priceTitle`, offerValues(t))} />
          <p class="text-lg text-muted text-pretty">{t.t(`ForFounders.priceText`)}</p>
          <p class="text-muted text-pretty">
            {t.t(`ForFounders.session`, {
              session: hirePrice(HIRE_PRICES.strategySession, language),
            })}
          </p>
          <p class="text-muted text-pretty">{t.t(`Hire.seedFree`)}</p>
          <a
            href={HIRE_PAGE_URL}
            class="inline-flex min-h-11 items-center gap-1 self-start font-medium text-primary hover:underline"
            data-e2e="founders-offer"
            data-umami-event="hire-me"
            data-umami-event-from="offer"
          >
            {t.t(`ForFounders.offer`)} <IconExternalLink class="size-4" aria-hidden="true" />
          </a>
        </div>
        <section aria-labelledby="promises-title" class="flex flex-col gap-6">
          <h2 id="promises-title" class="text-2xl font-semibold tracking-tight lg:text-4xl">
            {t.t(`ForFounders.promisesTitle`)}
          </h2>
          <Ticks items={PROMISES.map((key) => rich(key, bold))} />
        </section>
      </div>
    </Band>
  )
}

function HowWeStart(): JSX.Element {
  const { t } = useSite()
  return (
    <Band id="how" labelledBy="how-title" tone="alt">
      <div class="flex flex-col gap-8">
        <SectionIntro id="how-title" title={t.t(`ForFounders.howTitle`)} />
        <Steps
          orientation="horizontal"
          items={STEPS.map(({ title, text }) => ({ title: t.t(title), text: t.t(text) }))}
        />
      </div>
    </Band>
  )
}

function WhoBuilds(): JSX.Element {
  const { t } = useSite()
  return (
    <Band id="who" labelledBy="who-title" width="3xl">
      <div class="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
        <img
          src={PHOTO.portrait.src}
          srcset={[PHOTO.portrait, PHOTO.medium, PHOTO.large].map((p) => `${p.src} ${p.width}w`)
            .join(`, `)}
          sizes="160px"
          width={PHOTO.portrait.width}
          height={PHOTO.portrait.height}
          alt={SITE_AUTHOR.name}
          loading="lazy"
          decoding="async"
          class="h-60 w-40 shrink-0 rounded-card object-cover"
        />
        <div class="flex flex-col gap-4">
          <SectionIntro id="who-title" title={t.t(`ForFounders.whoTitle`)} />
          <p class="text-lg text-muted text-pretty">{t.t(`ForFounders.whoText`)}</p>
          <a
            href={`${AUTHOR_URL}/about`}
            class="inline-flex min-h-11 items-center gap-1 self-start font-medium text-primary hover:underline"
          >
            {t.t(`ForFounders.about`)} <IconExternalLink class="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </Band>
  )
}

function Questions(
  { faq, demoHref }: { faq: readonly (typeof FAQ)[number][]; demoHref?: string },
): JSX.Element {
  const site: Site = useSite()
  const { t, rich } = site
  const link = (href: string, rel?: string) => (text: string) => (
    <a href={href} rel={rel} class="text-primary underline">{text}</a>
  )
  return (
    <Band id="faq" labelledBy="faq-title" width="3xl" tone="alt">
      <div class="flex flex-col gap-8">
        <SectionIntro id="faq-title" title={t.t(`ForFounders.faqTitle`)} />
        <FaqList
          items={faq.map(({ id, question, answer }) => ({
            id,
            question: t.t(question),
            answer: (
              <p>
                {rich(answer, {
                  ...(demoHref ? { demo: link(demoHref, TRY_REL) } : {}),
                  pursekin: link(PURSEKIN.demo),
                })}
              </p>
            ),
          }))}
        />
      </div>
    </Band>
  )
}

function End(): JSX.Element {
  const { t } = useSite()
  return (
    <Band tone="glow" labelledBy="end-title" class="border-t border-subtle">
      <div class="flex flex-col items-center gap-8">
        <SectionIntro
          id="end-title"
          title={t.t(`ForFounders.endTitle`)}
          lead={t.t(`ForFounders.endText`)}
          center
        />
        <BookCall from="end" />
      </div>
    </Band>
  )
}

/**
 * The page for a founder who wants a product built on Seed: what their customers get, the price
 * from `hire.ts`, the four promises, the products already running on Seed and one button to book a
 * call on antonshubin.com. It holds no form and collects nothing.
 */
export default define.page(function ForFounders({ state }) {
  const { t, language } = useSite()
  const spa = spaLinks(state)
  const faq = spa.try ? FAQ : FAQ.filter(({ id }) => id !== `faq-real`)
  const head: SitePageHead = {
    ...forFoundersHead(t),
    og: `founders`,
    jsonLd: forFoundersJsonLd(t, state.webAppOrigin, language, faq),
  }
  return (
    <SiteFrame state={state} path="/for-founders" head={head}>
      <Hero spa={spa} />
      <Gets />
      <Offer />
      <BuiltOnSeed tone="plain" />
      <HowWeStart />
      <WhoBuilds />
      <Questions faq={faq} demoHref={spa.try} />
      <End />
    </SiteFrame>
  )
})
