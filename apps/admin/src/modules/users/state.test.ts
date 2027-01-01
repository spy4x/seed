import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import {
  ADMIN_NO_FILTER,
  type AdminUserDetail,
  type AdminUserFilter,
  UserRole,
} from "@domain/identity"
import { type AdminApiResult, adminFailure, type AdminFetch } from "../../state.ts"
import { createUsersState } from "./state.ts"

const grace = {
  id: 42,
  firstName: "Grace",
  lastName: "Hopper",
  email: "grace@example.com",
  role: UserRole.VIEWER,
  blockedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  lastSeenAt: null,
}
const detail = { user: grace } as AdminUserDetail

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, message: string) =>
  ({ ok: false, status, error: { message } }) as AdminApiResult<T>

type Answer = (path: string, init?: RequestInit) => Promise<AdminApiResult<unknown>> | undefined

/** A `request` that answers from `answer` (or a plain success) and records each call and body. */
function fakeRequest(answer: Answer = () => undefined) {
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    const body = init?.body === undefined ? "" : ` ${init.body}`
    calls.push(`${init?.method ?? "GET"} ${path}${body}`)
    const fallback = path.endsWith(`/users/42`)
      ? ok(detail)
      : path.startsWith(`/api/admin/users?`) || path === `/api/admin/users`
      ? ok({ users: [], total: 0, page: 1, pageSize: 25 })
      : ok({ user: grace })
    return answer(path, init) ?? Promise.resolve(fallback)
  }) as AdminFetch
  return { request, calls }
}

/** A users state with person 42 open and the block dialog showing. */
async function withDialog(request: AdminFetch) {
  const toasts = createToastStore()
  const state = createUsersState(request, toasts)
  await state.loadPerson(42)
  state.openDialog("block")
  return { state, toasts }
}

it("reads the list with the filter and sort in the query", async () => {
  const { request, calls } = fakeRequest()
  const state = createUsersState(request, createToastStore())
  await state.loadList({
    ...ADMIN_NO_FILTER,
    query: "ada",
    sort: [{ key: "role", direction: "asc" }],
  })
  expect(calls).toEqual([`GET /api/admin/users?q=ada&sort=role%3Aasc`])
})

it("an answer for a filter the page has left is dropped", async () => {
  let answerFirst: (value: AdminApiResult<unknown>) => void = () => {}
  const first: AdminUserFilter = { ...ADMIN_NO_FILTER, query: "ada" }
  const { request } = fakeRequest((path) =>
    path.includes("q=ada")
      ? new Promise((resolve) => answerFirst = resolve)
      : Promise.resolve(ok({ users: [], total: 3, page: 1, pageSize: 25 }))
  )
  const state = createUsersState(request, createToastStore())
  const late = state.loadList(first)
  await state.loadList(ADMIN_NO_FILTER)
  answerFirst(ok({ users: [], total: 99, page: 1, pageSize: 25 }))
  await late
  expect(state.list.value.list?.total).toBe(3)
  expect(state.list.value.filter).toBe(ADMIN_NO_FILTER)
})

it("a list that cannot be read keeps the last page and shows the API's message", async () => {
  const { request } = fakeRequest(() => Promise.resolve(fail(500, "The database is down")))
  const state = createUsersState(request, createToastStore())
  await state.loadList(ADMIN_NO_FILTER)
  expect(state.list.value).toEqual({
    filter: ADMIN_NO_FILTER,
    list: null,
    pending: false,
    error: "The database is down",
  })
})

it("a confirmed action asks for no password, closes the dialog, toasts and reads the person again", async () => {
  const { request, calls } = fakeRequest()
  const { state, toasts } = await withDialog(request)
  await state.act()
  expect(calls).toEqual([
    `GET /api/admin/users/42`,
    `POST /api/admin/users/42/block`,
    `GET /api/admin/users/42`,
  ])
  expect(state.dialog.value).toEqual({ action: null, sessionId: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => [toast.type, toast.body])).toEqual([
    ["success", "Grace Hopper is blocked and signed out everywhere."],
  ])
})

it("a refused action keeps the dialog open with the API's message and no toast", async () => {
  const message = "You cannot do this to someone whose role is yours or higher"
  const { request } = fakeRequest((_path, init) =>
    init?.method === "POST" ? Promise.resolve(fail(403, message)) : undefined
  )
  const { state, toasts } = await withDialog(request)
  await state.act()
  expect(state.dialog.value).toEqual({
    action: "block",
    sessionId: null,
    error: message,
    pending: false,
  })
  expect(toasts.list.value).toEqual([])
})

it("a second confirm while the action is on its way sends nothing more", async () => {
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { request, calls } = fakeRequest((_path, init) =>
    init?.method === "POST" ? new Promise((resolve) => answer = resolve) : undefined
  )
  const { state } = await withDialog(request)
  const first = state.act()
  await state.act()
  answer(ok({ user: grace }))
  await first
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([
    `POST /api/admin/users/42/block`,
  ])
})

it("turns two-factor off, toasts and shows the person without it or any session", async () => {
  let enrolled = true
  const { request, calls } = fakeRequest((path, init) => {
    if (init?.method === "POST") {
      enrolled = false
      return undefined
    }
    return path.endsWith(`/users/42`)
      ? Promise.resolve(
        ok({ user: grace, twoFactorOn: enrolled, sessions: enrolled ? [{ id: 9 }] : [] }),
      )
      : undefined
  })
  const { state, toasts } = await withDialog(request)
  state.openDialog("reset-totp")
  await state.act()
  expect(calls).toEqual([
    `GET /api/admin/users/42`,
    `POST /api/admin/users/42/totp/reset`,
    `GET /api/admin/users/42`,
  ])
  expect(state.dialog.value).toEqual({ action: null, sessionId: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    "Two-factor is off for Grace Hopper. They're signed out everywhere.",
  ])
  expect(state.person.value.detail?.twoFactorOn).toBe(false)
  expect(state.person.value.detail?.sessions).toEqual([])
})

it("keeps the dialog with the message when two-factor was already off", async () => {
  const message = "This user has no confirmed authenticator"
  const { request } = fakeRequest((_path, init) =>
    init?.method === "POST" ? Promise.resolve(fail(409, message)) : undefined
  )
  const { state, toasts } = await withDialog(request)
  state.openDialog("reset-totp")
  await state.act()
  expect(state.dialog.value).toEqual({
    action: "reset-totp",
    sessionId: null,
    error: message,
    pending: false,
  })
  expect(toasts.list.value).toEqual([])
})

it("sends one two-factor reset however often it is confirmed while on its way", async () => {
  const answers: ((value: AdminApiResult<unknown>) => void)[] = []
  const { request, calls } = fakeRequest((_path, init) =>
    init?.method === "POST" ? new Promise((resolve) => answers.push(resolve)) : undefined
  )
  const { state } = await withDialog(request)
  state.openDialog("reset-totp")
  const both = [state.act(), state.act()]
  // Every request that was sent is answered, so a second one fails the count and hangs nothing.
  for (const answer of answers) answer(ok({ user: grace }))
  await Promise.all(both)
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([
    `POST /api/admin/users/42/totp/reset`,
  ])
})

it("ends the one session the dialog was opened for, and toasts it", async () => {
  const { request, calls } = fakeRequest()
  const { state, toasts } = await withDialog(request)
  state.openDialog("end-session", 9)
  await state.act()
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([
    `POST /api/admin/users/42/sessions/9/end`,
  ])
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    "Ended one of Grace Hopper's sessions.",
  ])
})

it("sends the role picked in the dialog as the body of a role change", async () => {
  const { request, calls } = fakeRequest()
  const { state } = await withDialog(request)
  state.openDialog("change-role")
  await state.act({ role: UserRole.OPERATOR })
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([
    `POST /api/admin/users/42/role {"role":2}`,
  ])
})

for (
  const [role, message] of [
    [UserRole.VIEWER, `Grace Hopper is now a viewer.`],
    [UserRole.OPERATOR, `Grace Hopper is now an operator.`],
    [UserRole.SUPERVISOR, `Grace Hopper is now a supervisor.`],
    [UserRole.ADMIN, `Grace Hopper is now an administrator.`],
  ] as const
) {
  it(`confirms the role change with “${message}”`, async () => {
    const { request } = fakeRequest()
    const { state, toasts } = await withDialog(request)
    state.openDialog(`change-role`)
    await state.act({ role })
    expect(toasts.list.value.map((toast) => toast.body)).toEqual([message])
  })
}

it("sends nothing for a role change without a role", async () => {
  const { request, calls } = fakeRequest()
  const { state } = await withDialog(request)
  state.openDialog("change-role")
  await state.act()
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([])
  expect(state.dialog.value.action).toBe("change-role")
})

it("asks the API to mail a password-reset email, and toasts it", async () => {
  const { request, calls } = fakeRequest()
  const { state, toasts } = await withDialog(request)
  state.openDialog("password-reset")
  await state.act()
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([
    `POST /api/admin/users/42/password-reset`,
  ])
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    "A password-reset email is on its way to Grace Hopper.",
  ])
})

it("reads a person's data exports, dropping an answer for a person the page has left", async () => {
  let release: (value: AdminApiResult<unknown>) => void = () => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => release = resolve)
  const { request, calls } = fakeRequest((path) =>
    path === `/api/admin/users/7/data-exports`
      ? late
      : path === `/api/admin/users/42/data-exports`
      ? Promise.resolve(ok({ exports: [{ id: `b` }] }))
      : undefined
  )
  const state = createUsersState(request, createToastStore())
  const first = state.loadDataExports(7)
  await state.loadDataExports(42)
  release(ok({ exports: [{ id: `a` }] }))
  await first

  expect(calls).toEqual([
    `GET /api/admin/users/7/data-exports`,
    `GET /api/admin/users/42/data-exports`,
  ])
  expect(state.dataExports.value).toEqual({ userId: 42, exports: [{ id: `b` }], error: null })
})

it("shows the API's message when a person's data exports cannot be read", async () => {
  const { request } = fakeRequest(() => Promise.resolve(fail(500, "Could not load.")))
  const state = createUsersState(request, createToastStore())
  await state.loadDataExports(42)
  expect(state.dataExports.value).toEqual({ userId: 42, exports: null, error: "Could not load." })
})

const NO_DIALOG = { action: null, sessionId: null, error: null, pending: false }
const alan = { ...grace, id: 43, firstName: `Alan`, lastName: `Turing` }
const other = { user: alan } as AdminUserDetail

/** A state on person 42 whose POST waits for `answer`, and whose GET for person 43 answers `other`. */
async function pendingPost() {
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { request, calls } = fakeRequest((path, init) =>
    init?.method === `POST`
      ? new Promise((resolve) => answer = resolve)
      : path.endsWith(`/users/43`)
      ? Promise.resolve(ok(other))
      : undefined
  )
  const toasts = createToastStore()
  const state = createUsersState(request, toasts)
  await state.loadPerson(42)
  state.openDialog(`block`)
  return { state, toasts, calls, answer: (value: AdminApiResult<unknown>) => answer(value) }
}

it(`shows no error and no toast when the action of a person the page left fails`, async () => {
  const { state, toasts, answer } = await pendingPost()
  const late = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  answer(fail(409, `Refused`))
  await late
  expect(state.dialog.value).toEqual(NO_DIALOG)
  expect(toasts.list.value).toEqual([])
})

it(`leaves the dialog opened on the next person alone when the old action fails`, async () => {
  const { state, answer } = await pendingPost()
  const late = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  state.openDialog(`change-role`)
  answer(fail(409, `Refused`))
  await late
  expect(state.dialog.value).toEqual({ ...NO_DIALOG, action: `change-role` })
})

it(`leaves the dialog opened on the next person alone, toasts and keeps the next person when the old action succeeds`, async () => {
  const { state, toasts, calls, answer } = await pendingPost()
  const late = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  state.openDialog(`change-role`)
  const seen = calls.length
  answer(ok({ user: grace }))
  await late
  expect(state.dialog.value).toEqual({ ...NO_DIALOG, action: `change-role` })
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    "Grace Hopper is blocked and signed out everywhere.",
  ])
  expect(state.person.value).toEqual({ userId: 43, detail: other, error: null })
  expect(calls.slice(seen)).toEqual([])
})

it(`does not send the page back to the list when a guest deleted before a switch is gone`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog(`delete-guest`)
  const late = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  answer(ok({ user: grace }))
  expect(await late).toBe(false)
  expect(state.person.value.userId).toBe(43)
})

it(`answers true for a deleted guest the page still shows`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog(`delete-guest`)
  const late = state.act()
  answer(ok({ user: grace }))
  expect(await late).toBe(true)
})

it(`reads the person again when the operator is back on them by the time the answer arrives`, async () => {
  const { state, calls, answer } = await pendingPost()
  const late = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  await state.loadPerson(42)
  const seen = calls.length
  answer(ok({ user: grace }))
  await late
  expect(calls.slice(seen)).toEqual([`GET /api/admin/users/42`])
  expect(state.person.value.userId).toBe(42)
})

it(`refuses to cancel an action that is on its way`, async () => {
  const { state, answer } = await pendingPost()
  const late = state.act()
  state.closeDialog()
  expect(state.dialog.value).toEqual({ ...NO_DIALOG, action: `block`, pending: true })
  answer(ok({ user: grace }))
  await late
})

const LINK = `http://app.localhost/api/auth/view-as?code=secret`

/** Person 42 with the "view as" dialog open, over a tab that records what happens to it. */
async function withViewDialog(answer: Answer = () => undefined, blocked = false) {
  const tab = { events: [] as string[], closed: false }
  const { request, calls } = fakeRequest((path, init) =>
    answer(path, init) ??
      (path.endsWith(`/view-as`) ? Promise.resolve(ok({ url: LINK })) : undefined)
  )
  const toasts = createToastStore()
  const state = createUsersState(request, toasts, () => {
    tab.events.push(`open after ${calls.length} calls`)
    return blocked ? null : {
      go(url) {
        if (!tab.closed) tab.events.push(`go ${url}`)
        return !tab.closed
      },
      close: () => void tab.events.push(`close`),
    }
  })
  await state.loadPerson(42)
  state.openDialog(`view-as`)
  return { state, toasts, calls, tab }
}

it(`opens the tab before asking for a view, sends the link there and reads the person again`, async () => {
  const { state, toasts, calls, tab } = await withViewDialog()
  await state.act()
  expect(tab.events).toEqual([`open after 1 calls`, `go ${LINK}`])
  expect(calls.slice(1)).toEqual([
    `POST /api/admin/users/42/view-as`,
    `GET /api/admin/users/42`,
  ])
  expect(state.dialog.value.action).toBe(null)
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    `The view of Grace Hopper opened in a new tab.`,
  ])
})

it(`asks for no view when the browser blocks the tab, and says so in the dialog`, async () => {
  const { state, calls } = await withViewDialog(undefined, true)
  await state.act()
  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([])
  expect(state.dialog.value).toEqual({
    action: `view-as`,
    sessionId: null,
    error: `Your browser blocked the new tab. Allow pop-ups for this site, then try again.`,
    pending: false,
  })
})

for (
  const [name, answer, message] of [
    [`refused`, () => Promise.resolve(fail(403, `Not allowed`)), `Not allowed`],
    [`lost`, () => Promise.reject(new TypeError(`Failed to fetch`)), adminFailure()],
  ] as const
) {
  it(`closes the tab when the request for a view is ${name}, and a retry opens it`, async () => {
    let failing = true
    const { state, tab, toasts } = await withViewDialog((path) =>
      failing && path.endsWith(`/view-as`) ? answer() : undefined
    )
    await state.act()
    expect(tab.events).toEqual([`open after 1 calls`, `close`])
    expect(state.dialog.value).toEqual({
      action: `view-as`,
      sessionId: null,
      error: message,
      pending: false,
    })
    expect(toasts.list.value).toEqual([])
    failing = false
    await state.act()
    expect(tab.events.at(-1)).toBe(`go ${LINK}`)
    expect(state.dialog.value.action).toBe(null)
  })
}

it(`says in the dialog that the new tab was closed before the view opened`, async () => {
  const { state, tab, toasts } = await withViewDialog()
  tab.closed = true
  await state.act()
  expect(state.dialog.value.error).toBe(
    `The new tab was closed before the view opened. Try again.`,
  )
  expect(state.dialog.value.pending).toBe(false)
  expect(toasts.list.value).toEqual([])
})

it(`opens no view once the page moved to another person, and closes the tab`, async () => {
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { state, tab, toasts } = await withViewDialog((path) =>
    path.endsWith(`/view-as`) ? new Promise((resolve) => answer = resolve) : undefined
  )
  const acting = state.act()
  state.leaveDialog()
  await state.loadPerson(43)
  answer(ok({ url: LINK }))
  await acting
  expect(tab.events).toEqual([`open after 1 calls`, `close`])
  expect(state.dialog.value).toEqual({ action: null, sessionId: null, error: null, pending: false })
  expect(toasts.list.value).toEqual([])
})
