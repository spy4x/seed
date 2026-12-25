import type { ComponentChildren, JSX } from "preact"
import { page } from "@spy4x/preact-server"
import { IconExternalLink } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { FaqList } from "@spy4x/preact-ui/faq-list"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHero } from "@spy4x/preact-ui/page-hero"
import { Steps } from "@spy4x/preact-ui/steps"
import { faqPageJsonLd } from "@spy4x/platform/universal/seo"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import { SITE_NAME, STORE_LINKS } from "../../brand.ts"
import { Band } from "../../components/band.tsx"
import {
  AndroidDrawing,
  ComputerDrawing,
  IphoneDrawing,
} from "../../components/install-drawings.tsx"
import { SectionIntro } from "../../components/section-intro.tsx"
import { type InstallDevice, installDevice } from "../../install-device.ts"
import { siteBreadcrumbsJsonLd, SiteFrame, type SitePageHead } from "../../site.tsx"
import { plainText, useSite } from "../../use-site.tsx"
import { define } from "../../utils.ts"

/** The page's address in every language. */
export const GET_APP_PATH = `/app`

/** The day this page's steps or wording last changed: the sitemap's `lastmod`. */
export const GET_APP_UPDATED = `2026-12-07`

/** The product's store listings, as `STORE_LINKS` in `brand.ts` holds them. */
export type StoreLinks = typeof STORE_LINKS

/** The product's name, the one value every message of this page fills in. */
const SITE = { site: SITE_NAME }

/** The page's title and description in the language of `t`. */
export function getAppHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`GetApp.title`, SITE), description: t.t(`GetApp.description`, SITE) }
}

/** The page's head in English, for the page list. */
export const GET_APP_HEAD = getAppHead(siteEnglishText())

/** The three device sections, by the id of the section and its jump link. */
type Section = `iphone` | `android` | `computer`

/** The sections in the order a visitor with no known device sees them. */
const NEUTRAL: readonly Section[] = [`iphone`, `android`, `computer`]

/** Each section's heading, by its catalog key. */
const HEADINGS: Record<Section, string> = {
  iphone: `GetApp.iosHeading`,
  android: `GetApp.androidHeading`,
  computer: `GetApp.desktopHeading`,
}

/** The section of the visitor's device, or `undefined` when the user agent names none. */
function sectionOf(device: InstallDevice): Section | undefined {
  if (device === `ios` || device === `ios-in-app`) return `iphone`
  if (device === `android`) return `android`
  if (device === `desktop`) return `computer`
  return undefined
}

/** The questions by their catalog keys; the store answer depends on the store links set. */
function faq(stores: StoreLinks) {
  const listed = Boolean(stores.appStore || stores.googlePlay)
  return [
    { id: `faq-real`, question: `GetApp.faqRealQ`, answer: `GetApp.faqRealA` },
    { id: `faq-safe`, question: `GetApp.faqSafeQ`, answer: `GetApp.faqSafeA` },
    { id: `faq-space`, question: `GetApp.faqSpaceQ`, answer: `GetApp.faqSpaceA` },
    { id: `faq-remove`, question: `GetApp.faqRemoveQ`, answer: `GetApp.faqRemoveA` },
    {
      id: `faq-store`,
      question: `GetApp.faqStoreQ`,
      answer: listed ? `GetApp.faqStoreAWithLinks` : `GetApp.faqStoreA`,
    },
  ] as const
}

/** A line under a section's heading, or a sentence after its steps. */
function Text({ children }: { children: ComponentChildren }): JSX.Element {
  return <p class="text-muted text-pretty">{children}</p>
}

/** One browser's name, the heading of its steps or its line. */
function Browser({ children }: { children: ComponentChildren }): JSX.Element {
  return <h3 class="text-lg font-semibold">{children}</h3>
}

/** Numbered steps, each one sentence. */
function StepList({ keys }: { keys: readonly string[] }): JSX.Element {
  const { t } = useSite()
  return <Steps headingLevel={4} items={keys.map((key) => ({ title: t.t(key, SITE) }))} />
}

function Iphone(): JSX.Element {
  const { t } = useSite()
  return (
    <>
      <Browser>{t.t(`GetApp.iosSafari`)}</Browser>
      <StepList keys={[`GetApp.iosStep1`, `GetApp.iosStep2`, `GetApp.iosStep3`]} />
      <Text>{t.t(`GetApp.iosDone`, SITE)}</Text>
      <Browser>{t.t(`GetApp.iosOther`)}</Browser>
      <Text>{t.t(`GetApp.iosOtherText`)}</Text>
    </>
  )
}

function Android(): JSX.Element {
  const { t } = useSite()
  return (
    <>
      <Browser>{t.t(`GetApp.androidChrome`)}</Browser>
      <StepList keys={[`GetApp.androidStep1`, `GetApp.androidStep2`, `GetApp.androidStep3`]} />
      <Text>{t.t(`GetApp.androidDone`, SITE)}</Text>
      <Browser>{t.t(`GetApp.samsung`)}</Browser>
      <Text>{t.t(`GetApp.samsungText`)}</Text>
    </>
  )
}

function Computer(): JSX.Element {
  const { t, rich } = useSite()
  const iphone = (text: string) => <a href="#iphone" class="text-primary underline">{text}</a>
  return (
    <>
      <Browser>{t.t(`GetApp.desktopChrome`)}</Browser>
      <StepList keys={[`GetApp.desktopStep1`, `GetApp.desktopStep2`, `GetApp.desktopStep3`]} />
      <Browser>{t.t(`GetApp.macSafari`)}</Browser>
      <Text>{t.t(`GetApp.macText`)}</Text>
      <Text>{rich(`GetApp.ipadText`, { link: iphone })}</Text>
      <Browser>{t.t(`GetApp.firefox`)}</Browser>
      <Text>{t.t(`GetApp.firefoxText`, SITE)}</Text>
    </>
  )
}

/**
 * One device's section: its heading, its drawing and its steps. The first section lays the
 * drawing beside the steps from `lg` up and says whether it is the visitor's device.
 */
function DeviceSection(
  { id, first, current, inApp }: {
    id: Section
    first: boolean
    current: boolean
    inApp: boolean
  },
): JSX.Element {
  const { t } = useSite()
  const drawing = {
    iphone: <IphoneDrawing alt={t.t(`GetApp.iosAlt`)} />,
    android: <AndroidDrawing alt={t.t(`GetApp.androidAlt`)} />,
    computer: <ComputerDrawing alt={t.t(`GetApp.desktopAlt`)} />,
  }[id]
  const steps = {
    iphone: <Iphone />,
    android: <Android />,
    computer: <Computer />,
  }[id]
  return (
    <section id={id} aria-labelledby={`${id}-title`} class="flex scroll-mt-16 flex-col gap-6">
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-3">
          <h2 id={`${id}-title`} class="text-2xl font-semibold tracking-tight lg:text-4xl">
            {t.t(HEADINGS[id])}
          </h2>
          {current && <Badge text={t.t(`GetApp.yourDevice`)} />}
        </div>
        {first && <Text>{t.t(current ? `GetApp.notYours` : `GetApp.unknown`)}</Text>}
      </div>
      {/* Above the drawing: a visitor inside another app must leave it before any step works. */}
      {id === `iphone` && inApp && (
        <Notice tone="warning" title={t.t(`GetApp.inAppTitle`)}>
          {t.t(`GetApp.inAppText`, SITE)}
        </Notice>
      )}
      <div class={`grid items-start gap-8 ${first ? `lg:grid-cols-2` : ``}`}>
        {drawing}
        <div class="flex min-w-0 flex-col gap-4">{steps}</div>
      </div>
    </section>
  )
}

/** The links to the three sections, the visitor's own marked as current. */
function DeviceNav({ current }: { current: Section | undefined }): JSX.Element {
  const { t } = useSite()
  return (
    <nav id="devices" aria-label={t.t(`GetApp.devices`)}>
      <ul class="flex flex-wrap gap-x-6">
        {NEUTRAL.map((id) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={id === current ? `true` : undefined}
              class="inline-flex min-h-11 items-center font-medium text-primary hover:underline aria-[current=true]:underline sm:min-h-9"
            >
              {t.t(HEADINGS[id])}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The store listings set, each one link; nothing while none is set. */
function Stores({ stores }: { stores: StoreLinks }): JSX.Element | null {
  const { t } = useSite()
  const links = [
    { href: stores.appStore, label: `GetApp.appStore` },
    { href: stores.googlePlay, label: `GetApp.googlePlay` },
  ].filter((link): link is { href: string; label: string } => Boolean(link.href))
  if (links.length === 0) return null
  return (
    <Band labelledBy="stores-title">
      <div class="flex flex-col gap-6">
        <SectionIntro id="stores-title" title={t.t(`GetApp.storesHeading`)} />
        <div class="flex flex-col gap-3 sm:flex-row">
          {links.map(({ href, label }) => (
            <Button key={href} href={href} variant="secondary" size="lg">
              {t.t(label)} <IconExternalLink class="size-5" aria-hidden="true" />
            </Button>
          ))}
        </div>
      </div>
    </Band>
  )
}

/** The props of {@link InstallPage}. */
export interface InstallPageProps {
  /** The SPA's origin: the one primary button opens it, since only there can it be installed. */
  spaOrigin: string
  /** The visitor's device, from the request's user agent. */
  device: InstallDevice
  /** The store listings to link, as {@link STORE_LINKS} holds them. */
  stores: StoreLinks
}

/**
 * The install page's content: the hero with the button that opens the app, the store links, then
 * the three device sections, the visitor's own first, and the questions. Every section is drawn for
 * every visitor; only the order, the badge and the in-app warning change.
 */
export function InstallPage({ spaOrigin, device, stores }: InstallPageProps): JSX.Element {
  const { t } = useSite()
  const current = sectionOf(device)
  const [first, ...rest] = current ? [current, ...NEUTRAL.filter((id) => id !== current)] : NEUTRAL
  const inApp = device === `ios-in-app`
  return (
    <>
      <PageHero
        class="site-glow"
        title={t.t(`GetApp.title`, SITE)}
        lead={t.t(`GetApp.lead`, SITE)}
      >
        <Button
          href={`${spaOrigin}/`}
          size="lg"
          class="w-full sm:w-auto sm:self-start"
          data-e2e="get-app-open"
        >
          {t.t(`GetApp.open`, SITE)} <IconExternalLink class="size-5" aria-hidden="true" />
        </Button>
        <p class="text-sm text-muted text-pretty">{t.t(`GetApp.benefits`)}</p>
        <DeviceNav current={current} />
      </PageHero>
      <Stores stores={stores} />
      <Band>
        <DeviceSection id={first} first current={first === current} inApp={inApp} />
      </Band>
      <Band tone="alt">
        <div class="grid gap-12 lg:grid-cols-2">
          {rest.map((id) => (
            <DeviceSection key={id} id={id} first={false} current={false} inApp={false} />
          ))}
        </div>
      </Band>
      <Band labelledBy="faq-title" width="3xl">
        <div class="flex flex-col gap-8">
          <SectionIntro id="faq-title" title={t.t(`GetApp.faqHeading`)} />
          <FaqList
            items={faq(stores).map(({ id, question, answer }) => ({
              id,
              question: t.t(question),
              answer: <p>{t.t(answer, SITE)}</p>,
            }))}
          />
        </div>
      </Band>
    </>
  )
}

/** What the handler gives the page: the device read from the request. */
interface GetAppData {
  device: InstallDevice
}

/**
 * Reads the visitor's device from the `User-Agent` header. The answer differs by that header, so
 * it says so in `Vary`, and no cache serves one device's order to another.
 */
export const handler = define.handlers<GetAppData>({
  GET(ctx) {
    return page<GetAppData>(
      { device: installDevice(ctx.req.headers.get(`user-agent`)) },
      { headers: { vary: `User-Agent` } },
    )
  },
})

/**
 * `/app`: how to install the product on a phone or a computer from the browser, the visitor's
 * device first. It works without JavaScript and holds no island.
 */
export default define.page<GetAppData | undefined>(function GetApp({ state, data }) {
  const { t, language } = useSite()
  const origin = state.webAppOrigin
  const head: SitePageHead = {
    ...getAppHead(t),
    jsonLd: [
      faqPageJsonLd(
        faq(STORE_LINKS).map(({ id, question, answer }) => ({
          id,
          question: t.t(question),
          answerText: plainText(t, answer, SITE),
        })),
      ),
      siteBreadcrumbsJsonLd(origin, GET_APP_PATH, t.t(`GetApp.navLink`), language),
    ],
  }
  return (
    <SiteFrame state={state} path={GET_APP_PATH} head={head}>
      <InstallPage
        spaOrigin={state.spaOrigin}
        device={data?.device ?? `unknown`}
        stores={STORE_LINKS}
      />
    </SiteFrame>
  )
})
