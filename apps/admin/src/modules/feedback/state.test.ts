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
  testimonialApproved: false,
  quoteName: `Maya Chen`,
  quotePictureId: null,
  page: `/notes`,
  createdAt: `2026-12-01T10:00:00.000Z`,
  doneAt: null,
  sender: { id: 3, name: `Maya Chen`, email: `maya@example.com` },
  replyTo: `maya@example.com`,
  replies: [],
}
const B: AdminFeedbackItem = { ...ITEM, id: `0195f0b4-3c1e-7a00-8000-0000000000b1` }

const pageOf = (page: number, items: AdminFeedbackItem[], total: number) =>
  ({ items, status: `new`, page, pageSize: 25, total }) as AdminFeedbackListResponse

/** A state over a fake API: `lists` answers each GET in turn, `write` each POST. */
function build(
  lists: AdminFeedbackListResponse[],
  write: () => AdminApiResult<unknown> | Promise<AdminApiResult<unknown>> = () =>
    ok({ changed: true }),
) {
  const calls: string[] = []
  /** Each POST's body. */
  const bodies: { id: string; message: string }[] = []
  const toasts = createToastStore()
  const request = ((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? `GET`} ${path}`)
    if (init?.method !== `POST`) return Promise.resolve(ok(lists.shift()))
    bodies.push(JSON.parse(String(init.body)))
    return Promise.resolve(write())
  }) as AdminFetch
  return { state: createFeedbackState(request, toasts), calls, bodies, toasts }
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

it(`sends a reply, says so, closes the dialog and reads the page again to show it`, async () => {
  const answered = { ...ITEM, replies: [] as AdminFeedbackItem[`replies`] }
  const { state, calls, bodies, toasts } = build([pageOf(1, [ITEM], 1), pageOf(1, [answered], 1)])
  await state.load({ status: `new`, page: 1 })
  state.showReply(ITEM)
  state.writeReply(`Fixed.`)

  expect(await state.sendReply()).toBe(true)
  expect(calls.slice(1)).toEqual([
    `POST /api/admin/feedback/${A}/reply`,
    `GET /api/admin/feedback?status=new&page=1`,
  ])
  expect(bodies).toEqual([{ id: expect.any(String), message: `Fixed.` }])
  expect(state.replying.value).toBeNull()
  expect(state.drafts.value[A]).toBe(``)
  expect(state.list.value?.items[0]).toBe(answered)
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Your reply is on its way.`])
})

it(`keeps each item's unsent reply while the dialog is closed`, () => {
  const { state } = build([])
  state.showReply(ITEM)
  state.writeReply(`For A`)
  state.showReply(null)
  state.showReply(B)
  state.writeReply(`For B`)
  state.showReply(ITEM)
  expect(state.drafts.value).toEqual({ [A]: `For A`, [B.id]: `For B` })
})

it(`sends the same text again with the same id after a failure, and another text with a new one`, async () => {
  let answer: AdminApiResult<unknown> = fail(504, `No answer.`)
  const { state, bodies } = build([pageOf(1, [ITEM], 1)], () => answer)
  state.showReply(ITEM)
  state.writeReply(`Fixed.`)
  expect(await state.sendReply()).toBe(false)
  expect(state.replyErrors.value).toEqual({ form: `No answer.` })
  expect(state.replying.value).toBe(ITEM)
  await state.sendReply()
  state.writeReply(`Fixed now.`)
  answer = ok({})
  await state.sendReply()

  expect(bodies.map((body) => body.message)).toEqual([`Fixed.`, `Fixed.`, `Fixed now.`])
  expect(bodies[1].id).toBe(bodies[0].id)
  expect(bodies[2].id).not.toBe(bodies[0].id)
})

it(`refuses an empty reply with no call, and shows the API's refusal of the text under it`, async () => {
  const refused = { ...fail(400, `Too long.`) } as Extract<AdminApiResult<never>, { ok: false }>
  refused.error.fields = { message: { code: `maxLength`, values: { rule: 2000 } } }
  const { state, calls } = build([], () => refused)
  state.showReply(ITEM)
  state.writeReply(` \n`)
  expect(await state.sendReply()).toBe(false)
  expect(calls).toEqual([])
  expect(state.replyErrors.value.message).toEqual(expect.any(String))

  state.writeReply(`Hi`)
  await state.sendReply()
  expect(state.replyErrors.value.message).toContain(`2,000`)
  expect(state.replyErrors.value.form).toBeUndefined()
})

it(`ignores a second send while one runs, and says above the list what a closed dialog cannot`, async () => {
  const answer = Promise.withResolvers<AdminApiResult<unknown>>()
  const { state, bodies } = build([], () => answer.promise)
  state.showReply(ITEM)
  state.writeReply(`Hi`)
  const sending = state.sendReply()
  expect(await state.sendReply()).toBe(false)
  expect(bodies).toHaveLength(1)

  state.showReply(null)
  answer.resolve(fail(404, `This feedback does not exist.`))
  expect(await sending).toBe(false)
  expect(state.error.value).toBe(`This feedback does not exist.`)
  expect(state.drafts.value[A]).toBe(`Hi`)
})

it(`reads the status and page from the address, and leaves the defaults out of it`, () => {
  const approved = { status: `approved`, page: 2 } as const
  expect(feedbackViewOf(`?status=approved&page=2`)).toEqual(approved)
  expect(feedbackHref(approved)).toBe(`/feedback?status=approved&page=2`)
  expect(feedbackViewOf(``)).toEqual({ status: `new`, page: 1 })
  expect(feedbackViewOf(`?status=done&page=3`)).toEqual({ status: `done`, page: 3 })
  expect(feedbackViewOf(`?status=all&page=-2`)).toEqual({ status: `new`, page: 1 })
  expect(feedbackHref({ status: `new`, page: 1 })).toBe(`/feedback`)
  expect(feedbackHref({ status: `done`, page: 2 })).toBe(`/feedback?status=done&page=2`)
})

it(`approves once, reloads, and leaves the inbox status alone`, async () => {
  const approved = { ...ITEM, testimonialApproved: true }
  const page = pageOf(1, [approved], 1)
  const { state, calls, toasts } = build([page, page])
  state.preview(ITEM)
  const first = state.changeApproval(false)
  expect(state.saving.value).toBe(true)
  await state.changeApproval(false)
  await first
  expect(calls).toEqual([
    `POST /api/admin/feedback/${A}/approve`,
    `GET /api/admin/feedback?status=new&page=1`,
  ])
  expect(state.list.value?.items).toEqual([approved])
  expect(state.previewing.value).toBeNull()
  expect(toasts.list.value[0].body).toBe(`Approved as a testimonial.`)
})

it(`withdraws the last approval on a page and loads the previous approved page`, async () => {
  const approved = { ...ITEM, testimonialApproved: true }
  const { state, calls, toasts } = build([
    pageOf(2, [approved], 26),
    pageOf(2, [], 25),
    pageOf(1, [B], 25),
  ])
  await state.load({ status: `approved`, page: 2 })
  state.preview(approved)
  await state.changeApproval(false)
  expect(calls.slice(1)).toEqual([
    `POST /api/admin/feedback/${A}/withdraw`,
    `GET /api/admin/feedback?status=approved&page=2`,
    `GET /api/admin/feedback?status=approved&page=1`,
  ])
  expect(state.list.value?.items).toEqual([B])
  expect(toasts.list.value[0].body).toBe(`Approval withdrawn.`)
})

it(`refuses changes without consent, in the demo and before demo status arrives`, async () => {
  const { state, calls } = build([pageOf(1, [ITEM], 1)])
  state.preview({ ...ITEM, mayQuote: false })
  await state.changeApproval(false)
  state.preview(ITEM)
  await state.changeApproval(true)
  await state.changeApproval(undefined)
  expect(calls).toEqual([])
})

for (const testimonialApproved of [true, false]) {
  it(`keeps a refused ${testimonialApproved ? `withdrawal` : `approval`} open for retry`, async () => {
    const item = { ...ITEM, testimonialApproved }
    let refused = true
    const { state } = build(
      [pageOf(1, [], 0)],
      () => refused ? fail(403, `private`) : ok({ changed: false }),
    )
    state.preview(item)
    await state.changeApproval(false)
    expect(state.previewing.value).toEqual(item)
    expect(state.approvalError.value).toBe(
      testimonialApproved
        ? `Couldn’t withdraw approval. Try again.`
        : `Couldn’t approve this testimonial. Try again.`,
    )
    expect(state.saving.value).toBe(false)
    refused = false
    await state.changeApproval(false)
    expect(state.approvalError.value).toBeNull()
    expect(state.previewing.value).toBeNull()
  })
}

it(`offers a list retry instead of an obsolete decision after a failed reload`, async () => {
  let first = true
  const state = createFeedbackState(
    ((_path: string, init?: RequestInit) => {
      if (init?.method === `POST`) return Promise.resolve(ok({ changed: true }))
      if (!first) return Promise.resolve(fail(503, `offline`))
      first = false
      return Promise.resolve(ok(pageOf(1, [ITEM], 1)))
    }) as AdminFetch,
    createToastStore(),
  )
  await state.load()
  state.preview(ITEM)
  await state.changeApproval(false)
  expect(state.error.value).toBe(`offline`)
  expect(state.list.value).toBeNull()
  expect(state.previewing.value).toBeNull()
})

it(`leaves the next filter and preview alone when an earlier approval fails`, async () => {
  const write = Promise.withResolvers<AdminApiResult<unknown>>()
  const { state, calls } = build([pageOf(1, [B], 1)], () => write.promise)
  state.preview(ITEM)
  const saving = state.changeApproval(false)
  await state.load({ status: `done`, page: 1 })
  expect(state.previewing.value).toBeNull()
  state.preview(B)
  write.resolve(fail(403, `refused`))
  await saving
  expect(calls).toEqual([
    `POST /api/admin/feedback/${A}/approve`,
    `GET /api/admin/feedback?status=done&page=1`,
  ])
  expect(state.previewing.value).toEqual(B)
  expect(state.approvalError.value).toBeNull()
  expect(state.error.value).toBeNull()
})

it(`ignores a stale list after a second load of the same view`, async () => {
  const slow = Promise.withResolvers<AdminApiResult<AdminFeedbackListResponse>>()
  let first = true
  const state = createFeedbackState(
    (() => {
      if (!first) return Promise.resolve(ok(pageOf(1, [B], 1)))
      first = false
      return slow.promise
    }) as AdminFetch,
    createToastStore(),
  )
  const old = state.load()
  await state.load()
  slow.resolve(ok(pageOf(1, [ITEM], 1)))
  await old
  expect(state.list.value?.items).toEqual([B])
})
