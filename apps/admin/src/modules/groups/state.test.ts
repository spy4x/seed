import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import {
  ADMIN_GROUP_NO_FILTER,
  type AdminGroupDetail,
  type AdminGroupFile,
  GroupRole,
} from "@domain/groups"
import { UserRole } from "@domain/identity"
import { findPlan, PRO_PLAN_ID } from "@domain/billing"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createGroupsState, type GroupsFilePorts } from "./state.ts"

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const INVITATION_ID = `0199c3a0-0000-7000-8000-000000000002`

const detail = {
  group: { id: GROUP_ID, name: `Family` },
  members: [{
    id: 43,
    name: `Grace Hopper`,
    email: `grace@example.com`,
    role: GroupRole.EDITOR,
    userRole: UserRole.VIEWER,
  }],
} as AdminGroupDetail
const after = { ...detail, members: [] } as AdminGroupDetail

/** The sign-out of a test that expects none: it fails the test. */
const stayed = () => {
  throw new Error(`signed out`)
}

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, message: string) =>
  ({ ok: false, status, error: { message } }) as AdminApiResult<T>

type Answer = (path: string, init?: RequestInit) => Promise<AdminApiResult<unknown>> | undefined

/** A `request` that answers from `answer` (or a plain success) and records each call and body. */
function fakeRequest(answer: Answer = () => undefined) {
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    const body = init?.body === undefined ? `` : ` ${init.body}`
    calls.push(`${init?.method ?? `GET`} ${path}${body}`)
    const fallback = init?.method === `POST`
      ? ok({ group: after })
      : path.endsWith(GROUP_ID)
      ? ok(detail)
      : ok({ groups: [], total: 0, page: 1, pageSize: 25 })
    return answer(path, init) ?? Promise.resolve(fallback)
  }) as AdminFetch
  return { request, calls }
}

it(`reads the group list with the search, status and sort in the query`, async () => {
  const { request, calls } = fakeRequest()
  const state = createGroupsState(request, createToastStore(), stayed)
  await state.loadList({
    ...ADMIN_GROUP_NO_FILTER,
    query: `ada`,
    status: `deleted`,
    sort: [{ key: `memberCount`, direction: `desc` }],
  })
  expect(calls).toEqual([`GET /api/admin/groups?q=ada&status=deleted&sort=memberCount%3Adesc`])
})

it(`drops a group list answer for a filter the page has left`, async () => {
  let answerFirst: (value: AdminApiResult<unknown>) => void = () => {}
  const first = { ...ADMIN_GROUP_NO_FILTER, query: `ada` }
  const { request } = fakeRequest((path) =>
    path.includes(`q=ada`)
      ? new Promise((resolve) => answerFirst = resolve)
      : Promise.resolve(ok({ groups: [], total: 3, page: 1, pageSize: 25 }))
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  const late = state.loadList(first)
  await state.loadList(ADMIN_GROUP_NO_FILTER)
  answerFirst(ok({ groups: [], total: 99, page: 1, pageSize: 25 }))
  await late
  expect(state.list.value.list?.total).toBe(3)
})

it(`sends each confirmed action to its path, toasts, and shows the group the API answered`, async () => {
  const { request, calls } = fakeRequest()
  const toasts = createToastStore()
  const state = createGroupsState(request, toasts, stayed)
  await state.loadGroup(GROUP_ID)

  state.openDialog({ kind: `remove`, userId: 43 })
  await state.act({ kind: `remove`, userId: 43 })
  expect(state.group.value.detail).toBe(after)
  state.group.value = { ...state.group.value, detail }
  state.openDialog({ kind: `revoke`, invitationId: INVITATION_ID })
  await state.act({ kind: `revoke`, invitationId: INVITATION_ID })
  state.openDialog({ kind: `transfer` })
  await state.act({ kind: `transfer`, userId: 43 })

  expect(calls).toEqual([
    `GET /api/admin/groups/${GROUP_ID}`,
    `POST /api/admin/groups/${GROUP_ID}/members/43/remove`,
    `POST /api/admin/groups/${GROUP_ID}/invitations/${INVITATION_ID}/revoke`,
    `POST /api/admin/groups/${GROUP_ID}/transfer {"userId":43}`,
  ])
  expect(state.dialog.value).toEqual({ dialog: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    `\u2068Grace Hopper\u2069 is no longer in \u2068Family\u2069.`,
    `Invitation to \u2068Family\u2069 revoked.`,
    `\u2068The member\u2069 now owns \u2068Family\u2069.`,
  ])
})

it(`keeps the dialog open with the API's message and no toast when it refuses`, async () => {
  const message = `This is the only group of that person`
  const { request } = fakeRequest((_path, init) =>
    init?.method === `POST` ? Promise.resolve(fail(409, message)) : undefined
  )
  const toasts = createToastStore()
  const state = createGroupsState(request, toasts, stayed)
  await state.loadGroup(GROUP_ID)
  state.openDialog({ kind: `remove`, userId: 43 })
  await state.act({ kind: `remove`, userId: 43 })
  expect(state.dialog.value).toEqual({
    dialog: { kind: `remove`, userId: 43 },
    error: message,
    pending: false,
  })
  expect(state.group.value.detail).toBe(detail)
  expect(toasts.list.value).toEqual([])
})

it(`sends nothing more on a second confirm while the action is on its way`, async () => {
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { request, calls } = fakeRequest((_path, init) =>
    init?.method === `POST` ? new Promise((resolve) => answer = resolve) : undefined
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  await state.loadGroup(GROUP_ID)
  state.openDialog({ kind: `remove`, userId: 43 })
  const first = state.act({ kind: `remove`, userId: 43 })
  await state.act({ kind: `remove`, userId: 43 })
  answer(ok({ group: after }))
  await first
  expect(calls.filter((call) => call.startsWith(`POST`)).length).toBe(1)
})

const FILE_ID = `0199c3a0-0000-7000-8000-000000000003`
const usage = { files: 1, bytes: 10, maxFiles: 100, maxBytes: 1000 }
const file = { id: FILE_ID, name: `receipt.pdf` } as AdminGroupFile

it(`reads a page of files with its search, and drops an answer for a search the page has left`, async () => {
  const page = { files: [file], total: 1, page: 2, pageSize: 25, query: `rec`, usage }
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { request, calls } = fakeRequest((path) =>
    path.includes(`/files?q=old`)
      ? new Promise((resolve) => answer = resolve)
      : path.includes(`/files`)
      ? Promise.resolve(ok(page))
      : undefined
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  const stale = state.loadFiles(GROUP_ID, { query: `old`, page: 1 })
  const filter = { query: `rec`, page: 2 }
  await state.loadFiles(GROUP_ID, filter)
  answer(ok({ ...page, query: `old` }))
  await stale

  expect(calls).toEqual([
    `GET /api/admin/groups/${GROUP_ID}/files?q=old`,
    `GET /api/admin/groups/${GROUP_ID}/files?q=rec&page=2`,
  ])
  expect(state.files.value).toEqual({
    groupId: GROUP_ID,
    filter,
    files: page,
    error: null,
    refused: false,
    notice: null,
  })
})

it(`removes a file, answers the same page of files as the dialog closes, then reads the group`, async () => {
  const before = { files: [file], total: 1, page: 1, pageSize: 25, query: `rec`, usage }
  const emptied = { ...before, files: [], total: 0, usage: { ...usage, files: 0, bytes: 0 } }
  const { request, calls } = fakeRequest((path, init) => {
    if (init?.method === `POST`) return Promise.resolve(ok(emptied))
    if (path.includes(`/files`)) return Promise.resolve(ok(before))
    return undefined
  })
  const toasts = createToastStore()
  const state = createGroupsState(request, toasts, stayed)
  await state.loadGroup(GROUP_ID)
  await state.loadFiles(GROUP_ID, { query: `rec`, page: 1 })

  state.openDialog({ kind: `removeFile`, fileId: FILE_ID })
  const seen: unknown[] = []
  const stop = state.files.subscribe((value) => seen.push([value.files, state.dialog.value.dialog]))
  await state.act({ kind: `removeFile`, fileId: FILE_ID })
  stop()

  expect(calls.slice(2)).toEqual([
    `POST /api/admin/groups/${GROUP_ID}/files/${FILE_ID}/remove?q=rec`,
    `GET /api/admin/groups/${GROUP_ID}`,
  ])
  // Never the new files under an open dialog: the list moves focus only once the dialog is gone.
  expect(seen).toEqual([[before, { kind: `removeFile`, fileId: FILE_ID }], [emptied, null]])
  expect(state.group.value.detail).toBe(detail)
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    `File removed from \u2068Family\u2069.`,
  ])
})

it(`keeps the files' own message when they fail to load`, async () => {
  const { request } = fakeRequest((path) =>
    path.includes(`/files`) ? Promise.resolve(fail(500, `The files did not load`)) : undefined
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  await state.loadGroup(GROUP_ID)
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  expect(state.group.value.detail).toBe(detail)
  expect(state.files.value.files).toBe(null)
  expect(state.files.value.error).toBe(`The files did not load`)
  expect(state.files.value.refused).toBe(false)
})

it(`marks files the public demo refuses, until another group's files are read`, async () => {
  const message = `The public demo's admin account can't do this.`
  const page = { files: [file], total: 1, page: 1, pageSize: 25, query: ``, usage }
  const { request } = fakeRequest((path) =>
    path.includes(`${GROUP_ID}/files`)
      ? Promise.resolve(
        { ok: false, status: 403, error: { message, reason: `DEMO_REFUSED` } } as AdminApiResult<
          unknown
        >,
      )
      : Promise.resolve(ok(page))
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  expect(state.files.value).toMatchObject({ files: null, error: message, refused: true })

  const next = state.loadFiles(`another-group`, { query: ``, page: 1 })
  expect(state.files.value.refused).toBe(false)
  await next
  expect(state.files.value).toMatchObject({ files: page, error: null, refused: false })
})

/** Download ports that answer `response` (or throw) and record what was fetched and saved. */
function filePorts(response: () => Response) {
  const fetched: string[] = []
  const saved: string[] = []
  let ids = 0
  const ports: GroupsFilePorts = {
    fetch: (path, init) => {
      fetched.push(`${path} ${init.credentials}`)
      return Promise.resolve(response())
    },
    save: (_response, filename) => (saved.push(filename), Promise.resolve()),
    newId: () => `id-${++ids}`,
  }
  return { ports, fetched, saved }
}

it(`saves a downloaded file under its own name through the admin API`, async () => {
  const { ports, fetched, saved } = filePorts(() => new Response(`%PDF`))
  const state = createGroupsState(fakeRequest().request, createToastStore(), stayed, ports)
  await state.downloadFile(GROUP_ID, file)
  expect(fetched).toEqual([
    `/api/admin/groups/${GROUP_ID}/files/${FILE_ID}/download?requestId=id-1 same-origin`,
  ])
  expect(saved).toEqual([`receipt.pdf`])
  expect(state.files.value.notice).toBe(null)
})

it(`names each download with a fresh request id in its address`, async () => {
  const { ports, fetched } = filePorts(() => new Response(`%PDF`))
  const state = createGroupsState(fakeRequest().request, createToastStore(), stayed, ports)
  await state.downloadFile(GROUP_ID, file)
  await state.downloadFile(GROUP_ID, file)
  expect(
    fetched.map((line) => new URL(line.split(` `)[0], `http://x`).searchParams.get(`requestId`)),
  )
    .toEqual([`id-1`, `id-2`])
})

it(`says a file is gone and reads the list again when its download answers 404`, async () => {
  const { ports, saved } = filePorts(() => new Response(`{}`, { status: 404 }))
  const { request, calls } = fakeRequest((path) =>
    path.includes(`/files`)
      ? Promise.resolve(ok({ files: [], total: 0, page: 1, pageSize: 25, query: ``, usage }))
      : undefined
  )
  const state = createGroupsState(request, createToastStore(), stayed, ports)
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  await state.downloadFile(GROUP_ID, file)
  expect(saved).toEqual([])
  expect(state.files.value.notice).toBe(`This file is gone. Someone may have removed it already.`)
  expect(calls).toEqual([
    `GET /api/admin/groups/${GROUP_ID}/files`,
    `GET /api/admin/groups/${GROUP_ID}/files`,
  ])
})

it(`shows the API's reason, or a plain failure offline, when a download fails`, async () => {
  const refused = filePorts(() =>
    Response.json({ error: { code: `forbidden`, message: `Not from here` } }, { status: 403 })
  )
  const state = createGroupsState(fakeRequest().request, createToastStore(), stayed, refused.ports)
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  await state.downloadFile(GROUP_ID, file)
  expect(state.files.value.notice).toBe(`Not from here`)

  const offline = filePorts(() => {
    throw new TypeError(`Failed to fetch`)
  })
  const again = createGroupsState(fakeRequest().request, createToastStore(), stayed, offline.ports)
  await again.loadFiles(GROUP_ID, { query: ``, page: 1 })
  await again.downloadFile(GROUP_ID, file)
  expect(again.files.value.notice).toBe(`Something went wrong. Try again.`)
})

it(`signs the app out when a download answers 401, as every other call does`, async () => {
  const { ports, saved } = filePorts(() => Response.json({}, { status: 401 }))
  let signOuts = 0
  const state = createGroupsState(fakeRequest().request, createToastStore(), () => {
    signOuts++
  }, ports)
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  await state.downloadFile(GROUP_ID, file)
  expect(signOuts).toBe(1)
  expect(saved).toEqual([])
  expect(state.files.value.notice).toBe(null)
})

const GIFT = {
  id: `0199c3a0-0000-7000-8000-000000000009`,
  planId: `pro`,
  reason: `Family and friends`,
  givenBy: `Olga Operator`,
  givenAt: `2026-10-20T10:00:00.000Z`,
  endsAt: null,
}
const GIFT_PATH = `/api/admin/billing/${GROUP_ID}/gift`

it(`reads the group's gift, and leaves it unknown when billing is off or the read fails`, async () => {
  for (
    const [answer, shown] of [
      [ok({ gift: GIFT }), GIFT],
      [ok({ gift: null }), null],
      [fail(404, `Billing is not set up`), undefined],
      [fail(500, `Something went wrong`), undefined],
    ] as const
  ) {
    const { request, calls } = fakeRequest((path) =>
      path === GIFT_PATH ? Promise.resolve(answer) : undefined
    )
    const state = createGroupsState(request, createToastStore(), stayed)
    await state.loadGift(GROUP_ID)
    expect(calls).toEqual([`GET ${GIFT_PATH}`])
    expect(state.gift.value).toEqual({ groupId: GROUP_ID, gift: shown })
  }
})

it(`drops a gift answer for a group the page has left`, async () => {
  let answerFirst: (value: AdminApiResult<unknown>) => void = () => {}
  const OTHER = `0199c3a0-0000-7000-8000-00000000000a`
  const { request } = fakeRequest((path) =>
    path === GIFT_PATH
      ? new Promise((resolve) => answerFirst = resolve)
      : Promise.resolve(ok({ gift: null }))
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  const late = state.loadGift(GROUP_ID)
  await state.loadGift(OTHER)
  answerFirst(ok({ gift: GIFT }))
  await late
  expect(state.gift.value).toEqual({ groupId: OTHER, gift: null })
})

it(`keeps the newest gift read when an older read of the same group finishes last`, async () => {
  const first = Promise.withResolvers<AdminApiResult<unknown>>()
  let reads = 0
  const { request } = fakeRequest(() =>
    ++reads === 1 ? first.promise : Promise.resolve(ok({ gift: null }))
  )
  const state = createGroupsState(request, createToastStore(), stayed)
  const late = state.loadGift(GROUP_ID)
  await state.loadGift(GROUP_ID)
  first.resolve(ok({ gift: GIFT }))
  await late
  expect(state.gift.value.gift).toBe(null)
})

it(`gives a gift with the dialog's key, kept for a retry and fresh for the next dialog, then shows it`, async () => {
  let refuse = true
  const { request, calls } = fakeRequest((path, init) => {
    if (path === GIFT_PATH && init?.method === `POST`) {
      return Promise.resolve(
        refuse ? fail(409, `Cancel the subscription first`) : ok({ gift: GIFT }),
      )
    }
    return path === GIFT_PATH ? Promise.resolve(ok({ gift: null })) : undefined
  })
  const toasts = createToastStore()
  const { ports } = filePorts(() => new Response())
  const state = createGroupsState(request, toasts, stayed, ports)
  await state.loadGroup(GROUP_ID)
  await state.loadGift(GROUP_ID)
  const action = { kind: `gift`, planId: `pro`, reason: `Tester`, endsAt: null } as const

  state.openDialog({ kind: `gift` })
  await state.act(action)
  expect(state.dialog.value).toEqual({
    dialog: { kind: `gift` },
    error: `Cancel the subscription first`,
    pending: false,
  })
  refuse = false
  await state.act({ ...action, endsAt: `2027-01-15T00:00:00.000Z` })
  state.openDialog({ kind: `gift` })
  await state.act(action)

  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([
    `POST ${GIFT_PATH} {"idempotencyKey":"id-1","planId":"pro","reason":"Tester"}`,
    `POST ${GIFT_PATH} {"idempotencyKey":"id-1","planId":"pro","reason":"Tester","endsAt":"2027-01-15T00:00:00.000Z"}`,
    `POST ${GIFT_PATH} {"idempotencyKey":"id-2","planId":"pro","reason":"Tester"}`,
  ])
  expect(state.gift.value).toEqual({ groupId: GROUP_ID, gift: GIFT })
  expect(state.dialog.value).toEqual({ dialog: null, error: null, pending: false })
  expect(toasts.list.value.map((toast) => toast.body)).toContain(
    `⁨Family⁩ has the ${findPlan(PRO_PLAN_ID)!.name} plan free now.`,
  )
})

it(`ends the gift with the dialog's key and the note, and shows the group with none`, async () => {
  const { request, calls } = fakeRequest((path) =>
    path === GIFT_PATH
      ? Promise.resolve(ok({ gift: GIFT }))
      : path.endsWith(`/end-gift`)
      ? Promise.resolve(ok({ gift: null }))
      : undefined
  )
  const toasts = createToastStore()
  const { ports } = filePorts(() => new Response())
  const state = createGroupsState(request, toasts, stayed, ports)
  await state.loadGroup(GROUP_ID)
  await state.loadGift(GROUP_ID)
  state.openDialog({ kind: `endGift` })
  await state.act({ kind: `endGift`, note: `Trial over` })
  state.group.value = {
    groupId: GROUP_ID,
    detail: { ...detail, group: { ...detail.group, planId: GIFT.planId } },
    error: null,
  }
  state.gift.value = { groupId: GROUP_ID, gift: GIFT }
  state.openDialog({ kind: `endGift` })
  await state.act({ kind: `endGift`, note: `` })
  expect(state.group.value.detail).toBe(detail)

  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([
    `POST /api/admin/billing/${GROUP_ID}/end-gift {"idempotencyKey":"id-1","note":"Trial over"}`,
    `POST /api/admin/billing/${GROUP_ID}/end-gift {"idempotencyKey":"id-2"}`,
  ])
  expect(state.gift.value).toEqual({ groupId: GROUP_ID, gift: null })
  expect(toasts.list.value.map((toast) => toast.body)).toContain(
    `The gift to ⁨Family⁩ has ended.`,
  )
})

const OTHER_ID = `0199c3a0-0000-7000-8000-000000000004`
const other = { ...detail, group: { id: OTHER_ID, name: `Work` } } as AdminGroupDetail
const NO_DIALOG = { dialog: null, error: null, pending: false }

/** A state on group A whose POST waits for `answer`, and whose GET for group B answers `other`. */
async function pendingPost() {
  let answer: (value: AdminApiResult<unknown>) => void = () => {}
  const { request, calls } = fakeRequest((path, init) =>
    init?.method === `POST`
      ? new Promise((resolve) => answer = resolve)
      : path.endsWith(OTHER_ID)
      ? Promise.resolve(ok(other))
      : path.includes(`/files`)
      ? Promise.resolve(ok({ files: [file], total: 1, page: 1, pageSize: 25, query: ``, usage }))
      : undefined
  )
  const toasts = createToastStore()
  const state = createGroupsState(request, toasts, stayed)
  await state.loadGroup(GROUP_ID)
  return { state, toasts, calls, answer: (value: AdminApiResult<unknown>) => answer(value) }
}

it(`sends a gift once and ignores its answer after leaving the dialog`, async () => {
  for (const result of [ok({ gift: GIFT }), fail(409, `Refused`)]) {
    const { state, toasts, calls, answer } = await pendingPost()
    const action = { kind: `gift`, planId: `pro`, reason: `School`, endsAt: null } as const
    state.openDialog({ kind: `gift` })
    const late = state.act(action)
    await state.act(action)
    expect(calls.filter((call) => call.startsWith(`POST`))).toHaveLength(1)
    state.leaveDialog()
    await state.loadGroup(OTHER_ID)
    state.openDialog({ kind: `transfer` })
    answer(result)
    await late
    expect(state.dialog.value).toEqual({
      dialog: { kind: `transfer` },
      error: null,
      pending: false,
    })
    expect(toasts.list.value).toEqual([])
  }
})

it(`shows no error and no toast when the action of a group the page left fails`, async () => {
  const { state, toasts, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  answer(fail(409, `Refused`))
  await late
  expect(state.dialog.value).toEqual(NO_DIALOG)
  expect(toasts.list.value).toEqual([])
})

it(`leaves the dialog the operator opened on the next group alone when the old action fails`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  state.openDialog({ kind: `transfer` })
  answer(fail(409, `Refused`))
  await late
  expect(state.dialog.value).toEqual({ dialog: { kind: `transfer` }, error: null, pending: false })
})

it(`leaves the dialog the operator opened on the next group alone when the old action succeeds`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  state.openDialog({ kind: `transfer` })
  answer(ok({ group: after }))
  await late
  expect(state.dialog.value).toEqual({ dialog: { kind: `transfer` }, error: null, pending: false })
})

it(`toasts a member removal that finishes after a switch and keeps the next group shown`, async () => {
  const { state, toasts, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  answer(ok({ group: after }))
  await late
  expect(toasts.list.value.map((toast) => toast.body)).toEqual([
    `\u2068Grace Hopper\u2069 is no longer in \u2068Family\u2069.`,
  ])
  expect(state.group.value).toEqual({ groupId: OTHER_ID, detail: other, error: null })
  expect(state.dialog.value).toEqual(NO_DIALOG)
})

it(`does not read the old group again when its file removal finishes after a switch`, async () => {
  const { state, calls, answer } = await pendingPost()
  await state.loadFiles(GROUP_ID, { query: ``, page: 1 })
  state.openDialog({ kind: `removeFile`, fileId: FILE_ID })
  const late = state.act({ kind: `removeFile`, fileId: FILE_ID })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  await state.loadFiles(OTHER_ID, { query: ``, page: 1 })
  const filesBefore = state.files.value
  const seen = calls.length
  answer(ok({ files: [], total: 0, page: 1, pageSize: 25, query: ``, usage }))
  await late
  expect(calls.slice(seen)).toEqual([])
  expect(state.group.value.groupId).toBe(OTHER_ID)
  expect(state.files.value).toBe(filesBefore)
})

it(`shows the API's answer when the operator is back on the group by the time it arrives`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.leaveDialog()
  await state.loadGroup(OTHER_ID)
  await state.loadGroup(GROUP_ID)
  answer(ok({ group: after }))
  await late
  expect(state.group.value).toEqual({ groupId: GROUP_ID, detail: after, error: null })
})

it(`refuses to cancel an action that is on its way`, async () => {
  const { state, answer } = await pendingPost()
  state.openDialog({ kind: `remove`, userId: 43 })
  const late = state.act({ kind: `remove`, userId: 43 })
  state.closeDialog()
  expect(state.dialog.value).toEqual({
    dialog: { kind: `remove`, userId: 43 },
    error: null,
    pending: true,
  })
  answer(ok({ group: after }))
  await late
})
