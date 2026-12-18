import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import {
  type PostVideoDetail,
  PostVideoKind,
  PostVideoSendStatus,
  PostVideoStatus,
} from "@domain/blog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { createVideoState } from "./video-state.ts"

const POST_ID = `0195f0b4-3c1e-7a00-8000-0000000000aa`
const API = `/api/admin/blog/posts/${POST_ID}`
const POST_TIME = `2027-01-10T09:00:00.000Z`

const draft: PostVideoDetail = {
  id: `0195f0b4-3c1e-7a00-8000-0000000000bb`,
  postId: POST_ID,
  kind: PostVideoKind.VIDEO,
  contentType: `video/mp4`,
  size: 12,
  status: PostVideoStatus.DRAFT,
  cutVersion: 2,
  approvedAt: null,
  approvedByName: null,
  createdAt: `2026-12-01T10:00:00.000Z`,
  updatedAt: `2026-12-01T10:00:00.000Z`,
  title: `Old title`,
  description: `Words`,
  chapters: [{ start: 0, title: `Intro` }],
  publishAt: null,
  captions: false,
  thumbnail: false,
  sends: [],
}
const approved: PostVideoDetail = {
  ...draft,
  status: PostVideoStatus.APPROVED,
  approvedAt: `2026-12-02T10:00:00.000Z`,
  approvedByName: `Anton`,
  publishAt: POST_TIME,
}

const ok = <T>(data: T) => ({ ok: true, status: 200, data }) as AdminApiResult<T>
const fail = (status: number, error: Record<string, unknown>) =>
  ({ ok: false, status, error: { status, ...error } }) as AdminApiResult<unknown>

type Answer = (call: string, body: unknown) => AdminApiResult<unknown> | undefined

/** A `request` that answers from `answer`, else from `videos`, and records each call and body. */
function fakeRequest(videos: () => PostVideoDetail[], answer: Answer = () => undefined) {
  const calls: string[] = []
  const bodies: unknown[] = []
  const request = ((path: string, init?: RequestInit) => {
    const call = `${init?.method ?? `GET`} ${path}`
    calls.push(call)
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (body !== undefined) bodies.push(body)
    const fallback = call === `GET ${API}/videos`
      ? ok({ videos: videos() })
      : call === `GET ${API}`
      ? ok({ post: { id: POST_ID, title: `Fast forms`, publishAt: POST_TIME, publishedAt: null } })
      : ok({ video: videos()[0] })
    return Promise.resolve(answer(call, body) ?? fallback)
  }) as AdminFetch
  return { request, calls, bodies }
}

it(`reads the cuts and the post, and opens a draft's form at the post's publish time`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(calls.sort()).toEqual([`GET ${API}`, `GET ${API}/videos`])
  const page = state.page.value
  expect(page.videos).toEqual([draft])
  expect(page.postTitle).toBe(`Fast forms`)
  expect(page.loadError).toBe(null)
  expect(state.form(PostVideoKind.VIDEO)).toEqual({
    title: `Old title`,
    description: `Words`,
    chapters: [{ start: `0`, title: `Intro` }],
    publishAt: POST_TIME,
  })
  expect(state.form(PostVideoKind.SHORT)).toBe(null)
})

it(`names the file route of each kind of the post on show`, async () => {
  const { request } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(state.fileUrl(PostVideoKind.VIDEO)).toBe(`${API}/videos/video/file`)
  expect(state.fileUrl(PostVideoKind.SHORT)).toBe(`${API}/videos/short/file`)
})

it(`says why when the cuts cannot be read`, async () => {
  const { request } = fakeRequest(
    () => [draft],
    (call) =>
      call === `GET ${API}/videos` ? fail(500, { message: `Something went wrong.` }) : undefined,
  )
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(state.page.value.videos).toBe(null)
  expect(state.page.value.loadError).toBe(`Something went wrong.`)
})

it(`saves a draft's edited text with the publish time chosen`, async () => {
  const { request, calls, bodies } = fakeRequest(() => [draft])
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  state.edit(PostVideoKind.VIDEO, {
    title: `New title`,
    description: `Words`,
    chapters: [{ start: `0`, title: `Intro` }, { start: `75`, title: `Setup` }],
    publishAt: `2027-01-11T09:00:00.000Z`,
  })
  expect(state.unsaved()).toBe(true)
  expect(await state.save(PostVideoKind.VIDEO)).toBe(true)
  expect(calls.at(-1)).toBe(`PUT ${API}/videos/video`)
  expect(bodies.at(-1)).toEqual({
    title: `New title`,
    description: `Words`,
    chapters: [{ start: 0, title: `Intro` }, { start: 75, title: `Setup` }],
    publishAt: `2027-01-11T09:00:00.000Z`,
  })
  expect(toasts.list.value.at(-1)?.body).toBe(`Draft saved.`)
})

it(`leaves the publish time out of a save that did not change it, so the server's order decides`, async () => {
  const { request, bodies } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `New title` })
  await state.save(PostVideoKind.VIDEO)
  expect(bodies.at(-1)).toEqual({
    title: `New title`,
    description: `Words`,
    chapters: [{ start: 0, title: `Intro` }],
  })
})

it(`refuses a chapter start that is not a whole number of seconds, sending nothing`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const before = calls.length
  state.edit(PostVideoKind.VIDEO, {
    ...state.form(PostVideoKind.VIDEO)!,
    chapters: [{ start: `0`, title: `Intro` }, { start: `1.5`, title: `Setup` }],
  })
  expect(await state.approve(PostVideoKind.VIDEO)).toBe(false)
  expect(calls.length).toBe(before)
  expect(state.page.value.errors).toEqual({ "chapters.1.start": `Use a whole number of seconds.` })
})

it(`approves the cut on screen, saving the edited text first`, async () => {
  let current = draft
  const { request, calls, bodies } = fakeRequest(() => [current], (call) => {
    if (call.endsWith(`/approve`)) {
      current = approved
      return ok({ video: approved })
    }
  })
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `New title` })
  expect(await state.approve(PostVideoKind.VIDEO)).toBe(true)
  expect(calls.slice(-2)).toEqual([`PUT ${API}/videos/video`, `POST ${API}/videos/video/approve`])
  expect(bodies.at(-1)).toEqual({ cutVersion: 2 })
  expect(state.page.value.videos).toEqual([approved])
  expect(state.page.value.pending).toBe(null)
  expect(state.form(PostVideoKind.VIDEO)).toBe(null)
  expect(toasts.list.value.at(-1)?.body).toBe(`Approved and scheduled.`)
})

it(`approves the cut on screen even when the save lands on a newer cut`, async () => {
  const newer = { ...draft, cutVersion: draft.cutVersion + 1, title: `New title` }
  const { request, bodies } = fakeRequest(() => [draft], (call) => {
    if (call.startsWith(`PUT`)) return ok({ video: newer })
    if (call.endsWith(`/approve`)) return ok({ video: approved })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `New title` })
  await state.approve(PostVideoKind.VIDEO)
  expect(bodies.at(-1)).toEqual({ cutVersion: draft.cutVersion })
})

it(`approves without a save when nothing was edited`, async () => {
  const { request, calls } = fakeRequest(
    () => [draft],
    (call) => call.endsWith(`/approve`) ? ok({ video: approved }) : undefined,
  )
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  await state.approve(PostVideoKind.VIDEO)
  expect(calls.filter((call) => !call.startsWith(`GET`))).toEqual([
    `POST ${API}/videos/video/approve`,
  ])
})

it(`a refused save approves nothing and puts each field's error under its field`, async () => {
  const { request, calls } = fakeRequest(
    () => [draft],
    (call) =>
      call.startsWith(`PUT`)
        ? fail(400, {
          message: `title must be non-empty`,
          fields: {
            title: { code: `minLength`, values: { rule: 1 } },
            "chapters.0.title": { code: `minLength`, values: { rule: 1 } },
          },
        })
        : undefined,
  )
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `` })
  expect(await state.approve(PostVideoKind.VIDEO)).toBe(false)
  expect(calls.some((call) => call.endsWith(`/approve`))).toBe(false)
  expect(state.page.value.errors).toEqual({
    title: `Fill this in.`,
    "chapters.0.title": `Fill this in.`,
  })
  // Typing in a field takes its error away.
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `Back` })
  expect(state.page.value.errors).toEqual({ "chapters.0.title": `Fill this in.` })
})

it(`a cut that changed since it was read approves nothing: the cuts are read again and the reason shown`, async () => {
  let current = draft
  const message =
    `A new cut arrived since you watched this one. Watch the new cut, then approve it.`
  const { request, calls } = fakeRequest(() => [current], (call) => {
    if (!call.endsWith(`/approve`)) return undefined
    current = { ...draft, cutVersion: 3, title: `Third cut` }
    return fail(409, { message, reason: `VIDEO_CUT_CHANGED` })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(await state.approve(PostVideoKind.VIDEO)).toBe(false)
  expect(calls.at(-1)).toBe(`GET ${API}/videos`)
  expect(state.page.value.videos?.[0]?.cutVersion).toBe(3)
  expect(state.page.value.videos?.[0]?.status).toBe(PostVideoStatus.DRAFT)
  expect(state.form(PostVideoKind.VIDEO)?.title).toBe(`Third cut`)
  expect(state.page.value.errors).toEqual({ form: message })
})

it(`withdraws an approval, and the form opens again on the draft`, async () => {
  let current = approved
  const { request, calls } = fakeRequest(() => [current], (call) => {
    if (!call.endsWith(`/withdraw`)) return undefined
    current = { ...approved, status: PostVideoStatus.DRAFT, approvedAt: null }
    return ok({ video: current })
  })
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  expect(state.form(PostVideoKind.VIDEO)).toBe(null)
  expect(await state.withdraw(PostVideoKind.VIDEO)).toBe(true)
  expect(calls.at(-1)).toBe(`POST ${API}/videos/video/withdraw`)
  expect(state.form(PostVideoKind.VIDEO)?.publishAt).toBe(POST_TIME)
  expect(toasts.list.value.at(-1)?.body).toBe(`Approval withdrawn. The video is a draft again.`)
})

it(`a refused withdraw says why in its dialog and reads the sends again`, async () => {
  const sent = {
    ...approved,
    sends: [{
      id: `0195f0b4-3c1e-7a00-8000-0000000000cc`,
      channelId: `0195f0b4-3c1e-7a00-8000-0000000000dd`,
      channelName: `YouTube`,
      channelKind: `devto` as const,
      cutVersion: 2,
      status: PostVideoSendStatus.SENT,
      url: `https://www.youtube.com/watch?v=x`,
      error: null,
      updatedAt: `2026-12-03T10:00:00.000Z`,
    }],
  }
  let current = approved
  const message = `A channel already sent this video, so it can't be withdrawn.`
  const { request, calls } = fakeRequest(() => [current], (call) => {
    if (!call.endsWith(`/withdraw`)) return undefined
    current = sent
    return fail(409, { message, reason: `VIDEO_ALREADY_SENT` })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(await state.withdraw(PostVideoKind.VIDEO)).toBe(false)
  expect(state.page.value.withdrawError).toBe(message)
  expect(calls.at(-1)).toBe(`GET ${API}/videos`)
  expect(state.page.value.videos?.[0]?.sends.length).toBe(1)
})

it(`refuses a second action while one is on its way`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const before = calls.length
  const first = state.approve(PostVideoKind.VIDEO)
  expect(state.page.value.pending).toBe(`approve`)
  expect(await state.save(PostVideoKind.VIDEO)).toBe(false)
  expect(await state.withdraw(PostVideoKind.VIDEO)).toBe(false)
  await first
  expect(calls.length - before).toBe(1)
})
