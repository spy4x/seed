import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { AdminBlogComment, BlogCommentStatus } from "@domain/blog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createBlogCommentsState } from "./comments-state.ts"

const ok = <T>(data: T) => ({ ok: true, status: 200, data }) as AdminApiResult<T>
const fail = (status: number, message: string) =>
  ({ ok: false, status, error: { status, message } }) as AdminApiResult<never>

const A = `0195f0b4-3c1e-7a00-8000-0000000000a1`
const B = `0195f0b4-3c1e-7a00-8000-0000000000b2`

function commentOf(id: string, status: BlogCommentStatus): AdminBlogComment {
  return {
    id,
    authorName: `Ada Lovelace`,
    body: `Nice post`,
    createdAt: `2026-12-01T10:00:00.000Z`,
    status,
    moderatedAt: null,
    postId: `0195f0b4-3c1e-7a00-8000-0000000000c3`,
    postTitle: `Hello`,
    postSlug: `hello`,
    authorId: 7,
    authorEmail: `ada@example.com`,
  }
}

/** A state over a fake API: a list of two per status, writes answered by `write`, calls recorded. */
function build(write: () => AdminApiResult<unknown> = () => ok({})) {
  const calls: string[] = []
  const toasts = createToastStore()
  const request = ((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? `GET`} ${path}`)
    if (init?.method === `POST`) return Promise.resolve(write())
    const status = new URL(path, `http://x`).searchParams.get(`status`) as BlogCommentStatus
    return Promise.resolve(ok({ comments: [commentOf(A, status), commentOf(B, status)] }))
  }) as AdminFetch
  return { state: createBlogCommentsState(request, toasts), calls, toasts }
}

const C = `0195f0b4-3c1e-7a00-8000-0000000000c3`
const LIST = `/api/admin/blog/comments?status=approved`

/** A state over an API whose first read answers `first`; every later page waits in `held`. */
async function paged(first: string[], next: string | null = `n1`) {
  const calls: string[] = []
  const held: ((result: AdminApiResult<unknown>) => void)[] = []
  const toasts = createToastStore()
  let reads = 0
  const request = ((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? `GET`} ${path}`)
    if (init?.method === `POST`) return Promise.resolve(ok({}))
    if (path.includes(`cursor=`)) {
      return new Promise<AdminApiResult<unknown>>((resolve) => held.push(resolve))
    }
    const ids = reads++ ? [C] : first
    return Promise.resolve(ok({
      comments: ids.map((id) => commentOf(id, `approved`)),
      next: reads > 1 ? null : next,
    }))
  }) as AdminFetch
  const state = createBlogCommentsState(request, toasts)
  await state.load(`approved`)
  const answer = (ids: string[], after: string | null = null) =>
    held.shift()!(ok({ comments: ids.map((id) => commentOf(id, `approved`)), next: after }))
  const listed = () => state.comments.value?.map((comment) => comment.id)
  return { state, calls, held, answer, listed, toasts }
}

it(`appends the next page and keeps the cursor after it`, async () => {
  const { state, calls, answer, listed } = await paged([A])
  const more = state.more()
  expect(state.loadingMore.value).toBe(true)
  answer([B], `n2`)
  await more
  expect(calls.at(-1)).toBe(`GET ${LIST}&cursor=n1`)
  expect(listed()).toEqual([A, B])
  expect(state.next.value).toBe(`n2`)
  expect(state.loadingMore.value).toBe(false)
})

it(`asks for no page while one is loading, or when none is left`, async () => {
  const { state, calls, answer } = await paged([A])
  const first = state.more()
  await state.more()
  expect(calls).toHaveLength(2)
  answer([B])
  await first
  await state.more()
  expect(calls).toHaveLength(2)
})

it(`keeps the rows and the cursor, and shows a toast, when the next page fails`, async () => {
  const { state, held, listed, toasts } = await paged([A])
  const more = state.more()
  held.shift()!(fail(500, `Try later.`))
  await more
  expect(listed()).toEqual([A])
  expect(state.next.value).toBe(`n1`)
  expect(state.loadingMore.value).toBe(false)
  expect(state.error.value).toBeNull()
  expect(toasts.list.value.at(-1)?.body).toBe(`Try later.`)
})

it(`drops a next page that answers after the filter changed`, async () => {
  const { state, answer, listed } = await paged([A])
  const more = state.more()
  await state.load(`removed`)
  expect(state.loadingMore.value).toBe(false)
  answer([B], `n2`)
  await more
  expect(listed()).toEqual([C])
  expect(state.next.value).toBeNull()
})

it(`keeps a comment moved while the next page loads out of the list`, async () => {
  const { state, answer, listed } = await paged([A, B])
  const more = state.more()
  await state.remove(A)
  answer([C])
  await more
  expect(listed()).toEqual([B, C])
})

it(`reads the list again when a move empties it and more is left`, async () => {
  const { state, calls, listed } = await paged([A])
  await state.remove(A)
  expect(calls.filter((call) => call === `GET ${LIST}`)).toHaveLength(2)
  expect(listed()).toEqual([C])
})

it(`reads the comments of the chosen status`, async () => {
  const { state, calls } = build()
  await state.load(`approved`)
  expect(calls).toEqual([`GET /api/admin/blog/comments?status=approved`])
  expect(state.status.value).toBe(`approved`)
  expect(state.comments.value?.map((comment) => comment.id)).toEqual([A, B])
})

it(`drops an approved comment from the list and says so`, async () => {
  const { state, calls, toasts } = build()
  await state.load(`pending`)
  await state.approve(A)
  expect(calls).toContain(`POST /api/admin/blog/comments/${A}/approve`)
  expect(state.comments.value?.map((comment) => comment.id)).toEqual([B])
  expect(toasts.list.value.at(-1)?.body).toBe(`Comment approved. It shows under the post.`)
})

it(`drops a removed comment from the list and says so`, async () => {
  const { state, calls, toasts } = build()
  await state.load(`pending`)
  await state.remove(B)
  expect(calls).toContain(`POST /api/admin/blog/comments/${B}/remove`)
  expect(state.comments.value?.map((comment) => comment.id)).toEqual([A])
  expect(toasts.list.value.at(-1)?.body).toBe(`Comment removed.`)
})

it(`keeps the row and shows the API's message when the demo refuses the move`, async () => {
  const { state, toasts } = build(() => fail(403, `The demo cannot change comments.`))
  await state.load(`pending`)
  await state.approve(A)
  expect(state.comments.value?.map((comment) => comment.id)).toEqual([A, B])
  expect(toasts.list.value.at(-1)?.body).toBe(`The demo cannot change comments.`)
  expect(state.busy.value).toEqual([])
})

it(`shows the message and reads the list again when the comment is gone`, async () => {
  const { state, calls, toasts } = build(() => fail(404, `This comment does not exist.`))
  await state.load(`pending`)
  await state.remove(A)
  expect(toasts.list.value.at(-1)?.body).toBe(`This comment does not exist.`)
  expect(calls.filter((call) => call.startsWith(`GET`))).toHaveLength(2)
})

it(`refuses a second move of a comment while the first is on its way`, async () => {
  let release = () => {}
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    calls.push(path)
    return init?.method === `POST`
      ? new Promise<AdminApiResult<unknown>>((resolve) => release = () => resolve(ok({})))
      : Promise.resolve(ok({ comments: [commentOf(A, `pending`)] }))
  }) as AdminFetch
  const state = createBlogCommentsState(request, createToastStore())
  await state.load(`pending`)
  const first = state.approve(A)
  expect(state.busy.value).toEqual([A])
  await state.approve(A)
  expect(calls.filter((call) => call.endsWith(`/approve`))).toHaveLength(1)
  release()
  await first
  expect(state.busy.value).toEqual([])
})

it(`keeps the list of the filter chosen last when an earlier read answers later`, async () => {
  const answers = new Map<string, (value: AdminApiResult<unknown>) => void>()
  const request =
    ((path: string) =>
      new Promise<AdminApiResult<unknown>>((resolve) => answers.set(path, resolve))) as AdminFetch
  const state = createBlogCommentsState(request, createToastStore())
  const slow = state.load(`pending`)
  const fast = state.load(`approved`)
  answers.get(`/api/admin/blog/comments?status=approved`)!(
    ok({ comments: [commentOf(B, `approved`)] }),
  )
  await fast
  answers.get(`/api/admin/blog/comments?status=pending`)!(
    ok({ comments: [commentOf(A, `pending`)] }),
  )
  await slow
  expect(state.status.value).toBe(`approved`)
  expect(state.comments.value?.map((comment) => comment.id)).toEqual([B])
})

it(`says the list could not be read, and reads it again on a retry`, async () => {
  let answer: AdminApiResult<unknown> = fail(500, `Try later.`)
  const request = (() => Promise.resolve(answer)) as AdminFetch
  const state = createBlogCommentsState(request, createToastStore())
  await state.load(`pending`)
  expect(state.error.value).toBe(`Try later.`)
  expect(state.comments.value).toBeNull()
  answer = ok({ comments: [] })
  await state.load(`pending`)
  expect(state.error.value).toBeNull()
  expect(state.comments.value).toEqual([])
})
