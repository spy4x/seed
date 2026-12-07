import type { JSX } from "preact"
import { ShotViewer } from "../components/shot-viewer.tsx"
import type { PublicContactLink } from "@domain/contact-links"
import {
  IconArrowRight,
  IconCreditCard,
  IconGitHub,
  IconGlobe,
  IconServer,
  IconShieldCheck,
  IconUsers,
  IconZap,
} from "@spy4x/preact-icons"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Button } from "@spy4x/preact-ui/button"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { FeatureCard } from "@spy4x/preact-ui/feature-card"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import { Band } from "../components/band.tsx"
import { BuiltOnSeed } from "../components/built-on-seed.tsx"
import { CtaBand } from "../components/cta-band.tsx"
import { TwoPaths } from "../components/two-paths.tsx"
import { SectionIntro } from "../components/section-intro.tsx"
import { FeatureLoop } from "../components/feature-loop.tsx"
import { HeroDemo } from "../islands/videos.tsx"
import { Shot, shotSrcset } from "../components/shot.tsx"
import { asset, Head } from "@spy4x/preact-server"
import { organizationId, organizationJsonLd } from "../contact-links.ts"
import { HIRE_PRICES, hirePrice } from "../hire.ts"
import {
  AUTHOR_URL,
  PERSON_JSON_LD,
  REPOSITORY_URL,
  SITE_AUTHOR,
  SITE_NAME,
  SiteFrame,
  type SitePageHead,
  softwareId,
  softwareJsonLd,
  spaLinks,
  TRY_ENTRY,
  TRY_REL,
} from "../site.tsx"
import { SITE_LANGUAGES } from "../languages.ts"
import { plainText, useSite } from "../use-site.tsx"
import { define } from "../utils.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/site-text.ts"

export { AI_PROMPT, QUICK_START } from "../components/two-paths.tsx"

// Seed's own site: see docs/start-a-product.md (also the llms.txt summary)
/** The home page's title and description in the language of `t`. */
export function homeHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Home.title`), description: t.t(`Home.description`) }
}

/** The day the home page's content last changed: the sitemap's `lastmod`. Change it with it. */
export const HOME_UPDATED = `2026-12-03`

/** The home page's head in English, for the page list and `llms.txt`. */
export const HOME_HEAD = homeHead(siteEnglishText())

/**
 * The one-minute demo in the hero: the README's video in `media/demo/`, with the notes list as its
 * poster. Its JSON-LD and its entry in the video sitemap read these facts.
 */
export const HOME_VIDEO = {
  mp4: `/video/demo.mp4`,
  poster: `/shots/notes-dark-1280.webp`,
  width: 1280,
  height: 800,
  /** The length, rounded to whole seconds (`ffprobe` says 56.5). */
  seconds: 57,
  /** When the recording was committed, with its timezone. */
  uploadDate: `2026-11-30T18:10:11+07:00`,
} as const

/** The video's name and description in the language of `t`. */
export function homeVideoText(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`HomeHero.demoTitle`), description: t.t(`HomeHero.demoCaption`) }
}

/** The questions by their catalog keys, each written out so the catalog test finds it. */
const FAQ = [
  {
    id: `faq-production`,
    question: `HomeFaq.productionQuestion`,
    answer: `HomeFaq.productionAnswer`,
  },
  { id: `faq-try`, question: `HomeFaq.tryQuestion`, answer: `HomeFaq.tryAnswer` },
  { id: `faq-free`, question: `HomeFaq.freeQuestion`, answer: `HomeFaq.freeAnswer` },
  { id: `faq-client-work`, question: `HomeFaq.clientQuestion`, answer: `HomeFaq.clientAnswer` },
  { id: `faq-stack`, question: `HomeFaq.stackQuestion`, answer: `HomeFaq.stackAnswer` },
  // Seed's own site: see docs/start-a-product.md
  { id: `faq-build`, question: `HomeFaq.buildQuestion`, answer: `HomeFaq.buildAnswer` },
] as const

/** The values the answers fill in: the starting price of a build. */
function faqValues(t: Translator<string>) {
  return { price: hirePrice(HIRE_PRICES.mvpFrom, t.language) }
}

/** The questions in the language of `t`, each answer as plain text for the structured data. */
function faqItems(t: Translator<string>) {
  return FAQ.map(({ id, question, answer }) => ({
    id,
    question: t.t(question),
    answerText: plainText(t, answer, faqValues(t)),
  }))
}

/**
 * The page's structured data: the site, the software and its author, the video, the questions,
 * and the organization with its contact links once there are any.
 */
function homeJsonLd(
  t: Translator<string>,
  origin: string,
  contactLinks: readonly PublicContactLink[],
): unknown[] {
  const organization = organizationJsonLd(origin, contactLinks)
  const video = homeVideoText(t)
  return [
    {
      "@type": `WebSite`,
      "@id": `${origin}/#website`,
      name: SITE_NAME,
      url: `${origin}/`,
      inLanguage: SITE_LANGUAGES,
      // Whoever runs the site: the organization with the contact links once there is one.
      publisher: { "@id": organization ? organizationId(origin) : PERSON_JSON_LD["@id"] },
      about: { "@id": softwareId(origin) },
    },
    softwareJsonLd(origin),
    {
      "@type": `VideoObject`,
      "@id": `${origin}/#video`,
      name: video.title,
      description: video.description,
      thumbnailUrl: `${origin}${HOME_VIDEO.poster}`,
      contentUrl: `${origin}${HOME_VIDEO.mp4}`,
      uploadDate: HOME_VIDEO.uploadDate,
      duration: `PT${HOME_VIDEO.seconds}S`,
      width: HOME_VIDEO.width,
      height: HOME_VIDEO.height,
      about: { "@id": softwareId(origin) },
    },
    PERSON_JSON_LD,
    faqPageJsonLd(faqItems(t)),
    ...(organization ? [organization] : []),
  ]
}

/**
 * How wide a picture in the page's column is drawn below 1024 px: the viewport less the column's
 * gutters and the frame's borders. A phone then fetches a 640 or 800 px file, not the 1280 px one.
 */
const COLUMN_SIZES = `(min-width: 640px) calc(100vw - 52px), calc(100vw - 36px)`

/** Preact's types lack `imagesizes`, which the HTML standard defines on a preload. */
const PRELOAD_SIZES = { imagesizes: `960px` }

/**
 * Fetches the demo's poster early where it is on the first screen (1024 px and up). The poster
 * itself loads lazily: on a phone an early fetch of it delays the text that is the page's largest
 * paint. The render layer adds the build id to the poster's `srcset` but not to a preload's
 * `imagesrcset`, so `asset()` adds it here: a different URL would fetch the poster twice.
 */
function HeroPosterPreload(): JSX.Element {
  const srcset = shotSrcset(`notes`, `dark`, `desktop`).split(`, `).map((entry) => {
    const [url, width] = entry.split(` `)
    return `${asset(url)} ${width}`
  }).join(`, `)
  return (
    <Head>
      <link
        rel="preload"
        as="image"
        imageSrcSet={srcset}
        {...PRELOAD_SIZES}
        fetchpriority="high"
        media="(min-width: 1024px)"
      />
    </Head>
  )
}

/** A text link in the primary colour, underlined. */
const TEXT_LINK = `text-primary underline`

function Hero({ demoHref }: { demoHref: string }): JSX.Element {
  const { t, rich, href } = useSite()
  return (
    <section id="hero" aria-labelledby="hero-title" class="relative overflow-hidden">
      <HeroPosterPreload />
      <div aria-hidden="true" class="site-grid pointer-events-none absolute inset-0" />
      <div class="site-glow relative">
        <div class="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 pb-12 pt-12 sm:px-6 lg:px-8 lg:pb-16 lg:pt-16">
          <div class="mx-auto flex max-w-3xl flex-col items-start gap-6 sm:items-center sm:text-center">
            <h1
              id="hero-title"
              class="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
            >
              {t.t(`HomeHero.title`)}
            </h1>
            <p class="text-lg text-muted text-pretty">{t.t(`HomeHero.lead`)}</p>
            <div class="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
              <Button
                href={demoHref}
                rel={TRY_REL}
                size="lg"
                data-e2e="home-try-demo"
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
                <IconGitHub class="size-5" /> {t.t(`HomeHero.github`)}
              </Button>
            </div>
            {/* Seed's own site: see docs/start-a-product.md */}
            <p class="text-pretty" data-e2e="home-founders-line">
              {rich(`HomeHero.founders`, {
                link: (text) => (
                  <a
                    href={href(`/for-founders`)}
                    class={`font-medium ${TEXT_LINK}`}
                    data-umami-event="founders-page"
                    data-umami-event-from="hero"
                  >
                    {text}
                  </a>
                ),
              })}
            </p>
            <p class="text-sm text-muted">
              <a
                href={href(`/features#runtime`)}
                class="underline decoration-subtle underline-offset-4 hover:text-foreground"
                data-umami-event="runtime-plan"
                data-umami-event-from="hero"
              >
                {t.t(`HomeHero.stack`)}
              </a>
            </p>
          </div>
          {
            /* The README's demo, recorded dark, with its dark poster in both page themes. `data-no-zoom`
              keeps the poster out of the screenshot lightbox. */
          }
          <div data-no-zoom class="mx-auto w-full max-w-240">
            <WindowFrame variant="plain" caption={t.t(`HomeHero.demoCaption`)}>
              <HeroDemo
                poster={{
                  src: HOME_VIDEO.poster,
                  srcset: shotSrcset(`notes`, `dark`, `desktop`),
                  sizes: `(min-width: 1024px) 960px, ${COLUMN_SIZES}`,
                  width: HOME_VIDEO.width,
                  height: HOME_VIDEO.height,
                }}
                sources={[
                  { src: `/video/demo.webm`, type: `video/webm; codecs="vp9, opus"` },
                  { src: HOME_VIDEO.mp4, type: `video/mp4` },
                ]}
                title={t.t(`HomeHero.demoTitle`)}
                playLabel={t.t(`DemoVideo.playLabel`)}
                errorLabel={t.t(`DemoVideo.errorLabel`)}
                openFileLabel={t.t(`DemoVideo.openFileLabel`)}
                data-e2e="hero-demo"
                data-analytics-press="demo-video-play"
              />
            </WindowFrame>
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * The plan alone, captured on a phone from the empty canvas above its "Billing" heading to
 * the canvas below the "Pro plan" card: at most 390 px wide, so the card shows it whole at about its
 * real size. It sits in the middle of the card's picture area on the same canvas colour.
 */
function BillingCrop(): JSX.Element {
  const { t } = useSite()
  return (
    <div class="flex h-94 items-center overflow-hidden bg-canvas">
      <div class="w-full max-w-[390px]">
        <Shot
          name="billing-plan"
          kind="mobile"
          height={416}
          alt={t.t(`HomeFeatures.billingAlt`)}
          sizes="390px"
        />
      </div>
    </div>
  )
}

function Features(): JSX.Element {
  const { t, href } = useSite()
  return (
    <Band id="features" labelledBy="features-title" tone="alt">
      <div class="flex flex-col gap-12">
        <SectionIntro
          id="features-title"
          eyebrow={t.t(`HomeFeatures.eyebrow`)}
          title={t.t(`HomeFeatures.title`)}
          lead={t.t(`HomeFeatures.lead`)}
        />
        <div class="grid gap-6 lg:grid-cols-3">
          <FeatureCard
            id="feature-sign-in"
            title={t.t(`HomeFeatures.signInTitle`)}
            Icon={IconShieldCheck}
            href={href(`/features/sign-in`)}
            linkLabel={t.t(`HomeFeatures.signInLink`)}
            wide
            media={
              <Shot
                name="profile-security"
                alt={t.t(`HomeFeatures.signInAlt`)}
                sizes={`(min-width: 1024px) 640px, ${COLUMN_SIZES}`}
              />
            }
          >
            {t.t(`HomeFeatures.signInText`)}
          </FeatureCard>
          <FeatureCard
            id="feature-billing"
            title={t.t(`HomeFeatures.billingTitle`)}
            Icon={IconCreditCard}
            href={href(`/features/billing`)}
            linkLabel={t.t(`HomeFeatures.billingLink`)}
            media={<BillingCrop />}
          >
            {t.t(`HomeFeatures.billingText`)}
          </FeatureCard>
          <FeatureCard
            id="feature-realtime"
            title={t.t(`HomeFeatures.realtimeTitle`)}
            Icon={IconZap}
            href={href(`/features/realtime`)}
            linkLabel={t.t(`HomeFeatures.realtimeLink`)}
            media={
              <FeatureLoop
                loop="realtime"
                caption={false}
                sizes={`(min-width: 1024px) 343px, ${COLUMN_SIZES}`}
              />
            }
          >
            {t.t(`HomeFeatures.realtimeText`)}
          </FeatureCard>
          <FeatureCard
            id="feature-teams"
            title={t.t(`HomeFeatures.groupsTitle`)}
            Icon={IconUsers}
            href={href(`/features/groups`)}
            linkLabel={t.t(`HomeFeatures.groupsLink`)}
            wide
            // From lg on, the picture fills what the text leaves of the row's height, which the
            // realtime card beside it sets with its whole loop, so neither card has an empty band.
            class="lg:[&>:first-child]:flex-none lg:[&>:last-child]:relative lg:[&>:last-child]:min-h-40 lg:[&>:last-child]:flex-1"
            media={
              <div class="aspect-[1280/470] overflow-hidden lg:absolute lg:inset-0 lg:flex lg:aspect-auto lg:justify-center lg:bg-canvas">
                {/* Members only, no plan, cropped from the top to the height it gets. */}
                <div class="lg:w-[640px] lg:shrink-0 lg:overflow-hidden" dir="ltr">
                  <div class="lg:w-[1024px] lg:-translate-x-[221.6px]">
                    <Shot
                      name="group-members"
                      alt={t.t(`HomeFeatures.groupsAlt`)}
                      sizes={`(min-width: 1024px) 1024px, ${COLUMN_SIZES}`}
                    />
                  </div>
                </div>
              </div>
            }
          >
            {t.t(`HomeFeatures.groupsText`)}
          </FeatureCard>
          {/* The card draws its own link; Umami counts a click on anything inside this wrapper. */}
          <div class="contents" data-umami-event="home-admin-card">
            <FeatureCard
              id="feature-admin"
              title={t.t(`HomeFeatures.adminTitle`)}
              Icon={IconServer}
              href={href(`/admin`)}
              linkLabel={t.t(`HomeFeatures.adminLink`)}
            >
              {t.t(`HomeFeatures.adminText`)}
            </FeatureCard>
          </div>
          <FeatureCard
            id="feature-website"
            title={t.t(`HomeFeatures.websiteTitle`)}
            Icon={IconGlobe}
            href={href(`/features#website`)}
            linkLabel={t.t(`HomeFeatures.websiteLink`)}
          >
            {t.t(`HomeFeatures.websiteText`)}
          </FeatureCard>
          <a
            href={href(`/features`)}
            class="site-lift flex items-center justify-between gap-4 rounded-card border border-dashed border-strong p-6 text-lg font-semibold hover:border-primary"
            data-e2e="home-all-features"
          >
            {t.t(`HomeFeatures.all`)}
            <IconArrowRight class="size-5 text-primary" />
          </a>
        </div>
      </div>
    </Band>
  )
}

// Seed's own site: see docs/start-a-product.md
/** Who builds Seed: the owner's photo, a few sentences and four links. */
function WhoBuilds(): JSX.Element {
  const { t, href } = useSite()
  return (
    <Band id="who" labelledBy="who-title" width="3xl">
      <div class="flex flex-col gap-6">
        <div class="flex items-center gap-4">
          {/* 48 px drawn, so the 64 px file covers it on most screens. */}
          <Avatar src="/anton/photo-64.webp" name={SITE_AUTHOR.name} alt="" size="lg" />
          <SectionIntro
            id="who-title"
            eyebrow={t.t(`HomeWho.eyebrow`)}
            title={t.t(`HomeWho.title`)}
          />
        </div>
        <p class="text-lg text-muted text-pretty">{t.t(`HomeWho.text`)}</p>
        <ul class="flex flex-wrap gap-x-6 gap-y-2 font-medium">
          <li>
            <a
              href={href(`/for-founders`)}
              class={TEXT_LINK}
              data-e2e="home-who-founders"
              data-umami-event="founders-page"
              data-umami-event-from="who"
            >
              {t.t(`HomeWho.build`)}
            </a>
          </li>
          <li>
            <a href={`${AUTHOR_URL}/about`} class={TEXT_LINK}>{t.t(`HomeWho.about`)}</a>
          </li>
          <li>
            <a href="https://www.upwork.com/freelancers/ashubin" class={TEXT_LINK}>
              {t.t(`HomeWho.upwork`)}
            </a>
          </li>
          <li>
            <a href={`${REPOSITORY_URL}/issues`} class={TEXT_LINK}>{t.t(`HomeWho.issues`)}</a>
          </li>
        </ul>
      </div>
    </Band>
  )
}

function Questions(): JSX.Element {
  const { t, href, rich } = useSite()
  const link = (to: string, from?: string) => (text: string) => (
    <a
      href={href(to)}
      class={TEXT_LINK}
      {...(from ? { "data-umami-event": `founders-page`, "data-umami-event-from": from } : {})}
    >
      {text}
    </a>
  )
  return (
    <Band id="faq" labelledBy="faq-title" width="3xl" tone="alt">
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="faq-title"
          eyebrow={t.t(`HomeFaq.eyebrow`)}
          title={t.t(`HomeFaq.title`)}
        />
        <FaqList
          items={FAQ.map(({ id, question, answer }) => ({
            id,
            question: t.t(question),
            answer: (
              <p>
                {rich(answer, {
                  code: (text) => <code>{text}</code>,
                  status: link(`/features#status`),
                  // Seed's own site: see docs/start-a-product.md
                  compare: link(`/compare`),
                  link: link(`/for-founders`, `faq`),
                }, faqValues(t))}
              </p>
            ),
          }))}
        />
      </div>
    </Band>
  )
}

/**
 * The home page: what Seed is and the way into the demo first, then the products that run on it,
 * the two ways to start, the features, who builds it and the questions. One filled button
 * throughout: try the demo. `/` in the default language and `/<language>` in every other
 * (`routes/[lang]/index.tsx`). How fast it is, how it runs and the full status list are on
 * `/features` (`#fast`, `#deploy`, `#status`); the newsletter form is the footer's.
 */
export default define.page(function Home({ state }) {
  const { t } = useSite()
  const spa = spaLinks(state)
  const head: SitePageHead = {
    ...homeHead(t),
    og: `home`,
    jsonLd: homeJsonLd(t, state.webAppOrigin, state.contactLinks ?? []),
  }
  return (
    <SiteFrame state={state} path="/" head={head}>
      <Hero demoHref={spa.try} />
      {/* Seed's own site: see docs/start-a-product.md */}
      <BuiltOnSeed id="status" />
      <TwoPaths />
      <Features />
      <WhoBuilds />
      <Questions />
      <CtaBand demoHref={spa.try} />
      <ShotViewer />
    </SiteFrame>
  )
})
