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
  review: null,
  changesRequested: null,
  approvedByName: null,
  createdAt: `2026-12-01T10:00:00.000Z`,
  updatedAt: `2026-12-01T10:00:00.000Z`,
  title: `Old title`,
  description: `Words`,
  chapters: [{ start: 0, title: `Intro` }],
  publishAt: null,
  captions: false,
  thumbnail: false,
  thumbnailCandidates: [],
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
  const inits: (RequestInit | undefined)[] = []
  const request = ((path: string, init?: RequestInit) => {
    const call = `${init?.method ?? `GET`} ${path}`
    calls.push(call)
    inits.push(init)
    const body = typeof init?.body === `string` ? JSON.parse(init.body) : undefined
    if (body !== undefined) bodies.push(body)
    const fallback = call === `GET ${API}/videos`
      ? ok({ videos: videos() })
      : call === `GET ${API}`
      ? ok({ post: { id: POST_ID, title: `Fast forms`, publishAt: POST_TIME, publishedAt: null } })
      : ok({ video: videos()[0] })
    return Promise.resolve(answer(call, body) ?? fallback)
  }) as AdminFetch
  return { request, calls, bodies, inits }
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

const REFUSAL = `This is not a WebVTT file. Captions start with the line WEBVTT.`

it(`uploads captions by their file name when the browser gave no type, then reads the cuts`, async () => {
  const withCaptions = { ...draft, captions: true }
  let current = draft
  const { request, calls, inits } = fakeRequest(() => [current], (call) => {
    if (!call.startsWith(`PUT`)) return undefined
    current = withCaptions
    return ok({ video: withCaptions })
  })
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  const file = new File([`WEBVTT\n`], `Talk.VTT`)
  expect(await state.upload(PostVideoKind.VIDEO, `captions`, file)).toBe(true)
  expect(calls.slice(-2)).toEqual([`PUT ${API}/videos/video/captions`, `GET ${API}/videos`])
  const init = inits.at(-2)!
  expect(init.body).toBe(file)
  expect(init.headers).toEqual({ "content-type": `text/vtt` })
  expect(state.page.value.videos?.[0]?.captions).toBe(true)
  expect(state.page.value.pending).toBe(null)
  expect(toasts.list.value.at(-1)?.body).toBe(`Captions saved.`)
})

it(`uploads a thumbnail with the type the browser gave it`, async () => {
  const { request, calls, inits } = fakeRequest(() => [draft])
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  const file = new File([`x`], `cover.png`, { type: `image/png` })
  expect(await state.upload(PostVideoKind.VIDEO, `thumbnail`, file)).toBe(true)
  expect(calls).toContain(`PUT ${API}/videos/video/thumbnail`)
  expect(inits.find((init) => init?.method === `PUT`)?.headers).toEqual({
    "content-type": `image/png`,
  })
  expect(toasts.list.value.at(-1)?.body).toBe(`Thumbnail saved.`)
})

it(`sends a file of another type as it is, so the server's refusal shows next to its row`, async () => {
  const { request, calls, inits } = fakeRequest(() => [draft], (call) => {
    if (call.startsWith(`PUT`)) return fail(415, { message: REFUSAL, reason: `FILE_TYPE` })
  })
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  const file = new File([`1\n`], `talk.srt`, { type: `application/x-subrip` })
  expect(await state.upload(PostVideoKind.VIDEO, `captions`, file)).toBe(false)
  expect(inits.find((init) => init?.method === `PUT`)?.headers).toEqual({
    "content-type": `application/x-subrip`,
  })
  expect(state.page.value.assetErrors).toEqual({ captions: REFUSAL })
  expect(state.page.value.pending).toBe(null)
  expect(toasts.list.value.length).toBe(0)
  expect(calls.filter((call) => call === `GET ${API}/videos`).length).toBe(1)
})

it(`a refusal of one asset keeps the other's error, and a new upload of it clears its own`, async () => {
  let refuse = true
  const { request } = fakeRequest(() => [draft], (call) => {
    if (!call.startsWith(`PUT`)) return undefined
    if (call.endsWith(`/thumbnail`)) return fail(422, { message: `Not an image.` })
    return refuse ? fail(415, { message: REFUSAL }) : undefined
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const file = new File([`x`], `a.vtt`)
  await state.upload(PostVideoKind.VIDEO, `captions`, file)
  await state.upload(PostVideoKind.VIDEO, `thumbnail`, file)
  expect(state.page.value.assetErrors).toEqual({ captions: REFUSAL, thumbnail: `Not an image.` })
  refuse = false
  await state.upload(PostVideoKind.VIDEO, `captions`, file)
  expect(state.page.value.assetErrors).toEqual({ thumbnail: `Not an image.` })
})

it(`refuses a second upload, and an upload during a save, without a request`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const before = calls.length
  const file = new File([`x`], `a.vtt`)
  const first = state.upload(PostVideoKind.VIDEO, `captions`, file)
  expect(state.page.value.pending).toBe(`captions`)
  expect(await state.upload(PostVideoKind.VIDEO, `thumbnail`, file)).toBe(false)
  expect(await state.save(PostVideoKind.VIDEO)).toBe(false)
  await first
  expect(calls.slice(before).filter((call) => call.startsWith(`PUT`)).length).toBe(1)
  const save = state.save(PostVideoKind.VIDEO)
  expect(await state.upload(PostVideoKind.VIDEO, `captions`, file)).toBe(false)
  await save
})

it(`refuses an upload for a kind that has no cut`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const before = calls.length
  expect(await state.upload(PostVideoKind.SHORT, `captions`, new File([`x`], `a.vtt`))).toBe(false)
  expect(calls.length).toBe(before)
  expect(state.page.value.pending).toBe(null)
})

it(`replacing a file of an approved cut reads it back as a draft and opens its form`, async () => {
  let current = approved
  const { request } = fakeRequest(() => [current], (call) => {
    if (!call.startsWith(`PUT`)) return undefined
    current = { ...approved, status: PostVideoStatus.DRAFT, approvedAt: null, thumbnail: true }
    return ok({ video: current })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(state.form(PostVideoKind.VIDEO)).toBe(null)
  await state.upload(
    PostVideoKind.VIDEO,
    `thumbnail`,
    new File([`x`], `c.png`, { type: `image/png` }),
  )
  expect(state.page.value.videos?.[0]?.status).toBe(PostVideoStatus.DRAFT)
  expect(state.form(PostVideoKind.VIDEO)?.publishAt).toBe(POST_TIME)
})

it(`a refused upload leaves an approved cut approved, unless the cut went stale`, async () => {
  let reason = `FILE_TOO_LARGE`
  const { request, calls } = fakeRequest(() => [approved], (call) => {
    if (call.startsWith(`PUT`)) return fail(413, { message: `Too big.`, reason })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const file = new File([`x`], `c.png`, { type: `image/png` })
  await state.upload(PostVideoKind.VIDEO, `thumbnail`, file)
  expect(state.page.value.videos?.[0]?.status).toBe(PostVideoStatus.APPROVED)
  expect(calls.filter((call) => call === `GET ${API}/videos`).length).toBe(1)
  reason = `VIDEO_ALREADY_SENT`
  await state.upload(PostVideoKind.VIDEO, `thumbnail`, file)
  expect(calls.filter((call) => call === `GET ${API}/videos`).length).toBe(2)
  expect(state.page.value.assetErrors.thumbnail).toBe(`Too big.`)
})

const CHOOSE = `POST ${API}/videos/video/thumbnail-candidates/thumb-2/choose`

it(`chooses a candidate of the cut on screen, reads the cuts and keeps the unsaved text`, async () => {
  let current = approved
  const { request, calls, bodies } = fakeRequest(() => [current], (call) => {
    if (call !== CHOOSE) return undefined
    current = { ...approved, status: PostVideoStatus.DRAFT, approvedAt: null }
    return ok({ video: current })
  })
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  expect(await state.choose(PostVideoKind.VIDEO, `thumb-2`)).toBe(true)
  expect(calls.slice(-2)).toEqual([CHOOSE, `GET ${API}/videos`])
  expect(bodies.at(-1)).toEqual({ cutVersion: approved.cutVersion })
  expect(state.page.value.videos?.[0]?.status).toBe(PostVideoStatus.DRAFT)
  expect(toasts.list.value.at(-1)?.body).toBe(`Thumbnail saved.`)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `Unsaved` })
  await state.choose(PostVideoKind.VIDEO, `thumb-2`)
  expect(state.form(PostVideoKind.VIDEO)?.title).toBe(`Unsaved`)
})

it(`holds one choice at a time, and names the chosen candidate as what is on its way`, async () => {
  const { request, calls } = fakeRequest(() => [draft])
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const before = calls.length
  const first = state.choose(PostVideoKind.VIDEO, `thumb-2`)
  expect(state.page.value.pending).toBe(`thumb-2`)
  expect(await state.choose(PostVideoKind.VIDEO, `thumb-1`)).toBe(false)
  await first
  expect(calls.slice(before).filter((call) => call.startsWith(`POST`))).toEqual([CHOOSE])
  expect(await state.choose(PostVideoKind.SHORT, `thumb-1`)).toBe(false)
})

it(`shows a refused choice on the thumbnail row, reading the cuts again when stale`, async () => {
  let reason = `FILES_OFF`
  const { request, calls } = fakeRequest(() => [approved], (call) => {
    if (call === CHOOSE) return fail(409, { message: `Refused.`, reason })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  const reads = () => calls.filter((call) => call === `GET ${API}/videos`).length
  expect(await state.choose(PostVideoKind.VIDEO, `thumb-2`)).toBe(false)
  expect(state.page.value.assetErrors).toEqual({ thumbnail: `Refused.` })
  expect(reads()).toBe(1)
  for (const stale of [`VIDEO_CUT_CHANGED`, `VIDEO_ALREADY_SENT`, `VIDEO_NOT_FOUND`]) {
    reason = stale
    const before = reads()
    await state.choose(PostVideoKind.VIDEO, `thumb-2`)
    expect([stale, reads() - before]).toEqual([stale, 1])
  }
})

it(`a new post starts without the last post's upload errors`, async () => {
  const { request } = fakeRequest(
    () => [draft],
    (call) =>
      call.startsWith(`PUT`) || call.includes(`00ee`) ? fail(415, { message: REFUSAL }) : undefined,
  )
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  await state.upload(PostVideoKind.VIDEO, `captions`, new File([`x`], `a.srt`))
  expect(state.page.value.assetErrors).toEqual({ captions: REFUSAL })
  await state.load(`0195f0b4-3c1e-7a00-8000-0000000000ee`)
  expect(state.page.value.assetErrors).toEqual({})
})

const EDITS = {
  cuts: [{ start: 5, end: 9, reason: `off-topic` as const }],
  short: { start: 10, end: 50 },
}
const CHANGES = `${API}/videos/video/changes`
const asked: PostVideoDetail = {
  ...draft,
  changesRequested: { cuts: EDITS.cuts, chapters: [], shorts: [{ ...EDITS.short, title: `S` }] },
}

it(`requests the transcript's edits on the cut on screen, and keeps the text being typed`, async () => {
  const { request, calls, bodies } = fakeRequest(
    () => [draft],
    (call) => call === `PUT ${CHANGES}` ? ok({ video: asked }) : undefined,
  )
  const toasts = createToastStore()
  const state = createVideoState(request, toasts)
  await state.load(POST_ID)
  // A start the form would not send does not stop the request.
  const typed = { ...state.form(PostVideoKind.VIDEO)!, chapters: [{ start: `x`, title: `Intro` }] }
  state.edit(PostVideoKind.VIDEO, typed)
  state.editTranscript(EDITS)
  const before = calls.length
  const [first, second] = await Promise.all([state.requestChanges(), state.requestChanges()])
  expect([first, second]).toEqual([true, false])
  expect(calls.slice(before)).toEqual([`PUT ${CHANGES}`])
  expect(bodies).toEqual([{ cutVersion: 2, ...EDITS }])
  expect(state.page.value.videos).toEqual([asked])
  expect(state.edits()).toBe(null)
  expect(state.form(PostVideoKind.VIDEO)).toEqual(typed)
  expect(toasts.list.value.at(-1)?.body).toBe(`Changes requested. Approval waits for a new cut.`)
})

it(`cancels the request, with the edits made on top of it`, async () => {
  const { request, calls } = fakeRequest(
    () => [asked],
    (call) => call === `DELETE ${CHANGES}` ? ok({ video: draft }) : undefined,
  )
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  state.editTranscript({ ...EDITS, cuts: [] })
  expect(await state.cancelRequest()).toBe(true)
  expect(calls.at(-1)).toBe(`DELETE ${CHANGES}`)
  expect(state.page.value.videos).toEqual([draft])
  expect(state.edits()).toBe(null)
})

it(`a request that is refused or never arrives keeps the edits and says why by the transcript`, async () => {
  for (
    const [answer, message] of [
      [() => fail(400, { message: `Too short.`, reason: `INVALID_REQUEST` }), `Too short.`],
      [() => {
        throw new TypeError(`offline`)
      }, `Something went wrong. Try again.`],
    ] as const
  ) {
    const { request } = fakeRequest(() => [draft], (call) => {
      if (call === `PUT ${CHANGES}`) return answer()
    })
    const state = createVideoState(request, createToastStore())
    await state.load(POST_ID)
    state.editTranscript(EDITS)
    expect(await state.requestChanges()).toBe(false)
    expect(state.edits()).toEqual(EDITS)
    expect(state.page.value).toMatchObject({ changesError: message, errors: {}, pending: null })
    state.editTranscript(null)
    expect(state.page.value.changesError).toBe(null)
  }
})

it(`the edits survive a save, and go when a newer cut is read`, async () => {
  let current = draft
  const { request } = fakeRequest(() => [current], (call) => {
    if (call === `PUT ${CHANGES}`) {
      return fail(409, { message: `A newer cut.`, reason: `VIDEO_CUT_CHANGED` })
    }
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  state.editTranscript(EDITS)
  expect(state.unsaved()).toBe(true)
  state.edit(PostVideoKind.VIDEO, { ...state.form(PostVideoKind.VIDEO)!, title: `New` })
  await state.save(PostVideoKind.VIDEO)
  expect(state.edits()).toEqual(EDITS)
  current = { ...draft, cutVersion: 3 }
  await state.requestChanges()
  expect(state.edits()).toBe(null)
  expect(state.unsaved()).toBe(false)
  expect(state.page.value.changesError).toBe(`A newer cut.`)
})

it(`an approval refused for a request someone else made shows that request`, async () => {
  let current = draft
  const { request } = fakeRequest(() => [current], (call) => {
    if (!call.endsWith(`/approve`)) return undefined
    current = asked
    return fail(409, { message: `Changes wait.`, reason: `VIDEO_CHANGES_REQUESTED` })
  })
  const state = createVideoState(request, createToastStore())
  await state.load(POST_ID)
  expect(await state.approve(PostVideoKind.VIDEO)).toBe(false)
  expect(state.page.value.videos).toEqual([asked])
  expect(state.page.value.errors).toEqual({ form: `Changes wait.` })
})
