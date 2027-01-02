import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { type AdminBillingDetail, BillingPeriod, BillingStatus, PRO_PLAN_ID } from "@domain/billing"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { type BillingClock, createBillingState } from "./state.ts"

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`

function detail(updatedAt: string, overrides: Partial<AdminBillingDetail[`customer`]> = {}) {
  return {
    customer: {
      groupId: GROUP_ID,
      groupName: `Acme`,
      groupDeletedAt: null,
      owner: { id: 7, name: `Ada`, email: `ada@example.com` },
      planId: PRO_PLAN_ID,
      status: BillingStatus.Active,
      quantity: 4,
      currentPeriodEnd: `2026-11-12T12:00:00.000Z`,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      trialEnd: null,
      pastDueSince: null,
      everActive: true,
      hasPaid: true,
      handedOver: false,
      founding: false,
      previousOwner: null,
      period: BillingPeriod.Monthly,
      updatedAt,
      ...overrides,
    },
    customerSince: null,
    providerUrl: null,
    history: [],
    operatorIsMember: false,
    graceDays: 7,
    gift: null,
    purchases: [],
    referrals: { referredBy: null, referrals: [] },
  } satisfies AdminBillingDetail
}

const BEFORE = `2026-10-17T10:00:00.000Z`
const AFTER = `2026-10-17T10:00:30.000Z`

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, message: string, reason?: string) =>
  ({ ok: false, status, error: { message, reason } }) as AdminApiResult<T>

type Answer = (path: string, init?: RequestInit) => AdminApiResult<unknown> | undefined

/** A `request` that answers from `answer` (or the stored customer) and records each call. */
function fakeRequest(answer: Answer = () => undefined) {
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = []
  const request = ((path: string, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? `GET`,
      path,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    })
    const fallback = path.endsWith(`/payment`)
      ? ok({ payment: null })
      : init?.method === `POST`
      ? ok({ detail: detail(BEFORE) })
      : ok(detail(BEFORE))
    return Promise.resolve(answer(path, init) ?? fallback)
  }) as AdminFetch
  return { request, calls }
}

/** A clock whose sleep returns at once and moves time on by what it slept. */
function fakeClock(): BillingClock & { slept: number } {
  const clock = {
    slept: 0,
    now: () => clock.slept,
    sleep: (ms: number) => {
      clock.slept += ms
      return Promise.resolve()
    },
  }
  return clock
}

async function opened(answer?: Answer, clock = fakeClock()) {
  const fake = fakeRequest(answer)
  const state = createBillingState(fake.request, createToastStore(), clock)
  await state.loadCustomer(GROUP_ID)
  return { ...fake, state, clock }
}

it(`reads the customer list with the search, status chip and page in the query`, async () => {
  const { request, calls } = fakeRequest()
  const state = createBillingState(request, createToastStore(), fakeClock())
  await state.loadList({ query: `acme`, status: `trial`, page: 2 })
  expect(calls.map((call) => call.path)).toEqual([
    `/api/admin/billing/customers?q=acme&status=trial&page=2`,
  ])
})

it(`reads the groups that never paid a page at a time, the first page without a query`, async () => {
  const { request, calls } = fakeRequest()
  const state = createBillingState(request, createToastStore(), fakeClock())
  await state.loadNeverPaid(1)
  await state.loadNeverPaid(3)
  expect(calls.map((call) => call.path)).toEqual([
    `/api/admin/billing/never-paid`,
    `/api/admin/billing/never-paid?page=3`,
  ])
  expect(state.neverPaid.value.page).toBe(3)
  expect(state.neverPaid.value.pending).toBe(false)
})

it(`sends the key made when the dialog opened with every try, and a new one after reopening`, async () => {
  const { state, calls } = await opened((_path, init) =>
    init?.method === `POST`
      ? fail(502, `Stripe refused this: card. Nothing changed.`, `provider_refused`)
      : undefined
  )
  state.openDialog(`time`)
  await state.act({ kind: `time`, length: `1m`, note: `ticket 4411` })
  await state.act({ kind: `time`, length: `1m`, note: `ticket 4411` })
  state.closeDialog()
  state.openDialog(`time`)
  await state.act({ kind: `time`, length: `1m`, note: `` })

  const posts = calls.filter((call) => call.method === `POST`)
  expect(posts.map((call) => call.path)).toEqual(
    Array(3).fill(`/api/admin/billing/${GROUP_ID}/time`),
  )
  const [first, retry, reopened] = posts.map((call) => call.body!)
  expect(isUuid(String(first.idempotencyKey))).toBe(true)
  expect(retry.idempotencyKey).toBe(first.idempotencyKey)
  expect(reopened.idempotencyKey).not.toBe(first.idempotencyKey)
  expect(first).toEqual({ idempotencyKey: first.idempotencyKey, length: `1m`, note: `ticket 4411` })
  expect(reopened).toEqual({ idempotencyKey: reopened.idempotencyKey, length: `1m` })
})

it(`says the result of a refund that got no answer is unknown, never that nothing changed`, async () => {
  const { state } = await opened((_path, init) =>
    init?.method === `POST` ? fail(0, `Something went wrong. Try again.`) : undefined
  )
  state.openDialog(`refund`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })

  const { error, dialog } = state.dialog.value
  expect(dialog).toBe(`refund`)
  expect(error).toEqual({
    unknown: true,
    message: expect.stringContaining(`can't tell whether this went through`),
  })
  expect(error!.message).not.toContain(`Nothing changed`)
  expect(error!.message).toContain(`Check the customer in Stripe`)
})

it(`marks the API's unclear answer and plain 5xx errors as unknown, and plain refusals as refusals`, async () => {
  // Status below 500 proves the `result_unknown` reason alone marks the outcome unclear, rather
  // than falling through to the status >= 500 rule.
  let answer = fail(409, `Stripe did not answer clearly`, `result_unknown`)
  const { state } = await opened((_path, init) => init?.method === `POST` ? answer : undefined)
  state.openDialog(`refund`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })
  expect(state.dialog.value.error?.unknown).toBe(true)

  answer = fail(409, `Already refunded.`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })
  expect(state.dialog.value.error).toEqual({
    unknown: false,
    message: `Already refunded.`,
  })

  answer = fail(502, `Bad Gateway`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })
  expect(state.dialog.value.error).toEqual({ unknown: true, message: `Bad Gateway` })

  answer = fail(502, `Stripe refused this: no. Nothing changed.`, `provider_refused`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })
  expect(state.dialog.value.error).toEqual({
    unknown: false,
    message: `Stripe refused this: no. Nothing changed.`,
  })
})

it(`waits after a cancel until the stored subscription changes, then shows it`, async () => {
  let reads = 0
  const { state, calls } = await opened((path, init) => {
    if (init?.method === `POST` || path.endsWith(`/payment`)) return undefined
    reads++
    // The first read opens the page; the poll's second read sees the webhook's change.
    return reads >= 3 ? ok(detail(AFTER, { cancelAtPeriodEnd: true })) : ok(detail(BEFORE))
  })
  state.openDialog(`cancel`)
  await state.act({ kind: `cancel`, when: `period_end`, note: `` })

  expect(calls.filter((call) => call.method === `POST`)[0].body?.when).toBe(`period_end`)
  expect(state.dialog.value.dialog).toBe(null)
  expect(state.customer.value.waiting).toBe(null)
  expect(state.customer.value.detail?.customer.cancelAtPeriodEnd).toBe(true)
  expect(reads).toBe(3)
})

it(`points to Stripe after two minutes without the webhook`, async () => {
  const clock = fakeClock()
  const { state } = await opened(undefined, clock)
  state.openDialog(`undo`)
  await state.act({ kind: `undo`, note: `` })

  expect(state.customer.value.waiting).toEqual({ timedOut: true })
  expect(clock.slept).toBe(2 * 60 * 1000)
})

it(`reads the last payment again after a refund instead of waiting for a webhook`, async () => {
  const { state, calls } = await opened()
  state.openDialog(`refund`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })

  expect(calls.at(-1)?.path).toBe(`/api/admin/billing/${GROUP_ID}/payment`)
  expect(state.customer.value.waiting).toBe(null)
})

it(`keeps the group's name whole in the refund and free time toasts that name an amount or a date`, async () => {
  const toasts = createToastStore()
  const fake = fakeRequest((path, init) =>
    init?.method !== `POST`
      ? undefined
      : path.endsWith(`/refund`)
      ? ok({ detail: detail(BEFORE), refunded: { amount: 1200, currency: `usd` } })
      : ok({ detail: detail(AFTER), until: `2026-12-12T12:00:00.000Z` })
  )
  const state = createBillingState(fake.request, toasts, fakeClock())
  await state.loadCustomer(GROUP_ID)
  state.openDialog(`refund`)
  await state.act({ kind: `refund`, paymentId: `pi_1`, note: `` })
  state.openDialog(`time`)
  await state.act({ kind: `time`, length: `1m`, note: `` })

  const said = toasts.list.value.map((toast) => String(toast.body))
  expect(said).toHaveLength(2)
  for (const body of said) expect(body).toContain(`⁨Acme⁩`)
})

const OTHER_ID = `0199c3a0-0000-7000-8000-000000000002`
const other = detail(BEFORE, { groupId: OTHER_ID, groupName: `Globex` })
const CANCEL = { kind: `cancel`, when: `period_end`, note: `` } as const
const REFUND = { kind: `refund`, paymentId: `pi_1`, note: `` } as const
const TIME = { kind: `time`, length: `1m`, note: `` } as const

/** The first customer's page with an action on its way: `answer` lets that POST, or a later one, return. */
async function pendingAction(action: typeof CANCEL | typeof REFUND | typeof TIME) {
  const held: ((value: AdminApiResult<unknown>) => void)[] = []
  const answer = (value: AdminApiResult<unknown>, post = 0) => held[post](value)
  const { request, calls } = fakeRequest((path) =>
    path === `/api/admin/billing/${OTHER_ID}` ? ok(other) : undefined
  )
  const toasts = createToastStore()
  const clock = fakeClock()
  const state = createBillingState(
    ((path: string, init?: RequestInit) => {
      const now = request(path, init)
      return init?.method === `POST`
        ? new Promise<AdminApiResult<unknown>>((resolve) => held.push(resolve))
        : now
    }) as AdminFetch,
    toasts,
    clock,
  )
  await state.loadCustomer(GROUP_ID)
  state.openDialog(action.kind)
  const late = state.act(action)
  return { state, toasts, clock, calls, answer, late }
}

it(`closes the dialog of an action on its way when the page moves to another customer`, async () => {
  const { state, answer, late } = await pendingAction(REFUND)
  state.leaveDialog()
  await state.loadCustomer(OTHER_ID)
  expect(state.dialog.value.dialog).toBe(null)
  expect(state.dialog.value.pending).toBe(false)
  answer(ok({ detail: detail(BEFORE) }))
  await late
})

it(`shows no dialog and no toast when the action of a customer the page left fails`, async () => {
  const { state, toasts, answer, late } = await pendingAction(REFUND)
  state.leaveDialog()
  await state.loadCustomer(OTHER_ID)
  answer(fail(409, `Refused`))
  await late
  expect(state.dialog.value.dialog).toBe(null)
  expect(state.dialog.value.error).toBe(null)
  expect(toasts.list.value).toEqual([])
})

for (
  const [outcome, result] of [
    [`fails`, fail(409, `Refused`)],
    [`succeeds`, ok({ detail: detail(BEFORE) })],
  ] as const
) {
  it(`leaves the dialog opened on the next customer alone when the old action ${outcome}`, async () => {
    const { state, answer, late } = await pendingAction(REFUND)
    state.leaveDialog()
    await state.loadCustomer(OTHER_ID)
    state.openDialog(`time`)
    const next = state.dialog.value
    answer(result)
    await late
    expect(state.dialog.value).toBe(next)
  })
}

for (const action of [CANCEL, REFUND]) {
  it(`toasts a ${action.kind} that finishes after a switch and leaves the next customer alone`, async () => {
    const { state, toasts, clock, calls, answer, late } = await pendingAction(action)
    state.leaveDialog()
    await state.loadCustomer(OTHER_ID)
    const shown = state.customer.value
    const seen = calls.length
    answer(ok({ detail: detail(BEFORE) }))
    await late
    expect(toasts.list.value.map((toast) => String(toast.body))).toEqual([
      expect.stringContaining(`⁨Acme⁩`),
    ])
    expect(state.customer.value).toBe(shown)
    expect(calls.slice(seen)).toEqual([])
    expect(clock.slept).toBe(0)
  })
}

it(`never sends a dialog opened for one customer to another`, async () => {
  const { state, calls } = await opened((path, init) =>
    init?.method === `POST`
      ? fail(0, `Something went wrong. Try again.`)
      : path === `/api/admin/billing/${OTHER_ID}`
      ? ok(other)
      : undefined
  )
  state.openDialog(`refund`)
  await state.act(REFUND)
  await state.loadCustomer(OTHER_ID)
  await state.act(REFUND)
  expect(calls.filter((call) => call.method === `POST`).map((call) => call.path)).toEqual([
    `/api/admin/billing/${GROUP_ID}/refund`,
  ])
})

it(`shows the API's answer when the operator is back on the customer by the time it arrives`, async () => {
  const { state, answer, late } = await pendingAction(CANCEL)
  state.leaveDialog()
  await state.loadCustomer(OTHER_ID)
  await state.loadCustomer(GROUP_ID)
  const after = detail(AFTER, { cancelAtPeriodEnd: true })
  answer(ok({ detail: after }))
  await late
  expect(state.customer.value.detail).toEqual(after)
})

it(`refuses to close the dialog of an action that is on its way`, async () => {
  const { state, answer, late } = await pendingAction(REFUND)
  state.closeDialog()
  expect(state.dialog.value.dialog).toBe(`refund`)
  expect(state.dialog.value.pending).toBe(true)
  answer(ok({ detail: detail(BEFORE) }))
  await late
})

/** The idempotency key of each POST, in order. */
const sentKeys = (calls: { method: string; body: Record<string, unknown> | null }[]) =>
  calls.filter((call) => call.method === `POST`).map((call) => call.body?.idempotencyKey)

// Stripe can cache a 500 by key even when the action went through.
for (
  const [name, action, applied] of [
    [`completed refund`, REFUND, true],
    [`refund`, REFUND, false],
    [`immediate cancellation`, { ...CANCEL, when: `now` }, false],
    [`period-end cancellation`, CANCEL, false],
    [`undo cancellation`, { kind: `undo`, note: `` }, false],
  ] as const
) {
  it(`${name}: explains when to reopen after a cached Stripe 500`, async () => {
    let cachedKey: string | undefined
    let effects = 0
    const { state, calls } = await opened((_path, init) => {
      if (init?.method !== `POST`) return
      const { idempotencyKey } = JSON.parse(String(init.body))
      if (!cachedKey) {
        cachedKey = idempotencyKey
        if (applied) effects++
      }
      if (idempotencyKey === cachedKey) return fail(502, `Unclear`, `result_unknown`)
      effects++
      return ok({ detail: detail(AFTER) })
    })
    state.openDialog(action.kind)
    for (let attempt = 0; attempt < 2; attempt++) {
      await state.act(action)
      expect(state.dialog.value.error).toEqual({
        unknown: true,
        message:
          `Check the result in Stripe. Only if you confirm the action didn’t go through, close and reopen this dialog to try again.`,
      })
    }
    expect(sentKeys(calls)).toEqual([cachedKey, cachedKey])
    expect(effects).toBe(applied ? 1 : 0)
    if (applied) return

    state.closeDialog()
    state.openDialog(action.kind)
    await state.act(action)
    expect(sentKeys(calls)[2]).not.toBe(cachedKey)
    expect(effects).toBe(1)
    expect(state.dialog.value.dialog).toBe(null)
  })
}

it(`keeps the API message when the result of granting free time is unknown`, async () => {
  const { state } = await opened((_path, init) =>
    init?.method === `POST` ? fail(502, `Unclear`, `result_unknown`) : undefined
  )
  state.openDialog(`time`)
  await state.act(TIME)
  expect(state.dialog.value.error).toEqual({ unknown: true, message: `Unclear` })
})

it(`gives a cancel opened again after leaving a fresh key`, async () => {
  const { state, calls, answer, late } = await pendingAction(CANCEL)
  state.leaveDialog()
  state.openDialog(`cancel`)
  const again = state.act(CANCEL)
  const [first, second] = sentKeys(calls)
  expect(second).not.toBe(first)
  answer(ok({ detail: detail(AFTER) }))
  answer(ok({ detail: detail(AFTER) }), 1)
  await Promise.all([late, again])
})

it(`repeats the key of the same free time after leaving it, never for another length or customer`, async () => {
  const { state, calls, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  answer(fail(0, `Something went wrong. Try again.`))
  await late
  const send = async (groupId: string, length: `1m` | `7d`) => {
    await state.loadCustomer(groupId)
    state.openDialog(`time`)
    const sending = state.act({ ...TIME, length })
    state.leaveDialog()
    answer(fail(0, `Something went wrong. Try again.`), sentKeys(calls).length - 1)
    await sending
  }
  await send(OTHER_ID, `1m`)
  await send(GROUP_ID, `7d`)
  await send(GROUP_ID, `1m`)
  const [first, otherCustomer, otherLength, same] = sentKeys(calls)
  expect(new Set([first, otherCustomer, otherLength]).size).toBe(3)
  expect(same).toBe(first)
})

it(`keeps the key when a repeat is refused while the first free time is still on its way`, async () => {
  const { state, calls, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  state.openDialog(`time`)
  const refused = state.act(TIME)
  answer(fail(409, `Still running.`), 1)
  await refused
  expect(state.dialog.value.error?.message).toBe(`Still running.`)
  const again = state.act(TIME)
  const keys = sentKeys(calls)
  expect(keys).toEqual([keys[0], keys[0], keys[0]])
  answer(ok({ detail: detail(AFTER) }))
  answer(ok({ detail: detail(AFTER) }), 2)
  await Promise.all([late, again])
})

it(`closes a free time dialog opened again once the first went through, then sends a fresh key`, async () => {
  const { state, calls, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  state.openDialog(`time`)
  answer(ok({ detail: detail(AFTER) }))
  await late
  expect(state.dialog.value.dialog).toBe(null)
  state.openDialog(`time`)
  const next = state.act(TIME)
  const [first, second] = sentKeys(calls)
  expect(second).not.toBe(first)
  answer(ok({ detail: detail(AFTER) }), 1)
  await next
})

it(`leaves free time of another length on its way when the first went through`, async () => {
  const { state, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  state.openDialog(`time`)
  const other = state.act({ ...TIME, length: `7d` })
  const shown = state.dialog.value
  answer(ok({ detail: detail(AFTER) }))
  await late
  expect(state.dialog.value).toBe(shown)
  answer(ok({ detail: detail(AFTER) }), 1)
  await other
})

it(`leaves the failed free time of another length alone when the first went through`, async () => {
  const { state, calls, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  state.openDialog(`time`)
  const lost = state.act({ ...TIME, length: `7d` })
  answer(fail(0, `Something went wrong. Try again.`), 1)
  answer(ok({ detail: detail(AFTER) }))
  await Promise.all([lost, late])
  expect(state.dialog.value.error?.unknown).toBe(true)
  const retry = state.act({ ...TIME, length: `7d` })
  const [, other, retried] = sentKeys(calls)
  expect(retried).toBe(other)
  answer(ok({ detail: detail(AFTER) }), 2)
  await retry
})

it(`closes the refused repeat of free time once the first went through`, async () => {
  const { state, answer, late } = await pendingAction(TIME)
  state.leaveDialog()
  state.openDialog(`time`)
  const refused = state.act(TIME)
  answer(fail(409, `Still running.`), 1)
  await refused
  answer(ok({ detail: detail(AFTER) }))
  await late
  expect(state.dialog.value.dialog).toBe(null)
})
