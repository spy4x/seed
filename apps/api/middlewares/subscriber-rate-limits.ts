import type { MiddlewareHandler } from "hono"
import {
  type Clock,
  createStoreLimiter,
  type RateLimitDecision,
  type RateLimitStore,
} from "@spy4x/platform/rate-limit"
import { createRateLimitMiddleware, serveRemoteAddr } from "@spy4x/platform/rate-limit/hono"
import { sha256Hex } from "@spy4x/platform/tokens"
import type { APIContext } from "../_types.ts"
import { userThenVisitor } from "@server/http/client-ip.ts"

/** Confirm mails one address may be sent per {@link SUBSCRIBE_RECIPIENT_WINDOW_MS}, from any IP. */
export const SUBSCRIBE_MAILS_PER_RECIPIENT = 3

/**
 * The window of {@link SUBSCRIBE_MAILS_PER_RECIPIENT}, {@link SUBSCRIBE_MAILS_SITE_WIDE} and
 * {@link SUBSCRIBE_MAILS_PER_TICKET}: one hour.
 */
export const SUBSCRIBE_RECIPIENT_WINDOW_MS = 60 * 60_000

/**
 * Confirm mails the whole site may send per {@link SUBSCRIBE_RECIPIENT_WINDOW_MS}, to any
 * addresses: what a bot that opens the form, waits for its ticket to age and passes the honeypot
 * can still make the site mail strangers. The API logs a warning when the last one is spent.
 */
export const SUBSCRIBE_MAILS_SITE_WIDE = 30

/** Confirm mails one form ticket may send per {@link SUBSCRIBE_RECIPIENT_WINDOW_MS}, from any IP. */
export const SUBSCRIBE_MAILS_PER_TICKET = 3

/** The limits of the subscriber routes, none of which knows a user. */
export interface SubscriberRateLimits {
  /** Subscribe requests per client IP: the strict auth budget's size and window, in its own store. */
  subscribeByIp: MiddlewareHandler<APIContext>
  /**
   * Opening and using a confirm or unsubscribe link, per client IP, in a budget of its own. An
   * unsubscribe POST spends it only for a link it refuses.
   */
  tokenByIp: MiddlewareHandler<APIContext>
  /**
   * Spends one of the address's {@link SUBSCRIBE_MAILS_PER_RECIPIENT} confirm mails, whatever the
   * IP, so many clients cannot flood one inbox. Keyed by {@link SubscriberRateLimitSettings.recipientKey}:
   * Valkey never holds an address.
   */
  mailByRecipient(email: string): Promise<RateLimitDecision>
  /**
   * Spends one of the site's {@link SUBSCRIBE_MAILS_SITE_WIDE} confirm mails, whatever the address
   * and the IP, so a flood of fresh addresses from fresh IPs still mails only so many strangers.
   */
  mailSiteWide(): Promise<RateLimitDecision>
  /**
   * Spends one of a form ticket's {@link SUBSCRIBE_MAILS_PER_TICKET} confirm mails, whatever the
   * IP, so one ticket scraped from a page cannot be replayed from many. Keyed by the ticket's
   * SHA-256: Valkey never holds a ticket.
   */
  mailByTicket(ticket: string): Promise<RateLimitDecision>
}

export interface SubscriberRateLimitSettings {
  windowMs: number
  strictLimit: number
  /** Builds the store of one limiter; `name` is its key prefix. See `AuthRateLimitSettings.store`. */
  store: (name: string) => RateLimitStore
  /** The budget key of an address: a keyed hash, so a key cannot be matched to a guessed address. */
  recipientKey: (email: string) => Promise<string>
  /** Injected by tests. */
  clock?: Clock
}

export function createSubscriberRateLimits(
  settings: SubscriberRateLimitSettings,
): SubscriberRateLimits {
  const { windowMs, clock, store } = settings
  const subscribe = createStoreLimiter(store(`ratelimit-subscribe`), {
    windowMs,
    limit: settings.strictLimit,
    clock,
  })
  const token = createStoreLimiter(store(`ratelimit-subscriber-token`), {
    windowMs,
    limit: settings.strictLimit,
    clock,
  })
  const recipient = createStoreLimiter(store(`ratelimit-subscribe-recipient`), {
    windowMs: SUBSCRIBE_RECIPIENT_WINDOW_MS,
    limit: SUBSCRIBE_MAILS_PER_RECIPIENT,
    clock,
  })
  const site = createStoreLimiter(store(`ratelimit-subscribe-site`), {
    windowMs: SUBSCRIBE_RECIPIENT_WINDOW_MS,
    limit: SUBSCRIBE_MAILS_SITE_WIDE,
    clock,
  })
  const ticket = createStoreLimiter(store(`ratelimit-subscribe-ticket`), {
    windowMs: SUBSCRIBE_RECIPIENT_WINDOW_MS,
    limit: SUBSCRIBE_MAILS_PER_TICKET,
    clock,
  })
  const byIp = userThenVisitor<APIContext>(() => undefined)
  return {
    subscribeByIp: createRateLimitMiddleware(subscribe, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byIp,
      keyPrefix: `subscribe:`,
    }),
    tokenByIp: createRateLimitMiddleware(token, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byIp,
      keyPrefix: `subscriber-token:`,
    }),
    mailByRecipient: async (email) =>
      await recipient.check(`subscribe-recipient:${await settings.recipientKey(email)}`),
    mailSiteWide: () => site.check(`subscribe-site`),
    mailByTicket: async (formTicket) =>
      await ticket.check(`subscribe-ticket:${await sha256Hex(formTicket)}`),
  }
}
