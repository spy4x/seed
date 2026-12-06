/**
 * The referral link a signed-out visitor came from (`/r/<code>`), kept in `localStorage` until the
 * visitor signs up or signs in. Each sign-up request sends it (`referralField`), and the server
 * records the new first group as referred. A code is no secret: it only says who sent the visitor.
 *
 * @module
 */
import { isUuid } from "@spy4x/platform/universal/uuid"
import { browserStorage } from "@spy4x/platform/browser/storage"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"

/** How many days a kept code counts; an older one is dropped unsent. */
export const REFERRAL_DAYS = 30

const KEY = `referral`
const DAY_MS = 24 * 60 * 60 * 1000

/** The browser's storage; it never throws, and keeps the code for the page while it is blocked. */
const browserReferrals = browserStorage()

let storage: KeyValueStore | undefined

/** Where the code is kept. Tests pass their own; `undefined` means the browser's. */
export function useReferralStorage(store: KeyValueStore | undefined): void {
  storage = store
}

function kept(): KeyValueStore {
  return storage ?? browserReferrals
}

/** The referral link of `code` on the app at `origin`, which `/r/:code` answers. */
export function referralLink(origin: string, code: string): string {
  return `${origin}/r/${code}`
}

/** Keeps `code` with the time it came, replacing any earlier one. A code that is no UUID is not kept. */
export function keepReferral(code: string, now = Date.now(), store = kept()): void {
  if (isUuid(code)) store.setItem(KEY, JSON.stringify({ code, at: now }))
}

/** Drops the kept code: the visitor signed up or signed in. */
export function forgetReferral(store = kept()): void {
  store.removeItem(KEY)
}

/**
 * The `referral` field of a sign-up's body: the kept code while it is at most `REFERRAL_DAYS` old,
 * else none. An expired or unreadable entry is dropped.
 */
export function referralField(now = Date.now(), store = kept()): { referral?: string } {
  const stored = store.getItem(KEY)
  if (stored === null) return {}
  const entry = parsed(stored)
  if (entry && now - entry.at <= REFERRAL_DAYS * DAY_MS) return { referral: entry.code }
  forgetReferral(store)
  return {}
}

function parsed(stored: string): { code: string; at: number } | null {
  try {
    const value: unknown = JSON.parse(stored)
    if (typeof value !== `object` || value === null) return null
    const { code, at } = value as { code?: unknown; at?: unknown }
    return isUuid(code) && typeof at === `number` ? { code, at } : null
  } catch (_malformed) {
    return null
  }
}
