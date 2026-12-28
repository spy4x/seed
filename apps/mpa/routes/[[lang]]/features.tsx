// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight, IconGitHub } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { OnThisPage } from "@spy4x/preact-ui/on-this-page"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import { Band } from "../../components/band.tsx"
import { CtaBand } from "../../components/cta-band.tsx"
import {
  FeatureSection,
  type FeatureSectionProps,
  FeatureTier,
} from "../../components/features-section.tsx"
import { FeatureDemoPlans } from "../../components/pricing-demo-plans.tsx"
import { readFoundingOffers, type SaleOffer } from "../../founding.ts"
import { page } from "@spy4x/preact-server"
import { SectionIntro } from "../../components/section-intro.tsx"
import { ShotViewer } from "../../components/shot-viewer.tsx"
import { StatusLists } from "../../components/status-lists.tsx"
import { DOCS_PATH } from "../../docs-site.ts"
import { featurePath, pageOfFeature } from "../../features-data.tsx"
import { tiers } from "../../feature-tiers.tsx"
import {
  PERSON_JSON_LD,
  REPOSITORY_URL,
  sectionLinks,
  SITE_AUTHOR,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  softwareJsonLd,
  spaLinks,
  TRY_ENTRY,
  TRY_REL,
  webPageJsonLd,
} from "../../site.tsx"
import { type Site, useSite } from "../../use-site.tsx"
import { define } from "../../utils.ts"

/**
 * The day this page's feature list or wording last changed: the hero's "Updated" line and the
 * sitemap's `lastmod`. Change it with them.
 */
export const FEATURES_UPDATED = `2026-12-26`

/** The page's title and description in the language of `t`. */
export function featuresHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Features.title`), description: t.t(`Features.description`) }
}

/** The page's head in English, for the page list. */
export const FEATURES_HEAD = featuresHead(siteEnglishText())

/**
 * What a visitor asks that the sections above do not answer, with each answer as plain text for the
 * FAQ's structured data. Each answer's first sentence stands alone, in 40 words or fewer.
 */
const FAQ = [
  {
    id: `faq-serverless`,
    question: `FeaturesFaq.serverlessQuestion`,
    answer: `FeaturesFaq.serverlessAnswer`,
  },
  {
    id: `faq-runtime`,
    question: `FeaturesFaq.runtimeQuestion`,
    answer: `FeaturesFaq.runtimeAnswer`,
  },
  {
    id: `faq-database`,
    question: `FeaturesFaq.databaseQuestion`,
    answer: `FeaturesFaq.databaseAnswer`,
  },
  { id: `faq-native`, question: `FeaturesFaq.nativeQuestion`, answer: `FeaturesFaq.nativeAnswer` },
  { id: `faq-fast`, question: `HomeFaq.fastQuestion`, answer: `HomeFaq.fastAnswer` },
] as const

/** The questions in the language of `t`, each answer as plain text for the structured data. */
function faqItems(t: Translator<string>) {
  return FAQ.map(({ id, question, answer }) => ({
    id,
    question: t.t(question),
    answerText: t.t(answer),
  }))
}

/** The page's structured data: the page, the software, its author, the questions and the trail. */
function featuresJsonLd(site: Site, origin: string, referrals: boolean): unknown[] {
  return [
    webPageJsonLd(origin, site.language, `/features`, featuresHead(site.t), FEATURES_UPDATED),
    softwareJsonLd(origin, {
      featureList: tiers(site, referrals).flatMap((tier) =>
        tier.features.map((feature) => feature.nav)
      ),
    }),
    PERSON_JSON_LD,
    faqPageJsonLd(faqItems(site.t)),
    siteBreadcrumbsJsonLd(origin, `/features`, site.t.t(`SiteNav.features`), site.language),
  ]
}

/**
 * The page a section's text links to, in the page's language, when the feature has one: a feature
 * page or, for the admin panel, `/admin`.
 */
function pageLink({ href, language }: Site, id: string): FeatureSectionProps["more"] {
  if (id === `admin`) return { href: href(`/admin`) }
  const page = pageOfFeature(id)
  return page && { href: featurePath(page.slug, language) }
}

function Hero({ demoHref }: { demoHref: string }): JSX.Element {
  const { t } = useSite()
  return (
    <PageHero
      class="site-glow"
      eyebrow={t.t(`SiteNav.features`)}
      title={t.t(`FeaturesHero.title`)}
      lead={t.t(`FeaturesHero.lead`)}
      author={SITE_AUTHOR}
      updated={FEATURES_UPDATED}
      note={t.t(`FeaturesHero.note`)}
    >
      <div class="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
        <Button
          href={demoHref}
          rel={TRY_REL}
          size="lg"
          data-e2e="features-try-demo"
          data-umami-event="try-demo"
          data-umami-event-from="hero"
        >
          {t.t(TRY_ENTRY.label)}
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
  )
}

/** Deno's own announcement of its last year of development, which the runtimes section cites. */
const DENO_ANNOUNCEMENT_URL = `https://deno.com/blog/cloudflare`

/** The runtimes Seed's servers start on, names no language translates. */
const RUNTIMES = `Deno, Node, Bun`

/** Where a product picks its runtime: the docs' runtime section. */
const RUNTIME_DOC = `${DOCS_PATH}/apps#runtime`

/** The runtimes Seed runs on, and the one setting that picks among them. */
function RuntimePlan(): JSX.Element {
  const { t, rich, href } = useSite()
  return (
    <FeatureTier
      id="runtime"
      eyebrow={t.t(`FeatureTierRuntime.eyebrow`)}
      title={t.t(`FeatureTierRuntime.title`)}
      lead={rich(`FeatureTierRuntime.lead`, {
        announced: (text) => (
          <a href={DENO_ANNOUNCEMENT_URL} class="text-primary underline">{text}</a>
        ),
      })}
      status={<bdi>{RUNTIMES}</bdi>}
      statusMore={
        <a href={href(RUNTIME_DOC)} class="text-primary underline" data-e2e="runtime-doc">
          {t.t(`FeatureTierRuntime.pick`)}
        </a>
      }
    />
  )
}

/** What works today and what is not built yet: the honest status other pages link to. */
function Status(): JSX.Element {
  const { t } = useSite()
  return (
    <FeatureTier
      id="status"
      eyebrow={t.t(`HomeStatus.eyebrow`)}
      title={t.t(`HomeStatus.title`)}
      lead={t.t(`HomeStatus.lead`)}
    >
      <StatusLists />
    </FeatureTier>
  )
}

interface Data {
  offers: SaleOffer[]
}

export const handler = define.handlers<Data>({
  async GET(ctx) {
    return page<Data>({ offers: await readFoundingOffers(ctx.state.api) })
  },
})

/**
 * `/features`: every capability, grouped by what it is for, each with what people notice, what a
 * developer gets, what is not built yet and a link to the code. One ask: try the demo.
 */
export default define.page<Data | undefined>(function Features({ state, data }) {
  const site = useSite()
  const { t, href } = site
  const spa = spaLinks(state)
  const head: SitePageHead = {
    ...featuresHead(t),
    og: `features`,
    jsonLd: featuresJsonLd(site, state.webAppOrigin, state.referrals),
  }
  const sections = tiers(site, state.referrals)
  const nav = [
    ...sections.flatMap((tier) =>
      tier.features.map((feature) => ({ label: feature.nav, href: `#${feature.id}` }))
    ),
    { label: t.t(`FeatureTierRuntime.nav`), href: `#runtime` },
    { label: t.t(`HomeStatus.title`), href: `#status` },
    { label: t.t(`HomeFaq.eyebrow`), href: `#faq` },
  ]
  return (
    <SiteFrame state={state} path="/features" head={head}>
      <Hero demoHref={spa.try} />
      <div class="mx-auto grid w-full max-w-6xl gap-12 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-16">
        <div class="lg:col-span-3 xl:col-span-2">
          <OnThisPage links={sectionLinks(nav)} />
        </div>
        <div class="flex min-w-0 flex-col gap-16 lg:col-span-9 xl:col-span-10">
          {sections.map(({ features, ...tier }) => (
            <FeatureTier key={tier.id} {...tier}>
              {features.map(({ nav: _nav, shots: _shots, ...feature }, index) => (
                <FeatureSection
                  key={feature.id}
                  {...feature}
                  // The demo's plans sit under billing: here they read as an example, never as
                  // Seed's own price. They join here, not in `feature-tiers.tsx`.
                  below={feature.id === `billing`
                    ? <FeatureDemoPlans offers={data?.offers} />
                    : feature.below}
                  more={pageLink(site, feature.id)}
                  flip={index % 2 === 1}
                />
              ))}
            </FeatureTier>
          ))}
          <RuntimePlan />
          <Status />
          {/* Seed's own site: see docs/start-a-product.md */}
          <a
            href={href(`/compare`)}
            class="inline-flex items-center gap-1 self-start py-2 text-lg font-medium text-primary hover:underline"
            data-e2e="features-compare"
          >
            {t.t(`Features.compare`)} <IconArrowRight class="size-5" aria-hidden="true" />
          </a>
        </div>
      </div>
      <Band tone="alt" id="faq" labelledBy="faq-title" width="3xl">
        <div class="flex flex-col gap-8">
          <SectionIntro
            id="faq-title"
            eyebrow={t.t(`HomeFaq.eyebrow`)}
            title={t.t(`FeaturesFaq.title`)}
          />
          <FaqList
            items={faqItems(t).map((item) => ({
              id: item.id,
              question: item.question,
              answer: <p>{item.answerText}</p>,
            }))}
          />
        </div>
      </Band>
      <CtaBand demoHref={spa.try} lead={t.t(`CtaBand.seedLead`)} />
      <ShotViewer />
    </SiteFrame>
  )
})
