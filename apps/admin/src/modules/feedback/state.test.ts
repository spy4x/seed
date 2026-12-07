import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { AdminFeedbackItem, AdminFeedbackListResponse } from "@domain/feedback"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createFeedbackState } from "./state.ts"
import { feedbackHref, feedbackViewOf } from "./module.tsx"

const ok = <T>(data: T) => ({ ok: true, status: 200, data }) as AdminApiResult<T>
const fail = (status: number, message: string) =>
  ({ ok: false, status, error: { status, message } }) as AdminApiResult<never>

const A = `0195f0b4-3c1e-7a00-8000-0000000000a1`

const ITEM: AdminFeedbackItem = {
  id: A,
  message: `Love it`,
  rating: 5,
  mayQuote: true,
  page: `/notes`,
  createdAt: `2026-12-01T10:00:00.000Z`,
  doneAt: null,
  sender: { id: 3, name: `Maya Chen`, email: `maya@example.com` },
}

const pageOf = (page: number, items: AdminFeedbackItem[], total: number) =>
  ({ items, status: `new`, page, pageSize: 25, total }) as AdminFeedbackListResponse

/** A state over a fake API: `lists` answers each GET in turn, `write` each POST. */
function build(
  lists: AdminFeedbackListResponse[],
  write: () => AdminApiResult<unknown> = () => ok({ changed: true }),
) {
  const calls: string[] = []
  const toasts = createToastStore()
  const request = ((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? `GET`} ${path}`)
    return Promise.resolve(init?.method === `POST` ? write() : ok(lists.shift()))
  }) as AdminFetch
  return { state: createFeedbackState(request, toasts), calls, toasts }
}

it(`reads the status and page asked for`, async () => {
  const { state, calls } = build([pageOf(2, [ITEM], 30)])
  await state.load({ status: `done`, page: 2 })
  expect(calls).toEqual([`GET /api/admin/feedback?status=done&page=2`])
  expect(state.list.value?.items).toEqual([ITEM])
})

it(`marks an item done, says so, and reads the page again so the item leaves it`, async () => {
  const { state, calls, toasts } = build([pageOf(1, [ITEM], 1), pageOf(1, [], 0)])
  await state.load({ status: `new`, page: 1 })

  expect(await state.mark(ITEM, true)).toBe(true)
  expect(calls).toEqual([
    `GET /api/admin/feedback?status=new&page=1`,
    `POST /api/admin/feedback/${A}/done`,
    `GET /api/admin/feedback?status=new&page=1`,
  ])
  expect(state.list.value?.items).toEqual([])
  expect(state.marking.value).toBeNull()
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Marked done.`])
})

it(`marks a done item new again on its own path`, async () => {
  const { state, calls } = build([pageOf(1, [], 0), pageOf(1, [], 0)])
  await state.load({ status: `done`, page: 1 })
  await state.mark({ ...ITEM, doneAt: `2026-12-02T10:00:00.000Z` }, false)
  expect(calls[1]).toBe(`POST /api/admin/feedback/${A}/new`)
})

it(`shows a refused mark above the list and keeps the list`, async () => {
  const { state } = build(
    [pageOf(1, [ITEM], 1), pageOf(1, [ITEM], 1)],
    () => fail(403, `The public demo cannot change this.`),
  )
  await state.load({ status: `new`, page: 1 })
  expect(await state.mark(ITEM, true)).toBe(false)
  expect(state.error.value).toBe(`The public demo cannot change this.`)
  expect(state.list.value?.items).toEqual([ITEM])
})

it(`shows the last page when the one asked for is past it`, async () => {
  const { state, calls } = build([pageOf(3, [], 26), pageOf(2, [ITEM], 26)])
  await state.load({ status: `new`, page: 3 })
  expect(calls.at(-1)).toBe(`GET /api/admin/feedback?status=new&page=2`)
  expect(state.list.value?.page).toBe(2)
})

it(`reads the status and page from the address, and leaves the defaults out of it`, () => {
  expect(feedbackViewOf(``)).toEqual({ status: `new`, page: 1 })
  expect(feedbackViewOf(`?status=done&page=3`)).toEqual({ status: `done`, page: 3 })
  expect(feedbackViewOf(`?status=all&page=-2`)).toEqual({ status: `new`, page: 1 })
  expect(feedbackHref({ status: `new`, page: 1 })).toBe(`/feedback`)
  expect(feedbackHref({ status: `done`, page: 2 })).toBe(`/feedback?status=done&page=2`)
})
