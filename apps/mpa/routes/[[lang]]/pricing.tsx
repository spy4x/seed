// Seed's own site: see docs/start-a-product.md
import { IconGitHub } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { page } from "@spy4x/preact-server"
import { Band } from "../../components/band.tsx"
import { CtaBand } from "../../components/cta-band.tsx"
import { foundingFaq } from "../../components/founding-words.ts"
import { PricingWays } from "../../components/pricing-ways.tsx"
import { SectionIntro } from "../../components/section-intro.tsx"
import { readFoundingOffers, type SaleOffer } from "../../founding.ts"
import { HIRE_PRICES, hirePrice } from "../../hire.ts"
import {
  PERSON_JSON_LD,
  REPOSITORY_URL,
  SITE_AUTHOR,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  softwareJsonLd,
  spaLinks,
  webPageJsonLd,
} from "../../site.tsx"
import { useSite } from "../../use-site.tsx"
import { define, type State } from "../../utils.ts"
import type { Language } from "@domain/identity"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"

/**
 * The day this page's prices or wording last changed: the hero's "Updated" line and the sitemap's
 * `lastmod`. Change it with them.
 */
export const PRICING_UPDATED = `2027-01-01`

/** The page's title and description in the language of `t`. */
export function pricingHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Pricing.title`), description: t.t(`Pricing.description`) }
}

/** The page's head in English, for the page list. */
export const PRICING_HEAD = pricingHead(siteEnglishText())

/** The questions by their catalog keys, each written out so the catalog test finds it. */
const FAQ = [
  { id: `faq-paid`, question: `PricingFaq.paidQuestion`, answer: `PricingFaq.paidAnswer` },
  { id: `faq-server`, question: `PricingFaq.serverQuestion`, answer: `PricingFaq.serverAnswer` },
  { id: `faq-owe`, question: `PricingFaq.oweQuestion`, answer: `PricingFaq.oweAnswer` },
  { id: `faq-mvp-price`, question: `PricingFaq.mvpQuestion`, answer: `PricingFaq.mvpAnswer` },
] as const

/** Asked only while referrals are on (`MpaConfig.referrals`). */
const REFERRAL_FAQ = {
  id: `faq-referral`,
  question: `PricingFaq.referralQuestion`,
  answer: `PricingFaq.referralCreditAnswer`,
} as const

/** The questions in the language of `t`, each answer as plain text for the structured data. */
function faqItems(t: Translator<string>, referrals: boolean) {
  return [...FAQ, ...(referrals ? [REFERRAL_FAQ] : [])].map(({ id, question, answer }) => ({
    id,
    question: t.t(question, { price: hirePrice(HIRE_PRICES.mvpFrom, t.language) }),
    answerText: t.t(answer),
  }))
}

/** The page's structured data: the page, Seed as free software, its author, the questions and the trail. */
function pricingJsonLd(
  t: Translator<string>,
  { webAppOrigin: origin, referrals }: State,
  language: Language,
): unknown[] {
  return [
    webPageJsonLd(origin, language, `/pricing`, pricingHead(t), PRICING_UPDATED),
    softwareJsonLd(origin),
    PERSON_JSON_LD,
    faqPageJsonLd(faqItems(t, referrals)),
    siteBreadcrumbsJsonLd(origin, `/pricing`, t.t(`Pricing.crumb`), language),
  ]
}

interface Data {
  offers: SaleOffer[]
}

/**
 * `GET` shows what Seed costs. `POST` is where a demo plan's "Try in the demo" form goes without
 * JavaScript, in every language, from the plans on `/features#demo-plans`: plans are chosen inside
 * the app, so it sends the visitor to `/try`, which opens the demo as a guest account, or to
 * sign-up or sign-in when there is no demo or guest account.
 */
export const handler = define.handlers<Data>({
  async GET(ctx) {
    return page<Data>({ offers: await readFoundingOffers(ctx.state.api) })
  },
  POST(ctx) {
    return ctx.redirect(spaLinks(ctx.state).primary.href, 303)
  },
})

/**
 * The pricing page: Seed is free, running it costs one server, and having it built starts at
 * Anton's price. The demo's plans are on `/features`, so no visitor reads them as Seed's prices; a
 * product draws `<PricingDemoPlans />` here to sell its own (docs/start-a-product.md).
 */
export default define.page<Data | undefined>(function Pricing({ state, data }) {
  const { t, language, href } = useSite()
  // Outside the structured data, which keeps the regular prices.
  const founding = data?.offers[0] && foundingFaq(t, data.offers[0])
  const spa = spaLinks(state)
  const head: SitePageHead = {
    ...pricingHead(t),
    og: `pricing`,
    jsonLd: pricingJsonLd(t, state, language),
  }
  return (
    <SiteFrame state={state} path="/pricing" head={head}>
      <PageHero
        class="site-glow"
        eyebrow={t.t(`PricingHero.eyebrow`)}
        title={t.t(`PricingHero.title`)}
        lead={t.t(`PricingHero.lead`)}
        author={SITE_AUTHOR}
        updated={PRICING_UPDATED}
      >
        <div class="flex w-full flex-col gap-4 pt-2 sm:w-auto sm:flex-row">
          <Button
            {...spa.primary}
            size="lg"
            data-e2e={spa.try ? "pricing-try-demo" : undefined}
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
            <IconGitHub class="size-5" aria-hidden="true" /> {t.t(`HomeHero.github`)}
          </Button>
        </div>
      </PageHero>
      <PricingWays />
      <Band tone="alt" id="faq" labelledBy="faq-title" width="3xl">
        <div class="flex flex-col gap-8">
          <SectionIntro
            id="faq-title"
            eyebrow={t.t(`HomeFaq.eyebrow`)}
            title={t.t(`PricingFaq.title`)}
          />
          <FaqList
            items={[...faqItems(t, state.referrals), ...(founding ? [founding] : [])].map((
              item,
            ) => ({
              id: item.id,
              question: item.question,
              answer: item.id === `faq-mvp-price`
                ? (
                  <p>
                    {item.answerText}{" "}
                    <a
                      href={href(`/for-founders`)}
                      class="text-primary underline"
                      data-umami-event="founders-page"
                      data-umami-event-from="pricing"
                    >
                      {t.t(`PricingFaq.mvpLink`)}
                    </a>.
                  </p>
                )
                : <p>{item.answerText}</p>,
            }))}
          />
        </div>
      </Band>
      <CtaBand {...spa.cta} lead={spa.try ? t.t(`CtaBand.seedLead`) : undefined} />
    </SiteFrame>
  )
})
