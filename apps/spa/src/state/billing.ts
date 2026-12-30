import { signal } from "@preact/signals"
import type { ApiResult } from "@spy4x/platform/api"
import {
  BillingPeriod,
  type GroupBilling,
  type PersonTrial,
  providerPageUrl,
  readGroupBilling,
  readPersonTrial,
} from "@domain/billing"
import { apiFetch } from "./api.ts"
import { type LocalReads, localReads, noLocalReads } from "../modules.ts"
import { READ_KEYS } from "./read-keys.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { BILLING_MESSAGES } from "@ui/billing/billing-screen.tsx"
import type { ErrorAnswer, Message } from "@ui/shell/message.ts"

/** `apiFetch`, or a test's stand-in for it. */
export type BillingFetch = <T>(url: string, init?: RequestInit) => Promise<ApiResult<T>>

const {
  offline: OFFLINE,
  unreadable: UNREADABLE,
  unsafePage: UNSAFE_PAGE,
  checkoutUnreachable: CHECKOUT_UNREACHABLE,
  portalUnreachable: PORTAL_UNREACHABLE,
} = BILLING_MESSAGES

function billingPath(groupId: string, action = ""): string {
  return `/api/groups/${encodeURIComponent(groupId)}/billing${action}`
}

/**
 * The group's billing as the server has it now, or `null` when it cannot be read. For a question a
 * copy could answer wrongly, such as whether one more note fits: nothing is kept on the device.
 */
export async function readBillingNow(
  groupId: string,
  fetch: BillingFetch = apiFetch,
): Promise<GroupBilling | null> {
  try {
    const result = await fetch<{ billing: unknown }>(billingPath(groupId))
    return result.ok ? readGroupBilling(result.data.billing) : null
  } catch (_unreachable) {
    return null
  }
}

/**
 * One group's plan and purchases, and the three ways its owner changes them: the provider's
 * checkout, its portal and a one-time purchase. All leave the app for the provider's page; the plan
 * or the purchases change when the provider's webhook arrives, and the page reads them again when
 * the group's change sequence moves.
 *
 * `leave` opens the provider's page; tests pass a stand-in for `location.assign`. The plan last
 * read is kept on the device (`device`) and shown when the server is unreachable; checkout and the
 * portal need the server.
 *
 * `page` is where the browser says the page came back from its back-forward cache (`pageshow`,
 * `persisted`): the person pressed Back on the provider's page, so the buttons are freed again.
 */
export function createBillingStore(
  fetch: BillingFetch = apiFetch,
  leave: (url: string) => void = (url) => globalThis.location.assign(url),
  device: LocalReads = noLocalReads,
  page: EventTarget = globalThis,
) {
  /**
   * The billing of the group last read, with its id, so another group's page shows none of it.
   * `stale` while it is only the device's copy and the server has not answered.
   */
  const current = signal<{ groupId: string; billing: GroupBilling; stale?: boolean } | null>(null)
  /** The group whose last checkout found no founding place; `id` is new on every refusal. */
  const soldOut = signal<{ groupId: string; id: number } | null>(null)
  /**
   * Why the last read or the last checkout or portal failed, with the group it was for. `id` is new
   * on every failure, so a screen moves focus to the message even when the text repeats.
   */
  const error = signal<{ groupId: string; message: Message; id: number } | null>(null)
  let refusals = 0
  /** A checkout, portal or purchase call is in flight. */
  const pending = signal(false)
  /** The product the purchase in flight is for, so only its button shows that Stripe is opening. */
  const buying = signal<string | null>(null)
  page.addEventListener(`pageshow`, (event) => {
    if (!(event as PageTransitionEvent).persisted) return
    pending.value = false
    buying.value = null
  })

  /** Counts reads: only the latest one writes, so a slow answer for a group left is dropped. */
  let loads = 0

  // An offline copy saved before one-time purchases has neither list.
  function withPurchases(billing: GroupBilling): GroupBilling {
    const { products = [], purchases = [] } = billing
    return { ...billing, products, purchases }
  }

  /** A founding offer only the server may state, so an old copy of one is dropped. */
  function withoutOffer(billing: GroupBilling): GroupBilling {
    return { ...billing, foundingOffer: null }
  }

  function dropOffer(groupId: string): void {
    const shown = current.value
    if (shown?.groupId !== groupId) return
    current.value = { groupId, billing: withoutOffer(shown.billing), stale: false }
  }

  async function load(groupId: string): Promise<void> {
    const mine = ++loads
    try {
      const { value: billing, fresh } = await device.through(
        READ_KEYS.billing(groupId),
        async () => {
          const result = await fetch<{ billing: unknown }>(billingPath(groupId))
          if (!result.ok) {
            throw new ReadRefused(result.error, result.status, result.error.reason)
          }
          const billing = readGroupBilling(result.data.billing)
          if (!billing) throw new ReadRefused(UNREADABLE, result.status)
          return billing
        },
        (copy) => {
          if (mine !== loads || (copy && current.value?.groupId === groupId)) return false
          current.value = copy ? { groupId, billing: withPurchases(copy.value), stale: true } : null
        },
      )
      if (mine !== loads) return
      const read = withPurchases(billing)
      current.value = { groupId, billing: fresh ? read : withoutOffer(read), stale: false }
      if (error.value?.groupId === groupId) error.value = null
    } catch (cause) {
      if (mine !== loads) return
      const message: Message = cause instanceof ReadRefused
        ? typeof cause.failure === `string`
          ? cause.failure === UNREADABLE ? { key: UNREADABLE } : { text: cause.failure }
          : { error: cause.failure as ErrorAnswer }
        : { key: OFFLINE }
      error.value = { groupId, message, id: ++refusals }
    }
  }

  /** Asks the API for the provider's page; `unreachable` is said when the call never arrives. */
  async function open(
    groupId: string,
    action: string,
    unreachable: string,
    body?: unknown,
    beforeLeave?: () => void,
  ): Promise<void> {
    if (pending.value) return
    pending.value = true
    error.value = null
    soldOut.value = null
    // Once the provider's page is opening, the buttons stay disabled until the page is left;
    // a back-forward restore frees them.
    let leaving = false
    try {
      const result = await fetch<{ url: string }>(billingPath(groupId, action), {
        method: "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (!result.ok) {
        if (result.error.reason === `FOUNDING_SOLD_OUT`) {
          // The screen says what happened and offers the regular price; the person decides.
          dropOffer(groupId)
          soldOut.value = { groupId, id: ++refusals }
          void load(groupId)
          return
        }
        error.value = { groupId, message: { error: result.error }, id: ++refusals }
        return
      }
      const url = providerPageUrl(result.data.url)
      if (!url) {
        error.value = { groupId, message: { key: UNSAFE_PAGE }, id: ++refusals }
        return
      }
      beforeLeave?.()
      leaving = true
      leave(url)
    } catch (_unreachable) {
      error.value = { groupId, message: { key: unreachable }, id: ++refusals }
    } finally {
      if (!leaving) pending.value = false
    }
  }

  /**
   * Opens the provider's checkout for `planId`, billed per `period`. The period is always sent, so
   * a plan sold both ways never leaves the provider to guess. `founding` is sent only when the
   * founding price was on screen, so the server refuses rather than charge the regular one.
   */
  function checkout(
    groupId: string,
    planId: string,
    period: BillingPeriod = BillingPeriod.Monthly,
    founding = false,
    beforeLeave?: () => void,
  ): Promise<void> {
    const body = { planId, period, ...(founding && { founding }) }
    return open(groupId, "/checkout", CHECKOUT_UNREACHABLE, body, beforeLeave)
  }

  /** The person left the tab: coming back shows no old refusal. */
  function dismissSoldOut(): void {
    soldOut.value = null
  }

  /** Opens the provider's portal, where the owner changes the card or plan, or cancels. */
  function portal(groupId: string): Promise<void> {
    return open(groupId, "/portal", PORTAL_UNREACHABLE)
  }

  /** Opens the provider's checkout for one of `productId`, paid once. */
  async function purchase(
    groupId: string,
    productId: string,
    beforeLeave?: () => void,
  ): Promise<void> {
    if (pending.value) return
    buying.value = productId
    await open(groupId, "/purchase", CHECKOUT_UNREACHABLE, { productId }, beforeLeave)
    if (!pending.value) buying.value = null
  }

  /** The person's own trial, for the create-group page; `null` until read or when unreadable. */
  const trial = signal<PersonTrial | null>(null)

  /** Reads the person's trial. A failure leaves `trial` empty: the page then says nothing of it. */
  async function loadTrial(): Promise<void> {
    try {
      const result = await fetch<{ trial: unknown }>(`/api/billing/trial`)
      trial.value = result.ok ? readPersonTrial(result.data.trial) : null
    } catch (_unreachable) {
      trial.value = null
    }
  }

  function reset(): void {
    current.value = null
    soldOut.value = null
    error.value = null
    pending.value = false
    buying.value = null
    trial.value = null
  }

  return {
    current,
    error,
    soldOut,
    dismissSoldOut,
    pending,
    buying,
    trial,
    load,
    loadTrial,
    checkout,
    portal,
    purchase,
    reset,
  }
}

/** The app's billing store. */
export const billingStore = createBillingStore(apiFetch, undefined, localReads)

/**
 * The billing `usePlanRefusals` reads for the selected group. A store holds one group, so sharing
 * {@link billingStore} would blank the page of another group. Both keep one device copy per group.
 */
export const refusalsBillingStore = createBillingStore(apiFetch, undefined, localReads)
