// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowDown, IconArrowRight, IconCheck } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { FeatureCard } from "@spy4x/preact-ui/feature-card"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { ADMIN_TOUR_MODULES } from "../../admin-modules.ts"
import { ADMIN_VIDEO, ADMIN_VIDEO_DURATION } from "../../admin-video.ts"
import { AdminVideoPlayer } from "../../components/admin-video.tsx"
import { Band } from "../../components/band.tsx"
import { CtaBand } from "../../components/cta-band.tsx"
import { NotYetList } from "../../components/features-section.tsx"
import { SectionIntro } from "../../components/section-intro.tsx"
import {
  PERSON_JSON_LD,
  REPOSITORY_URL,
  SITE_AUTHOR,
  siteBreadcrumbsJsonLd,
  SiteFrame,
  type SitePageHead,
  softwareId,
  webPageJsonLd,
} from "../../site.tsx"
import { define } from "../../utils.ts"
import { DEFAULT_LANGUAGE, localePath, siteTranslator } from "../../languages.ts"
import { useSite } from "../../use-site.tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import type { Language } from "@domain/identity"
import { PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/** The page's title and description, as search results and social previews show them. */
export function adminHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`AdminTour.title`), description: t.t(`AdminTour.description`) }
}

/** The page's head in English, for `sitemap.xml` and `llms.txt`. */
export const ADMIN_HEAD = adminHead(siteEnglishText())

/** The visible heading and lead, which the video's JSON-LD and sitemap entry repeat. */
export function adminHero(t: Translator<string>): { title: string; lead: string } {
  return { title: t.t(`AdminTour.heroTitle`), lead: t.t(`AdminTour.heroLead`) }
}

/** The hero in English, for the video sitemap, which lists the English page only. */
export const ADMIN_HERO = adminHero(siteEnglishText())

/** The day this page last changed: the sitemap's `lastmod`, the hero's date and the JSON-LD's. */
export const ADMIN_UPDATED = `2026-12-25`

/** The admin app's code on GitHub. */
const ADMIN_CODE = {
  label: `AdminTour.code`,
  href: `${REPOSITORY_URL}/tree/main/apps/admin`,
}

/** The operator roles, lowest first, and what each adds. */
const ROLES: readonly { name: string; text: string }[] = [
  { name: `AdminTour.operator`, text: `AdminTour.operatorText` },
  { name: `AdminTour.supervisor`, text: `AdminTour.supervisorText` },
  { name: `AdminTour.administrator`, text: `AdminTour.administratorText` },
]

const GUARANTEES = [
  `AdminTour.guarantee2fa`,
  `AdminTour.guaranteeHidden`,
  `AdminTour.guaranteeLogged`,
  `AdminTour.guaranteePrivate`,
] as const

const NOT_YET = [`AdminTour.notYetImpersonate`] as const

/** The page's structured data: the page, its author, the video and the page's place under the home. */
function adminJsonLd(t: Translator<string>, origin: string, language: Language): unknown[] {
  const url = `${origin}${localePath(language, `/admin`)}`
  const hero = adminHero(t)
  return [
    webPageJsonLd(origin, language, `/admin`, adminHead(t), ADMIN_UPDATED),
    PERSON_JSON_LD,
    {
      "@type": `VideoObject`,
      "@id": `${url}#video`,
      name: hero.title,
      description: hero.lead,
      inLanguage: language,
      thumbnailUrl: `${origin}${ADMIN_VIDEO.poster}`,
      contentUrl: `${origin}${ADMIN_VIDEO.mp4}`,
      uploadDate: ADMIN_VIDEO.uploadDate,
      duration: ADMIN_VIDEO_DURATION,
      width: ADMIN_VIDEO.width,
      height: ADMIN_VIDEO.height,
      transcript: ADMIN_VIDEO.transcript.join(` `),
      about: { "@id": softwareId(origin) },
    },
    siteBreadcrumbsJsonLd(origin, `/admin`, t.t(`AdminTour.crumb`), language),
  ]
}

/**
 * A text link with an arrow, at least 44 px tall so a finger hits it. `event` and `from` name the
 * Umami event a click sends (`docs/analytics.md`).
 */
function TextLink(
  { href, children, down = false, e2e, event, from }: {
    href: string
    children: string
    down?: boolean
    e2e: string
    event: string
    from?: string
  },
): JSX.Element {
  const Arrow = down ? IconArrowDown : IconArrowRight
  return (
    <a
      href={href}
      class="inline-flex min-h-11 items-center gap-1 self-start font-medium text-primary hover:underline"
      data-e2e={e2e}
      data-umami-event={event}
      data-umami-event-from={from}
    >
      {children} <Arrow class="size-4" aria-hidden="true" />
    </a>
  )
}

function Hero(): JSX.Element {
  const { t } = useSite()
  const hero = adminHero(t)
  return (
    <PageHero
      class="site-glow lg:[&>div]:py-8"
      eyebrow={t.t(`AdminTour.crumb`)}
      title={hero.title}
      lead={hero.lead}
      author={SITE_AUTHOR}
      updated={ADMIN_UPDATED}
    >
      {
        /* From `lg` the player is as wide as the first screen is tall (16:10, less the page above
        it), so its control bar shows without scrolling, never narrower than 40rem. */
      }
      <div class="mt-4 flex w-full max-w-5xl flex-col gap-2 lg:mt-0 lg:max-w-[max(40rem,min(64rem,calc((100svh_-_30rem)_*_1.6)))]">
        <AdminVideoPlayer />
        <div class="flex flex-col gap-x-6 sm:flex-row sm:items-center sm:justify-between">
          <p class="pt-2 text-sm text-muted text-pretty sm:pt-0" data-e2e="admin-video-meta">
            {t.t(`AdminTour.meta`, {
              seconds: ADMIN_VIDEO.seconds,
              sound: t.t(`AdminVideo.soundLine`),
            })}
          </p>
          <TextLink
            href="#transcript"
            down
            e2e="admin-transcript-jump"
            event="admin-transcript-jump"
          >
            {t.t(`AdminTour.transcriptJump`)}
          </TextLink>
        </div>
      </div>
    </PageHero>
  )
}

/** The public demo's admin account (docs/demo.md), published so a visitor can sign in. */
function TryIt({ origin }: { origin: string }): JSX.Element {
  const { t } = useSite()
  return (
    <Band labelledBy="try-title" class="border-t border-subtle">
      <div class="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
        <SectionIntro
          id="try-title"
          title={t.t(`AdminTour.tryTitle`)}
          lead={t.t(`AdminTour.tryLead`)}
        />
        <div class="flex flex-col gap-4 md:min-w-80">
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2" data-e2e="admin-demo-account">
            <dt class="text-muted">{t.t(`AdminTour.tryEmail`)}</dt>
            <dd>
              <code>{PUBLIC_DEMO_ADMIN.email}</code>
            </dd>
            <dt class="text-muted">{t.t(`AdminTour.tryPassword`)}</dt>
            <dd>
              <code>{PUBLIC_DEMO_ADMIN.password}</code>
            </dd>
          </dl>
          <Button
            href={origin}
            variant="secondary"
            size="lg"
            data-e2e="admin-demo-open"
            data-umami-event="try-admin"
            data-umami-event-from="admin"
          >
            {t.t(`AdminTour.tryOpen`)}
          </Button>
        </div>
      </div>
    </Band>
  )
}

function Modules(): JSX.Element {
  const { t, rich } = useSite()
  return (
    <Band labelledBy="modules-title">
      <div class="flex flex-col gap-12">
        <SectionIntro
          id="modules-title"
          eyebrow={t.t(`AdminTour.modulesEyebrow`)}
          title={t.t(`AdminTour.modulesTitle`, { count: ADMIN_TOUR_MODULES.length })}
          lead={rich(`AdminTour.modulesLead`, {
            doc: (text) => (
              <a
                href={`${REPOSITORY_URL}/blob/main/docs/admin-modules.md`}
                class="font-mono text-[0.9em] text-primary underline"
                data-umami-event="read-code"
                data-umami-event-from="modules"
              >
                {text}
              </a>
            ),
          })}
        />
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-e2e="admin-modules">
          {ADMIN_TOUR_MODULES.map(({ id, name, Icon, text }) => (
            <FeatureCard key={id} id={`module-${id}`} title={t.t(name)} Icon={Icon}>
              {t.t(text)}
            </FeatureCard>
          ))}
        </div>
      </div>
    </Band>
  )
}

function Roles(): JSX.Element {
  const { t } = useSite()
  return (
    <Band tone="alt" labelledBy="roles-title">
      <div class="grid gap-12 lg:grid-cols-2">
        <div class="flex flex-col gap-8">
          <SectionIntro
            id="roles-title"
            eyebrow={t.t(`AdminTour.rolesEyebrow`)}
            title={t.t(`AdminTour.rolesTitle`)}
            lead={t.t(`AdminTour.rolesLead`)}
          />
          <dl class="flex flex-col gap-4" data-e2e="admin-roles">
            {ROLES.map(({ name, text }) => (
              <div key={name} class="flex flex-col gap-1">
                <dt class="font-semibold">{t.t(name)}</dt>
                <dd class="text-muted text-pretty">{t.t(text)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div class="flex flex-col gap-6 lg:pt-12">
          <ul class="flex flex-col gap-3">
            {GUARANTEES.map((line) => (
              <li key={line} class="flex items-start gap-2">
                <IconCheck class="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span class="text-pretty">{t.t(line)}</span>
              </li>
            ))}
          </ul>
          <NotYetList items={NOT_YET.map((label) => ({ label: t.t(label) }))} />
          <TextLink href={ADMIN_CODE.href} e2e="admin-roles-code" event="read-code" from="roles">
            {t.t(ADMIN_CODE.label)}
          </TextLink>
        </div>
      </div>
    </Band>
  )
}

/**
 * The video's transcript. The video and its captions are English, so its lines stay English on
 * every language's page, marked `lang="en"`; the words around them are translated.
 */
function Transcript(): JSX.Element {
  const { t, language } = useSite()
  return (
    <Band id="transcript" labelledBy="transcript-title" width="3xl">
      <div class="flex flex-col gap-6" data-e2e="admin-transcript">
        <SectionIntro
          id="transcript-title"
          title={t.t(`AdminTour.transcriptTitle`)}
          lead={t.t(`AdminVideo.soundTranscript`)}
        />
        {language === DEFAULT_LANGUAGE
          ? null
          : <p class="text-muted">{t.t(`AdminTour.transcriptEnglish`)}</p>}
        <ol lang="en" dir="ltr" class="flex list-decimal flex-col gap-3 ps-6">
          {ADMIN_VIDEO.transcript.map((line) => <li key={line} class="text-pretty">{line}</li>)}
        </ol>
        <p class="text-muted">{t.t(`AdminTour.sampleData`)}</p>
        <TextLink
          href={ADMIN_VIDEO.mp4}
          e2e="admin-video-download"
          event="admin-video-download"
          from="transcript"
        >
          {t.t(`AdminTour.download`, { size: ADMIN_VIDEO.mp4Size })}
        </TextLink>
      </div>
    </Band>
  )
}

/**
 * `/admin`: the admin panel video as the page's main content, then its modules, the roles rule
 * and the video's transcript. On the public demo, the demo's admin account and a link to the admin
 * app follow the video. The closing ask: the code on GitHub.
 */
export default define.page(function Admin({ state }) {
  const t = siteTranslator(state.language)
  const head: SitePageHead = {
    ...adminHead(t),
    og: `admin`,
    jsonLd: adminJsonLd(t, state.webAppOrigin, state.language),
  }
  return (
    <SiteFrame state={state} path="/admin" head={head}>
      <Hero />
      {state.demoAdminOrigin && <TryIt origin={state.demoAdminOrigin} />}
      <Modules />
      <Roles />
      <Transcript />
      <CtaBand
        ask="code"
        title={t.t(`AdminTour.ctaTitle`)}
        lead={t.t(`AdminTour.ctaLead`)}
        code={{ ...ADMIN_CODE, label: t.t(ADMIN_CODE.label) }}
      />
    </SiteFrame>
  )
})
