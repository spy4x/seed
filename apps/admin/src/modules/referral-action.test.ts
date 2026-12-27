/**
 * Refusing or revoking a referral from the group page's state and the customer page's state: what
 * is sent, how a retry and a double click behave, and what a late answer leaves alone.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { type AdminReferral, type AdminReferrals, ReferralStatus } from "@domain/billing"
import type { AdminApiResult, AdminFetch } from "../state.ts"
import { createBillingState } from "./billing/state.ts"
import { createGroupsState } from "./groups/state.ts"

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const OTHER_ID = `0199c3a0-0000-7000-8000-000000000002`
const REFERRAL_ID = `0199c3a0-0000-7000-8000-000000000003`

const before: AdminReferrals = { referredBy: null, referrals: [] }
const answered: AdminReferrals = {
  referredBy: null,
  referrals: [{ id: REFERRAL_ID, status: ReferralStatus.Refused } as AdminReferral],
}

const dialog = {
  kind: `referral`,
  action: `refuse`,
  referralId: REFERRAL_ID,
  group: `Globex`,
} as const
const nextDialog = { ...dialog, referralId: OTHER_ID }
const decision = { ...dialog, reason: `Same person` }

type Result = AdminApiResult<unknown>
const ok = (data: unknown): Result => ({ ok: true, status: 200, data })
const conflict: Result = {
  ok: false,
  status: 409,
  error: { message: `The referral changed. Reload the page.` },
} as Result

/** The two pages behind one shape: each reads its group's detail and acts through billing's route. */
const PAGES = {
  group(request: AdminFetch) {
    const toasts = createToastStore()
    const state = createGroupsState(request, toasts, () => {})
    return {
      toasts,
      load: (groupId: string) => state.loadGroup(groupId),
      open: (next: typeof nextDialog | typeof dialog) => state.openDialog(next),
      leave: () => state.leaveDialog(),
      act: () => state.act(decision),
      referrals: () => state.group.value.detail?.referrals,
      dialog: () => state.dialog.value.dialog,
      error: () => state.dialog.value.error,
      pending: () => state.dialog.value.pending,
    }
  },
  customer(request: AdminFetch) {
    const toasts = createToastStore()
    const state = createBillingState(request, toasts)
    return {
      toasts,
      load: (groupId: string) => state.loadCustomer(groupId),
      open: (next: typeof nextDialog | typeof dialog) => state.openDialog(next),
      leave: () => state.closeDialog(),
      act: () => state.act(decision),
      referrals: () => state.customer.value.detail?.referrals,
      dialog: () => state.dialog.value.dialog,
      error: () => state.dialog.value.error?.message ?? null,
      pending: () => state.dialog.value.pending,
    }
  },
}

for (const page of [`group`, `customer`] as const) {
  describe(`acting on a referral from the ${page} page`, () => {
    /** The page on `GROUP_ID` with the dialog open; each POST waits for its `answer`. */
    async function opened() {
      const answers: ((result: Result) => void)[] = []
      const posts: { path: string; body: Record<string, string> }[] = []
      /** What the page showed at each of its reads. */
      const reads: unknown[] = []
      const state = PAGES[page](
        ((path: string, init?: RequestInit) => {
          if (init?.method !== `POST`) {
            reads.push(state.referrals())
            return Promise.resolve(ok({ group: {}, customer: {}, members: [], referrals: before }))
          }
          posts.push({ path, body: JSON.parse(String(init.body)) })
          return new Promise<Result>((resolve) => answers.push(resolve))
        }) as AdminFetch,
      )
      await state.load(GROUP_ID)
      state.open(dialog)
      return { state, posts, reads, answers }
    }

    it(`sends a double click once, then shows the referrals the API answered`, async () => {
      const { state, posts, reads, answers } = await opened()
      const sent = state.act()
      await state.act()
      expect(state.pending()).toBe(true)
      expect(posts).toHaveLength(1)
      const [{ path, body }] = posts
      expect(path).toBe(`/api/admin/billing/${GROUP_ID}/referrals/${REFERRAL_ID}/refuse`)
      expect(isUuid(body.idempotencyKey)).toBe(true)
      expect(body).toEqual({ idempotencyKey: body.idempotencyKey, reason: `Same person` })

      const loads = reads.length
      answers[0](ok({ referrals: answered }))
      await sent
      // The customer page reads itself again for its history, with the answer already on it.
      if (page === `customer`) expect(reads.slice(loads)).toEqual([answered])
      else expect([reads.length, state.referrals()]).toEqual([loads, answered])
      expect(state.dialog()).toBe(null)
      expect(state.toasts.list.value.map((toast) => toast.body)).toEqual([
        `The referral with \u2068Globex\u2069 is refused.`,
      ])
    })

    it(`keeps the dialog open with the refusal, and sends the same key again`, async () => {
      const { state, posts, answers } = await opened()
      const first = state.act()
      answers[0](conflict)
      await first
      expect(state.dialog()).toEqual(dialog)
      expect(state.error()).toBe(`The referral changed. Reload the page.`)
      expect(state.pending()).toBe(false)

      const again = state.act()
      answers[1](ok({ referrals: answered }))
      await again
      expect(posts[1].body.idempotencyKey).toBe(posts[0].body.idempotencyKey)

      state.open(nextDialog)
      void state.act()
      expect(posts[2].body.idempotencyKey).not.toBe(posts[0].body.idempotencyKey)
    })

    it(`leaves another referral's dialog alone when its answer comes late`, async () => {
      for (const result of [ok({ referrals: answered }), conflict]) {
        const { state, answers } = await opened()
        const late = state.act()
        state.leave()
        state.open(nextDialog)
        answers[0](result)
        await late
        expect(state.dialog()).toEqual(nextDialog)
        expect(state.error()).toBe(null)
        expect(state.pending()).toBe(false)
      }
    })

    it(`leaves another group's page alone when its answer comes late`, async () => {
      const { state, reads, answers } = await opened()
      const late = state.act()
      state.leave()
      await state.load(OTHER_ID)
      const read = reads.length
      answers[0](ok({ referrals: answered }))
      await late
      expect(state.referrals()).toEqual(before)
      expect(reads).toHaveLength(read)
    })
  })
}
