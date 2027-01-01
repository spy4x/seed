import type { ComponentChildren, JSX } from "preact"
import type { Context } from "@spy4x/preact-server"
import { DEFAULT_SUBSCRIBER_LIST } from "@domain/subscribers"
import { FORM_ACTIONS } from "@ui/shell/progressive.tsx"
import { SUBSCRIBE_FAILURES, SubscribeForm } from "@ui/newsletter/subscribe-screen.tsx"
import { turnstileField } from "@spy4x/preact-ui/turnstile"
import { BOT_CHECK_ACTIONS, BOT_CHECK_FIELD } from "@domain/identity"
import { readApiError } from "@domain/errors"
import { IconCheck, IconGitHub } from "@spy4x/preact-icons"
import { BrandMark } from "@spy4x/preact-ui/brand-mark"
import { Button } from "@spy4x/preact-ui/button"
import { Notice } from "@spy4x/preact-ui/notice"
import { errorMessage, formTicket } from "./api.ts"
import { readFormBody } from "@spy4x/server/http/bounded-body"
import { API_BODIES, FORM_LIMITS } from "./forms.ts"
import {
  REPOSITORY_URL,
  SITE_ICON,
  SITE_NAME,
  SiteFrame,
  type SitePageHead,
  spaLinks,
  TRY_ENTRY,
  TRY_REL,
} from "./site.tsx"
import { localePath, siteTranslator } from "./languages.ts"
import { SiteLanguage } from "./use-site.tsx"
import {
  createSubscriptionConfirmHandlers,
  createUnsubscribeHandlers,
  NO_REFERRER,
  type TokenPageFrame,
} from "./token-pages.tsx"
import { define, isPageView, type State } from "./utils.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"

/** The pages a mailed link opens: no search engine lists them. */
function tokenPageHead(t: Translator<string>): SitePageHead {
  return {
    title: t.t(`NewsletterPage.title`),
    description: t.t(`NewsletterPage.description`, { site: SITE_NAME }),
    noindex: true,
    og: `subscribe`,
  }
}

/** The query a taken subscribe request redirects to, so a reload does not send it again. */
const SENT_QUERY = "?state=sent"

/** A field only this page's form sends, beside the widget: the footer's form has no widget. */
const BOT_CHECK_SHOWN = "bot-check-shown"

/** A field only a browser with JavaScript off sends: it sits inside this page's `<noscript>`. */
const BOT_CHECK_NO_JS = "bot-check-no-js"

/** The function `static/bot-check.js` defines, which the hand-off page's widget calls. */
const BOT_CHECK_CALLBACK = "sendAfterBotCheck"

/** The subscribe page's title and description in the language of `t`. */
export function subscribeHead(t: Translator<string>): SitePageHead {
  return {
    title: t.t(`NewsletterPage.subscribeTitle`, { site: SITE_NAME }),
    // Seed's own site: see docs/start-a-product.md
    description: t.t(`NewsletterPage.subscribeDescription`, { site: SITE_NAME }),
    og: `subscribe`,
  }
}

/** The subscribe page's head in English, for the page list (`pages.ts`). */
export const SUBSCRIBE_HEAD: SitePageHead = subscribeHead(siteEnglishText())

/** The day the subscribe page's content last changed: the sitemap's `lastmod`. Change it with it. */
export const SUBSCRIBE_UPDATED = `2026-10-30`

/** The translator and the addresses of the request's language. */
function speech(ctx: Context<State>) {
  const t = siteTranslator(ctx.state.language)
  return { t, href: (path: string) => localePath(ctx.state.language, path) }
}

/**
 * `GET` shows the subscribe form; `POST` asks the API for a confirm link, in the page's language,
 * and 303s to this page, which then says the link is sent. A refusal is shown with the API's status and message, and the
 * address stays in the form; a refused form ticket is said in the page's language instead, with a
 * fresh ticket in the form. While subscriptions are off, neither shows a form. A client that is no
 * browser, such as a crawler, has no ticket and gets the page's text without the form. With the bot check
 * on, a post without its field (the footer's form) shows this page's form, address filled in, which
 * `static/bot-check.js` sends once the check passes; the same post from this page's form means
 * Cloudflare's script did not load, and the page says so, unless the browser has JavaScript off:
 * then the page's no-JavaScript notice is the one message.
 */
export const subscribeHandlers = define.handlers({
  GET(ctx) {
    const sent = ctx.url.searchParams.get("state") === "sent"
    const ticket = ctx.state.formTicket
    if (!ctx.state.newsletter) return renderOff(ctx, FORM_ACTIONS.subscribe, subscribeHead)
    if (!sent && !ticket) {
      return isPageView(ctx.req)
        ? renderOff(ctx, FORM_ACTIONS.subscribe, subscribeHead)
        : renderWithoutForm(ctx)
    }
    return renderSubscribe(ctx, { email: "", sent, error: null, status: 200, ticket })
  },
  async POST(ctx) {
    if (!ctx.state.newsletter) return renderOff(ctx, FORM_ACTIONS.subscribe, subscribeHead)
    const { t, href } = speech(ctx)
    const form = await readFormBody(ctx.req, FORM_LIMITS)
    const body = API_BODIES.subscribe(form)
    // No token: Cloudflare's script, which adds the field, never ran on this page's form. The
    // footer's form has no widget: its address moves into this page's form, which has one, and the
    // page says it sends the form by itself.
    if (ctx.state.botCheckSiteKey && !(BOT_CHECK_FIELD in body)) {
      const widgetFailed = form.has(BOT_CHECK_SHOWN)
      return renderSubscribe(ctx, {
        email: body.email,
        // The footer's ticket, older than this page: `static/bot-check.js` counts on that.
        ticket: body.ticket,
        sent: false,
        error: null,
        ...(widgetFailed
          ? form.has(BOT_CHECK_NO_JS)
            ? { noScript: true, status: 400 }
            : { botCheckError: t.t(`Turnstile.loadError`), status: 400 }
          : { handoff: true, status: 200 }),
      })
    }
    const answer = await ctx.state.api.call("POST", "/api/subscribers", body)
    if (answer.status === 202) {
      return ctx.redirect(`${href(FORM_ACTIONS.subscribe)}${SENT_QUERY}`, 303)
    }
    const refusal = readApiError(answer.body)
    const ticketRefused = refusal?.reason === `SUBSCRIBE_TICKET_REFUSED`
    // The posted ticket, already aged, so a retry right away still counts as a person's. A
    // refused one may be expired: the form gets a fresh one.
    const ticket = ticketRefused ? await formTicket(ctx.state.api) : body.ticket
    if (ticketRefused && !ticket) return renderOff(ctx, FORM_ACTIONS.subscribe, subscribeHead)
    const message = ticketRefused
      ? t.t(`SubscribeForm.ticketRefused`)
      : errorMessage(answer, t.t(SUBSCRIBE_FAILURES.subscribe))
    // A refused token is the widget's problem, not the address's: it shows under the widget.
    const tokenRefused = Boolean(refusal?.fields?.[BOT_CHECK_FIELD])
    return renderSubscribe(ctx, {
      email: body.email,
      ticket,
      sent: false,
      error: tokenRefused ? null : message,
      // The catalog's sentence: the API's message is English whatever the page's language.
      botCheckError: tokenRefused ? t.t(`SubscribeForm.botCheckRefused`) : undefined,
      status: answer.status,
      retryAfter: answer.retryAfter,
    })
  },
})

interface PageStatus {
  status: number
  retryAfter?: string
}

function headersOf(page: PageStatus): Record<string, string> {
  return page.retryAfter ? { "retry-after": page.retryAfter } : {}
}

/**
 * The band every newsletter page sits in: the hero's glow behind a centred column. `wide` gives the
 * subscribe page room for its introduction beside the form.
 */
function NewsletterBand(
  { wide = false, children }: { wide?: boolean; children: ComponentChildren },
): JSX.Element {
  return (
    <div class="site-glow">
      <div
        class={`mx-auto flex w-full flex-col gap-8 px-4 py-12 sm:px-6 lg:px-8 lg:py-16 ${
          wide ? "max-w-6xl" : "max-w-md"
        }`}
      >
        {children}
      </div>
    </div>
  )
}

function renderSubscribe(
  ctx: Context<State>,
  page: PageStatus & {
    email: string
    sent: boolean
    error: string | null
    ticket?: string
    /**
     * The footer's post came without the bot check: the page asks for it, takes focus, and sends
     * the form once the check passes. The first form's press already counted the sign-up, so this
     * render's form sends no analytics event.
     */
    handoff?: boolean
    /** The bot check's token was refused, or its script did not load: shown under the widget. */
    botCheckError?: string
    /** The post came from a browser with JavaScript off: its notice takes focus, the only message. */
    noScript?: boolean
  },
): Response | Promise<Response> {
  const { t, href } = speech(ctx)
  return ctx.render(
    <SiteLanguage language={ctx.state.language}>
      <SiteFrame
        state={ctx.state}
        path={FORM_ACTIONS.subscribe}
        head={subscribeHead(t)}
        footerNewsletter={false}
      >
        <NewsletterBand wide>
          <div class="grid items-start gap-8 lg:grid-cols-2 lg:gap-16">
            <NewsletterAbout t={t} />
            <div data-analytics-submit={page.handoff ? undefined : "newsletter-subscribe"}>
              <SubscribeForm
                email={page.email}
                onEmailChange={() => {}}
                list={DEFAULT_SUBSCRIBER_LIST}
                sent={page.sent}
                error={page.error}
                pending={false}
                localize={href}
                language={ctx.state.language}
                ticket={page.ticket}
                botCheck={ctx.state.botCheckSiteKey && (
                  <div class="group flex flex-col gap-2">
                    {page.handoff && (
                      <p
                        class="text-sm font-medium outline-none"
                        tabIndex={-1}
                        autofocus
                        data-e2e="subscribe-bot-check-handoff"
                      >
                        {t.t(`SubscribeForm.botCheckHandoff`)}
                      </p>
                    )}
                    <input type="hidden" name={BOT_CHECK_SHOWN} value="1" />
                    {/* Neither async nor defer: it runs before Cloudflare's script can call it. */}
                    {page.handoff && <script src="/bot-check.js"></script>}
                    {/* Without JavaScript the noscript line below is the only message. */}
                    <div class="noscript:[&_[role=alert]]:hidden">
                      {turnstileField(ctx.state.botCheckSiteKey, {
                        action: BOT_CHECK_ACTIONS.subscribe,
                        language: ctx.state.language,
                        label: t.t(`Turnstile.label`),
                        callback: page.handoff ? BOT_CHECK_CALLBACK : undefined,
                        // Empty where this page draws its own line, so no message shows twice.
                        loadError: page.noScript || page.botCheckError
                          ? ``
                          : t.t(`Turnstile.loadError`),
                      })}
                    </div>
                    {page.botCheckError && (
                      // Under the widget, and focused: the page loads again with nothing else
                      // focused, so a screen reader starts here. It hides once the widget's field
                      // holds a fresh token, and keeps its space so the button does not move.
                      <p
                        role="alert"
                        class="text-sm text-danger outline-none group-has-[[name=cf-turnstile-response][value]:not([value=''])]:invisible"
                        tabIndex={-1}
                        autofocus
                        data-e2e="subscribe-bot-check-error"
                      >
                        {page.botCheckError}
                      </p>
                    )}
                    <noscript>
                      <input type="hidden" name={BOT_CHECK_NO_JS} value="1" />
                      <p
                        class={`text-sm text-danger${page.noScript ? " outline-none" : ""}`}
                        role={page.noScript ? "alert" : undefined}
                        tabIndex={page.noScript ? -1 : undefined}
                        autofocus={page.noScript}
                        data-e2e="subscribe-bot-check-noscript"
                      >
                        {t.t(`SubscribeForm.botCheckNoScript`)}
                      </p>
                    </noscript>
                  </div>
                )}
              />
            </div>
            {page.sent && <AnalyticsView name="newsletter-sent" />}
          </div>
        </NewsletterBand>
      </SiteFrame>
    </SiteLanguage>,
    { status: page.status, headers: headersOf(page) },
  )
}

/** What the newsletter promises, by catalog key. */
const NEWSLETTER_PROMISES = [
  `NewsletterPage.promiseConfirm`,
  `NewsletterPage.promiseUnsubscribe`,
  `NewsletterPage.promisePrivate`,
] as const

/** What the newsletter is and what it promises. */
function NewsletterAbout({ t }: { t: Translator<string> }) {
  return (
    <section class="flex flex-col gap-4" aria-label={t.t(`NewsletterPage.about`)}>
      <BrandMark Icon={SITE_ICON} name={SITE_NAME} />
      <p class="text-2xl font-semibold tracking-tight text-balance">
        {t.t(`NewsletterPage.heading`, { site: SITE_NAME })}
      </p>
      {/* Seed's own site: see docs/start-a-product.md */}
      <p class="text-lg text-muted text-pretty">{t.t(`NewsletterPage.lead`)}</p>
      <ul class="flex flex-col gap-2">
        {NEWSLETTER_PROMISES.map((promise) => (
          <li key={promise} class="flex items-start gap-2">
            <IconCheck class="mt-1 size-4 shrink-0 text-primary" />
            <span class="text-pretty">{t.t(promise)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The other ways to follow the project, where the page has no form to offer. */
function FollowElsewhere({ ctx, secondary }: { ctx: Context<State>; secondary?: boolean }) {
  const spa = spaLinks(ctx.state)
  const { t } = speech(ctx)
  return (
    <>
      {/* Seed's own site: see docs/start-a-product.md */}
      <p class="text-muted text-pretty">
        {t.t(`NewsletterOff.lead`, { site: SITE_NAME })}
      </p>
      <div class="flex flex-col gap-4 sm:flex-row">
        {/* Seed's own site: see docs/start-a-product.md */}
        <Button
          href={`${REPOSITORY_URL}/releases`}
          data-e2e="newsletter-off-releases"
          variant={secondary ? `outline` : `primary`}
        >
          <IconGitHub class="size-5" /> {t.t(`NewsletterOff.releases`)}
        </Button>
        {spa.try && (
          <Button href={spa.try} rel={TRY_REL} variant="outline">
            {t.t(TRY_ENTRY.label)}
          </Button>
        )}
      </div>
    </>
  )
}

/**
 * The page for a client that is no browser opening it (a crawler, a link checker): it gets no form
 * ticket, so it reads the page's text without the form.
 */
function renderWithoutForm(ctx: Context<State>): Response | Promise<Response> {
  const { t } = speech(ctx)
  return ctx.render(
    <SiteLanguage language={ctx.state.language}>
      <SiteFrame state={ctx.state} path={FORM_ACTIONS.subscribe} head={subscribeHead(t)}>
        <NewsletterBand>
          <div class="flex flex-col gap-6">
            <h1 class="text-3xl font-semibold tracking-tight">
              {t.t(`NewsletterOff.title`, { site: SITE_NAME })}
            </h1>
            <NewsletterAbout t={t} />
            <FollowElsewhere ctx={ctx} />
          </div>
        </NewsletterBand>
      </SiteFrame>
    </SiteLanguage>,
    { headers: NO_REFERRER },
  )
}

/**
 * Shown when the newsletter is off or the signup form could not get a ticket:
 * status 503 as the API's own, and no form, but the other ways to follow the project, so the page
 * does not end the visit.
 */
function renderOff(
  ctx: Context<State>,
  path: string,
  head: (t: Translator<string>) => SitePageHead,
  init: ResponseInit = { status: 503, headers: NO_REFERRER },
): Response | Promise<Response> {
  const { t, href } = speech(ctx)
  return ctx.render(
    <SiteLanguage language={ctx.state.language}>
      <SiteFrame state={ctx.state} path={path} head={{ ...head(t), noindex: true }}>
        <NewsletterBand>
          <div class="flex flex-col gap-6" data-e2e="newsletter-off">
            <h1 class="text-3xl font-semibold tracking-tight">
              {t.t(`NewsletterOff.title`, { site: SITE_NAME })}
            </h1>
            {ctx.state.newsletter
              ? (
                <>
                  <Notice>{t.t(`NewsletterOff.signupUnavailable`)}</Notice>
                  <Button href={href(path)} class="sm:self-start">{t.t(`ErrorPage.retry`)}</Button>
                </>
              )
              : (
                <Notice title={t.t(`NewsletterOff.noticeTitle`)}>
                  {t.t(`NewsletterOff.notice`)}
                </Notice>
              )}
            <FollowElsewhere ctx={ctx} secondary={ctx.state.newsletter} />
          </div>
        </NewsletterBand>
      </SiteFrame>
    </SiteLanguage>,
    init,
  )
}

/** Seed's own site draws the token pages in its frame, in the request's language. */
const SITE_TOKEN_FRAME: TokenPageFrame = {
  screen: (ctx) => ({ localize: speech(ctx).href, language: ctx.state.language }),
  render(ctx, page, init) {
    const { t } = speech(ctx)
    return ctx.render(
      <SiteLanguage language={ctx.state.language}>
        <SiteFrame state={ctx.state} path={page.path} head={tokenPageHead(t)}>
          <NewsletterBand>
            {page.screen}
            {page.state === "done" && <AnalyticsView name={DONE_VIEWS[page.kind]} />}
          </NewsletterBand>
        </SiteFrame>
      </SiteLanguage>,
      init,
    )
  },
  off: (ctx, page, init) => renderOff(ctx, page.path, tokenPageHead, init),
}

/** The Umami event a finished token step sends by being shown. */
const DONE_VIEWS = {
  confirm: "newsletter-confirmed",
  unsubscribe: "newsletter-unsubscribed",
} as const

/** The confirm page of Seed's own site: {@link createSubscriptionConfirmHandlers}. */
export const subscriptionConfirmHandlers = createSubscriptionConfirmHandlers(SITE_TOKEN_FRAME)

/** The unsubscribe page of Seed's own site: {@link createUnsubscribeHandlers}. */
export const unsubscribeHandlers = createUnsubscribeHandlers(SITE_TOKEN_FRAME)

/**
 * Marks a page that sends an Umami event by being shown (`/analytics.js`, `docs/analytics.md`):
 * a finished newsletter step, which no click on this website causes.
 */
function AnalyticsView({ name }: { name: string }): JSX.Element {
  return <span hidden data-analytics-view={name} />
}
