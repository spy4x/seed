import { Hono } from "hono"
import type { Context } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import type { ErrorCode } from "@domain/errors"
import { validate } from "@spy4x/validation"
import { parseBareAddress } from "@spy4x/email/address"
import { readJsonBody } from "@spy4x/server/http/bounded-body"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import {
  confirmSubscription,
  type FlowDeps,
  previewConfirmation,
  previewUnsubscribe,
  type SubscriberLog,
  type SubscriberStore,
  TOKEN_PAGE_HEADERS,
  unsubscribe,
  UNSUBSCRIBE_FORM_MAX_BYTES,
  unsubscribeTokenFrom,
} from "@spy4x/server/subscribers"
import {
  isSubscriberList,
  SUBSCRIBER_TOKEN_MAX_LENGTH,
  type SubscriberList,
  type SubscriberTokenRefusal,
  subscribeSchema,
  subscriptionConfirmSchema,
} from "@domain/subscribers"
import { BOT_CHECK_ACTIONS, BOT_CHECK_FIELD, type Language } from "@domain/identity"
import type { TurnstileCheck } from "@spy4x/server/http/turnstile"
import {
  createFormTickets,
  createListCrypto,
  type FormTickets,
  isCurrentSubscriberToken,
  subscriberConfirmLink,
  subscriberPagesUrl,
  type SubscribersSetup,
  subscriberUnsubscribeLink,
} from "@server/subscribers/subscribers.ts"
import type { APIContext } from "../_types.ts"
import {
  SUBSCRIBE_MAILS_SITE_WIDE,
  type SubscriberRateLimits,
} from "../middlewares/subscriber-rate-limits.ts"
import { errorResponse, validationResponse } from "../services/error-response.ts"
import { botCheckRefusal } from "../services/bot-check.ts"
import { refuseWithoutToken } from "./token-api.ts"

/**
 * A subscribe body is an address, a list name, the form's ticket and the bot check's token (at
 * most 2,048 characters): 4 KiB holds any real one.
 */
export const SUBSCRIBE_MAX_BYTES = 4 * 1024

export const SUBSCRIBE_INVALID_ADDRESS = `Enter a valid e-mail address`
export const SUBSCRIBE_UNKNOWN_LIST = `There is no such mailing list`
export const SUBSCRIBERS_OFF = `Mail subscriptions are off`
const SUBSCRIBE_TICKET_REFUSED =
  `This form wasn't ready, so nothing was sent. Wait a few seconds, then try again.`

export interface SubscribersRouteDependencies {
  /**
   * `null` when `SUBSCRIBERS_SECRET` is not set in production: every route but `GET /` answers
   * 503.
   */
  setup: SubscribersSetup | null
  /**
   * The store of one list. Adding an address to it also queues the welcome mail, in `language`
   * (the confirming page's, `null`: the product's main one); the worker sends it.
   */
  store: (list: SubscriberList, language: Language | null) => SubscriberStore
  /** The app's own address, as `config.webAppUrl`. */
  webAppUrl: string
  rateLimits: SubscriberRateLimits
  /**
   * Queues the confirm mail in `language`, the asking page's (`null`: the product's main one); the
   * worker signs and sends it. The same writes for any address.
   */
  requestConfirmMail: (
    list: SubscriberList,
    email: string,
    language: Language | null,
  ) => Promise<void>
  /** Keeps `language`, the page's the address confirmed on, as the subscriber's. */
  rememberLanguage: (list: SubscriberList, email: string, language: Language) => Promise<void>
  /** Where the library's flows write; they redact every address first. */
  log: SubscriberLog
  /** Cloudflare Turnstile, asked before a confirm mail is queued (docs/bot-check.md). */
  botCheck: TurnstileCheck
  /** The clock of the form tickets, in Unix milliseconds. Injected by tests. */
  now?: () => number
}

/**
 * Mail subscriptions for visitors, at `/api/subscribers`:
 *
 * - `GET /` says whether subscriptions are on, as `{ enabled }`: the public website asks before it
 *   offers its form. It is the one route that answers when they are off.
 * - `GET /ticket` answers `{ ticket }`, uncached: the signed ticket a page puts in its subscribe
 *   form ({@link createFormTickets}).
 * - `POST /` takes `{ email, list, language?, ticket?, "hp-field" }`. It needs a ticket at least
 *   two seconds old, not expired and not used three times this hour; without one it answers 400
 *   with reason `SUBSCRIBE_TICKET_REFUSED`, whatever the address. With one it answers 202 for any
 *   valid address, listed, new, over its own limit or over the site's, with the same writes, so the
 *   answer tells nothing about the list. A body without the empty honeypot field gets the
 *   validation answer. Spending the site's last mail of the hour logs a warning.
 * - `GET /confirm` previews a confirm link; `POST /confirm` adds the address, and keeps the
 *   language of the page it was confirmed on (`{ list, token, language? }`) for its mails.
 * - `GET /unsubscribe` is the link in every mail: it redirects a person to the unsubscribe page,
 *   on the public website when that is deployed (`setup.siteUrl`), else in the app.
 * - `GET /unsubscribe/preview` says whom an unsubscribe link names, for that page.
 * - `POST /unsubscribe` removes the address: the target of a mail client's one-click POST (RFC
 *   8058), which carries no browser header, and of the page's form. Only a link it refuses spends
 *   the address's token budget, so a valid link is never refused by it.
 *
 * Every response to a token carries `Cache-Control: no-store`.
 */
export function createSubscribersRoute(deps: SubscribersRouteDependencies): Hono<APIContext> {
  const expectedOrigin = new URL(deps.webAppUrl).origin
  const sameOrigin = createSameOriginMutationGuard<APIContext>({
    expectedOrigin,
    requireSessionCookie: false,
  })
  // Only for the one-click route: its token is the proof, and a mail provider's POST carries
  // neither Origin nor Sec-Fetch-Site. A browser's cross-site POST carries Origin and is refused.
  const oneClick = createSameOriginMutationGuard<APIContext>({
    expectedOrigin,
    requireSessionCookie: false,
    allowHeaderless: true,
  })
  let tickets: Promise<FormTickets> | undefined
  /** The form tickets, made on first use: only routes behind the "off" check call it. */
  const formTickets = () => tickets ??= createFormTickets(deps.setup!, deps.now)
  const flows = new Map<SubscriberList, Promise<Omit<FlowDeps, `store` | `sendMail`>>>()
  /** The flows of `list`; a welcome mail they queue is written in `language`. */
  const flowsFor = async (
    setup: SubscribersSetup,
    list: SubscriberList,
    language: Language | null = null,
  ): Promise<FlowDeps> => {
    let found = flows.get(list)
    if (!found) {
      found = createListCrypto(setup, list).then((crypto) => ({
        crypto,
        links: {
          confirm: (token) =>
            subscriberConfirmLink(subscriberPagesUrl(setup, deps.webAppUrl), list, token),
          unsubscribe: (token) => subscriberUnsubscribeLink(deps.webAppUrl, list, token),
        },
        log: deps.log,
      }))
      flows.set(list, found)
    }
    return {
      ...await found,
      // Per call: the store queues the welcome in this language, with this request's trace.
      store: deps.store(list, language),
      // The welcome, the one mail these flows send, is already queued by the store's `add`.
      sendMail: () => Promise.resolve(),
    }
  }
  /** The list and token of a link's query, or `null` when either is missing or not ours. */
  const linkQuery = (c: Context<APIContext>) => {
    const list = c.req.query(`list`)
    const token = c.req.query(`token`)
    if (!isSubscriberList(list) || !token || token.length > SUBSCRIBER_TOKEN_MAX_LENGTH) return null
    return { list, token }
  }
  // Only the cache rule of TOKEN_PAGE_HEADERS: the app's own `Referrer-Policy: no-referrer` is
  // stricter than its `strict-origin`, and stays.
  const noStore = (c: Context<APIContext>) => {
    c.header(`Cache-Control`, TOKEN_PAGE_HEADERS[`Cache-Control`])
  }

  return new Hono<APIContext>()
    .get(`/`, (c) => {
      noStore(c)
      return c.json({ enabled: deps.setup !== null })
    })
    .use(`*`, async (c, next) => {
      if (!deps.setup) {
        return errorResponse(c, `internal`, { message: SUBSCRIBERS_OFF, status: 503 })
      }
      await next()
    })
    .post(`/`, sameOrigin, deps.rateLimits.subscribeByIp, async (c) => {
      const body = await readJsonBody(c, { maxBytes: SUBSCRIBE_MAX_BYTES })
      const checked = validate(subscribeSchema, body)
      if (checked.error) return validationResponse(c, checked.error.details)
      // Before any budget is spent, so a bot without a token cannot use up an inbox's share.
      const token = checked.data[BOT_CHECK_FIELD]
      const refusal = await botCheckRefusal(c, deps.botCheck, BOT_CHECK_ACTIONS.subscribe, token)
      if (refusal) return refusal
      const { list, language = null } = checked.data
      if (!isSubscriberList(list)) {
        return errorResponse(c, `bad_request`, { message: SUBSCRIBE_UNKNOWN_LIST })
      }
      const email = parseBareAddress(checked.data.email.trim())
      if (email === null) {
        return errorResponse(c, `bad_request`, { message: SUBSCRIBE_INVALID_ADDRESS })
      }
      // A post without a ticket from a page opened a moment ago, or with one used up, mails
      // nothing and spends no other budget, so a script that skips the page cannot use up the
      // site's share. The refusal depends on the ticket alone, so it says nothing about the list.
      const ticket = checked.data.ticket ?? ``
      const ticketWorks = ticket !== `` && await (await formTickets()).accepts(ticket) &&
        (await deps.rateLimits.mailByTicket(ticket)).allowed
      if (!ticketWorks) {
        return errorResponse(c, `bad_request`, {
          message: SUBSCRIBE_TICKET_REFUSED,
          reason: `SUBSCRIBE_TICKET_REFUSED`,
        })
      }
      // Spent for every address, listed or not. Over either budget, the answer is the same and
      // nothing is written, so an inbox gets at most a few confirm mails an hour, whoever asks, and
      // the whole site mails only so many strangers an hour, however many IPs ask.
      if (!(await deps.rateLimits.mailByRecipient(email)).allowed) return c.json({}, 202)
      const site = await deps.rateLimits.mailSiteWide()
      // Once per window: the request that spends the last slot, never the refused ones after it.
      if (site.allowed && site.remaining === 0) {
        deps.log.warn(
          `subscribers: the site-wide budget of ${SUBSCRIBE_MAILS_SITE_WIDE} confirm mails an ` +
            `hour is spent; subscribes get no mail until the hour ends`,
        )
      }
      if (site.allowed) await deps.requestConfirmMail(list, email, language)
      return c.json({}, 202)
    })
    .get(`/ticket`, async (c) => {
      noStore(c)
      return c.json({ ticket: await (await formTickets()).issue() })
    })
    .get(`/confirm`, deps.rateLimits.tokenByIp, async (c) => {
      noStore(c)
      const link = linkQuery(c)
      if (!link) return tokenRefusal(c, `invalid`)
      const preview = await previewConfirmation(link.token, await flowsFor(deps.setup!, link.list))
      // A preview that failed on our side keeps the 400 it always had.
      return preview.state === `confirm` ? c.json(preview) : tokenRefusal(c, preview.state, 400)
    })
    .post(`/confirm`, sameOrigin, deps.rateLimits.tokenByIp, async (c) => {
      noStore(c)
      const checked = validate(
        subscriptionConfirmSchema,
        await readJsonBody(c, { maxBytes: SUBSCRIBE_MAX_BYTES }),
      )
      if (checked.error || !isSubscriberList(checked.data.list)) {
        return tokenRefusal(c, `invalid`)
      }
      const { list, token, language = null } = checked.data
      const outcome = await confirmSubscription(token, await flowsFor(deps.setup!, list, language))
      if (outcome.state === `confirmed`) {
        if (language !== null) await deps.rememberLanguage(list, outcome.email, language)
        await outcome.mails
        return c.json({ state: `done` })
      }
      return tokenRefusal(c, outcome.state)
    })
    .get(`/unsubscribe`, (c) => {
      noStore(c)
      const link = linkQuery(c)
      const query = link ? `?${new URLSearchParams(link)}` : ``
      return c.redirect(
        `${subscriberPagesUrl(deps.setup!, deps.webAppUrl)}/unsubscribe${query}`,
        303,
      )
    })
    .get(`/unsubscribe/preview`, deps.rateLimits.tokenByIp, async (c) => {
      noStore(c)
      const link = linkQuery(c)
      if (!link || !isCurrentSubscriberToken(link.token)) {
        return tokenRefusal(c, `not-recognised`)
      }
      const preview = await previewUnsubscribe(link.token, await flowsFor(deps.setup!, link.list))
      return unsubscribeAnswer(c, preview)
    })
    .post(`/unsubscribe`, oneClick, async (c) => {
      noStore(c)
      // Only a link that does not work spends the address's budget, so a valid one always works.
      const refuse = () =>
        refuseWithoutToken(
          c,
          deps.rateLimits.tokenByIp,
          () => tokenRefusal(c, `not-recognised`),
        )
      const list = c.req.query(`list`)
      const token = await unsubscribeTokenFrom(c.req.raw, { maxBytes: UNSUBSCRIBE_FORM_MAX_BYTES })
      if (
        !isSubscriberList(list) || !token || token.length > SUBSCRIBER_TOKEN_MAX_LENGTH ||
        !isCurrentSubscriberToken(token)
      ) {
        return await refuse()
      }
      const outcome = await unsubscribe(token, await flowsFor(deps.setup!, list))
      return outcome.state === `not-recognised` ? await refuse() : unsubscribeAnswer(c, outcome)
    })
}

/** The status of each unsubscribe state; a preview's address goes back to the page that asked. */
function unsubscribeAnswer(
  c: Context<APIContext>,
  outcome:
    | { state: `confirm`; email: string }
    | { state: `done` | `not-recognised` | `error` }
    | { state: `limited`; retryAfterMs: number },
) {
  switch (outcome.state) {
    case `confirm`:
    case `done`:
      return c.json(outcome)
    case `limited`:
      c.header(`Retry-After`, String(Math.ceil(outcome.retryAfterMs / 1000)))
      return tokenRefusal(c, outcome.state)
    default:
      return tokenRefusal(c, outcome.state)
  }
}

/** How a token route answers each refused state: its code, status and English sentence. */
const TOKEN_REFUSALS: Record<
  SubscriberTokenRefusal | `error`,
  { code: ErrorCode; status: ContentfulStatusCode; message: string }
> = {
  invalid: { code: `bad_request`, status: 400, message: `This link is not valid.` },
  expired: { code: `bad_request`, status: 400, message: `This link has expired.` },
  "not-recognised": { code: `not_found`, status: 404, message: `This link is not recognised.` },
  limited: { code: `rate_limited`, status: 429, message: `Too many tries. Try again later.` },
  error: { code: `internal`, status: 500, message: `Request failed` },
}

/**
 * A token route's refusal: the error body with the state as its `reason`, which the confirm and
 * unsubscribe pages read. A failure on our side carries no reason.
 */
function tokenRefusal(
  c: Context<APIContext>,
  state: SubscriberTokenRefusal | `error`,
  status = TOKEN_REFUSALS[state].status,
): Response {
  const { code, message } = TOKEN_REFUSALS[state]
  return errorResponse(c, code, {
    message,
    status,
    ...(state === `error` ? {} : { reason: state }),
  })
}
