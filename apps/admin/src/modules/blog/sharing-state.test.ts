import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type {
  AdminBlogShareRow,
  AdminBlogSharingResponse,
  BlogShare,
  BlogShareState,
} from "@domain/blog"
import type { AdminFetch } from "../../state.ts"
import { createSharingState } from "./sharing-state.ts"

const POST_ID = `0195f0b4-3c1e-7a00-8000-0000000000aa`
const CHANNEL_ID = `0195f0b4-3c1e-7a00-8000-0000000000bb`
const NOW = `2026-11-06T10:00:00.000Z`

const posted: BlogShare = {
  id: `0195f0b4-3c1e-7a00-8000-0000000000cc`,
  postId: POST_ID,
  channelId: CHANNEL_ID,
  status: `posted`,
  url: `https://dev.to/seed/hello`,
  sharedAt: `2026-11-02T09:30:00.000Z`,
  skipReason: null,
  automatic: true,
  error: `Dev.to answered 503 once`,
  readError: null,
  readFailedAt: null,
  updatedAt: NOW,
}

function sharingOf(
  share: BlogShare | null,
  state: BlogShareState = share?.status ?? `todo`,
): AdminBlogSharingResponse {
  const row: AdminBlogShareRow = {
    channel: {
      id: CHANNEL_ID,
      name: `Dev.to`,
      kind: `devto`,
      address: `https://dev.to/seed`,
      utmSource: `devto`,
      addUtm: true,
      autoPost: true,
      copyDelayDays: 0,
      languages: [`en`],
      startsAt: null,
      archivedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      version: 1,
    },
    share,
    state,
    text: null,
    link: `https://seedsaas.com/blog/hello`,
    submitUrl: null,
    result: null,
    visits: null,
    posting: false,
    reading: false,
    scheduledAt: null,
    shortUrl: null,
  }
  return {
    post: {
      id: POST_ID,
      title: `Hello`,
      language: `en`,
      status: `published`,
      translationOf: null,
      publishedAt: NOW,
    },
    hasChannels: true,
    linkedinExpiresAt: null,
    autoPostMissingKeys: {},
    rows: [row],
    visits: { setup: false, missing: [], readAt: null, stale: false },
  }
}

it(`undoes a change by sending the row back with its date, its automatic flag and its error`, async () => {
  const sent: unknown[] = []
  let current = sharingOf(posted)
  const request = ((path: string, init?: RequestInit) => {
    if (init?.method === `POST`) {
      const body = JSON.parse(String(init.body))
      sent.push(body)
      current = sharingOf({ ...posted, status: body.status, automatic: false, error: null })
      return Promise.resolve({ ok: true, status: 200, data: { saved: true } })
    }
    expect(path).toBe(`/api/admin/blog/posts/${POST_ID}/sharing`)
    return Promise.resolve({ ok: true, status: 200, data: current })
  }) as unknown as AdminFetch
  const toasts = createToastStore()
  const state = createSharingState(request, toasts)
  await state.loadSharing(POST_ID)

  await state.setShares({ channelIds: [CHANNEL_ID], status: `todo` })
  await toasts.list.value.at(-1)?.action?.onAction()

  expect(sent.at(-1)).toEqual({
    channelIds: [CHANNEL_ID],
    status: `posted`,
    url: `https://dev.to/seed/hello`,
    skipReason: null,
    sharedAt: `2026-11-02T09:30:00.000Z`,
    automatic: true,
    error: `Dev.to answered 503 once`,
  })
})

it(`undoes a change on a row with no share by sending status none`, async () => {
  const sent: unknown[] = []
  let current = sharingOf(null, `todo`)
  const request = ((path: string, init?: RequestInit) => {
    if (init?.method === `POST`) {
      const body = JSON.parse(String(init.body))
      sent.push(body)
      current = sharingOf({ ...posted, status: body.status, url: body.url ?? null })
      return Promise.resolve({ ok: true, status: 200, data: { saved: true } })
    }
    expect(path).toBe(`/api/admin/blog/posts/${POST_ID}/sharing`)
    return Promise.resolve({ ok: true, status: 200, data: current })
  }) as unknown as AdminFetch
  const toasts = createToastStore()
  const state = createSharingState(request, toasts)
  await state.loadSharing(POST_ID)

  await state.setShares({
    channelIds: [CHANNEL_ID],
    status: `posted`,
    url: `https://dev.to/seed/hello`,
  })
  await toasts.list.value.at(-1)?.action?.onAction()

  expect(sent.at(-1)).toEqual({
    channelIds: [CHANNEL_ID],
    status: `none`,
  })
})

it(`undoes a change on an existing todo share by sending status todo with its fields`, async () => {
  const sent: unknown[] = []
  const todoShare: BlogShare = {
    ...posted,
    status: `todo`,
    url: null,
    skipReason: null,
    sharedAt: null,
    automatic: false,
    error: `earlier error`,
  }
  let current = sharingOf(todoShare, `todo`)
  const request = ((path: string, init?: RequestInit) => {
    if (init?.method === `POST`) {
      const body = JSON.parse(String(init.body))
      sent.push(body)
      current = sharingOf({
        ...todoShare,
        status: body.status,
        skipReason: body.skipReason ?? null,
      })
      return Promise.resolve({ ok: true, status: 200, data: { saved: true } })
    }
    expect(path).toBe(`/api/admin/blog/posts/${POST_ID}/sharing`)
    return Promise.resolve({ ok: true, status: 200, data: current })
  }) as unknown as AdminFetch
  const toasts = createToastStore()
  const state = createSharingState(request, toasts)
  await state.loadSharing(POST_ID)

  await state.setShares({
    channelIds: [CHANNEL_ID],
    status: `skipped`,
    skipReason: `later`,
  })
  await toasts.list.value.at(-1)?.action?.onAction()

  expect(sent.at(-1)).toEqual({
    channelIds: [CHANNEL_ID],
    status: `todo`,
    url: null,
    skipReason: null,
    sharedAt: null,
    automatic: false,
    error: `earlier error`,
  })
})

it(`tries an automatic post again on its own route, then reads the checklist with the row posting`, async () => {
  const paths: string[] = []
  let current = sharingOf({ ...posted, status: `todo`, url: null, sharedAt: null })
  const request = ((path: string, init?: RequestInit) => {
    paths.push(`${init?.method ?? `GET`} ${path}`)
    if (init?.method === `POST`) {
      current = { ...current, rows: current.rows.map((row) => ({ ...row, posting: true })) }
      return Promise.resolve({ ok: true, status: 202, data: { queued: true } })
    }
    return Promise.resolve({ ok: true, status: 200, data: current })
  }) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)
  expect(state.posting()).toBe(false)

  expect(await state.retryPost(CHANNEL_ID)).toBe(true)

  expect(paths).toEqual([
    `GET /api/admin/blog/posts/${POST_ID}/sharing`,
    `POST /api/admin/blog/posts/${POST_ID}/shares/${CHANNEL_ID}/retry`,
    `GET /api/admin/blog/posts/${POST_ID}/sharing`,
  ])
  expect(state.posting()).toBe(true)
  expect(state.sharing.value.pending).toBeNull()
})

it(`announces Posting again after a failed post is tried again, and Posting… for a first try`, async () => {
  let current = sharingOf({ ...posted, status: `todo`, url: null, sharedAt: null })
  const request = ((_path: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === `POST`
        ? { ok: true, status: 202, data: { queued: true } }
        : { ok: true, status: 200, data: current },
    )) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)

  await state.retryPost(CHANNEL_ID)
  expect(state.sharing.value.announcement).toBe(`Posting again`)

  current = sharingOf({ ...posted, status: `todo`, url: null, sharedAt: null, error: null })
  await state.loadSharing(POST_ID)
  await state.retryPost(CHANNEL_ID)
  expect(state.sharing.value.announcement).toBe(`Posting…`)
})

it(`shows a refused try on its row`, async () => {
  const request = ((_path: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === `POST`
        ? { ok: false, status: 409, error: { message: `Turn on Post automatically first.` } }
        : { ok: true, status: 200, data: sharingOf(posted) },
    )) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)

  expect(await state.retryPost(CHANNEL_ID)).toBe(false)
  expect(state.sharing.value.rowErrors).toEqual({
    [CHANNEL_ID]: `Turn on Post automatically first.`,
  })
})

it(`asks for a copy's numbers on its own route, reads the checklist, announces it and keeps polling while the row is reading`, async () => {
  const paths: string[] = []
  let current = sharingOf(posted)
  const request = ((path: string, init?: RequestInit) => {
    paths.push(`${init?.method ?? `GET`} ${path}`)
    if (init?.method === `POST`) {
      current = { ...current, rows: current.rows.map((row) => ({ ...row, reading: true })) }
      return Promise.resolve({ ok: true, status: 202, data: { queued: true } })
    }
    return Promise.resolve({ ok: true, status: 200, data: current })
  }) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)
  expect(state.posting()).toBe(false)

  expect(await state.readNow(CHANNEL_ID)).toBe(true)

  expect(paths).toEqual([
    `GET /api/admin/blog/posts/${POST_ID}/sharing`,
    `POST /api/admin/blog/posts/${POST_ID}/shares/${CHANNEL_ID}/read`,
    `GET /api/admin/blog/posts/${POST_ID}/sharing`,
  ])
  expect(state.sharing.value.announcement).toBe(`Reading numbers…`)
  expect(state.sharing.value.pending).toBeNull()
  expect(state.posting()).toBe(true)
})

it(`shows a refused reading on its row and announces nothing`, async () => {
  const request = ((_path: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === `POST`
        ? { ok: false, status: 409, error: { message: `Numbers can't be read from this channel.` } }
        : { ok: true, status: 200, data: sharingOf(posted) },
    )) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)

  expect(await state.readNow(CHANNEL_ID)).toBe(false)
  expect(state.sharing.value.rowErrors).toEqual({
    [CHANNEL_ID]: `Numbers can't be read from this channel.`,
  })
  expect(state.sharing.value.announcement).toBe(``)
})

it(`does not report posting while a row only waits for its scheduled copy time`, async () => {
  const scheduledAt = `2026-11-09T10:00:00.000Z`
  let current = sharingOf({ ...posted, status: `todo`, url: null, sharedAt: null, error: null })
  current = {
    ...current,
    rows: current.rows.map((row) => ({ ...row, posting: true, scheduledAt })),
  }
  const request =
    (() => Promise.resolve({ ok: true, status: 200, data: current })) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())
  await state.loadSharing(POST_ID)
  expect(state.posting()).toBe(false)

  current = {
    ...current,
    rows: current.rows.map((row) => ({ ...row, posting: true, scheduledAt: null })),
  }
  await state.loadSharing(POST_ID)
  expect(state.posting()).toBe(true)
})

it(`sends copyDelayDays only for auto-posting devto and hashnode channels and validates it`, async () => {
  const sent: Record<string, unknown>[] = []
  const request = ((path: string, init?: RequestInit) => {
    if (init?.method === `POST`) {
      sent.push(JSON.parse(String(init.body)))
      return Promise.resolve({ ok: true, status: 201, data: { saved: true } })
    }
    if (path === `/api/admin/blog/channels`) {
      return Promise.resolve({
        ok: true,
        status: 200,
        data: { channels: [], linkedinExpiresAt: null, autoPostMissingKeys: {}, livePosts: [] },
      })
    }
    return Promise.resolve({ ok: true, status: 200, data: sharingOf(posted) })
  }) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())

  // Dev.to and Hashnode with autoPost on send the parsed integer.
  for (
    const [kind, address, raw, expected] of [
      [`devto`, `https://dev.to/seed`, `3`, 3],
      [`devto`, `https://dev.to/seed`, `365`, 365],
      [`hashnode`, `https://hashnode.com/@seed`, `3`, 3],
    ] as const
  ) {
    state.openChannel(null)
    state.editChannel({
      ...state.form.value.value,
      name: `${kind}-${raw}`,
      kind,
      address,
      utmSource: `${kind}-${raw}`,
      autoPost: true,
      copyDelayDays: raw,
    })
    expect(state.unsavedChannel()).toBe(true)
    expect(await state.saveChannel()).toBe(true)
    expect(sent.at(-1)).toMatchObject({ kind, copyDelayDays: expected })
  }

  // Dev.to / Hashnode with autoPost off omit copyDelayDays.
  for (const kind of [`devto`, `hashnode`] as const) {
    state.openChannel(null)
    state.editChannel({
      ...state.form.value.value,
      name: `${kind}-manual`,
      kind,
      address: `https://example.com/@seed`,
      utmSource: `${kind}-manual`,
      autoPost: false,
      copyDelayDays: `5`,
    })
    expect(await state.saveChannel()).toBe(true)
    expect(`copyDelayDays` in sent.at(-1)!).toBe(false)
  }

  // Non-full-copy kinds omit copyDelayDays even when autoPost is true.
  for (
    const [kind, address] of [
      [`telegram`, `https://t.me/seed`],
      [`mastodon`, `@seed@mastodon.social`],
      [`bluesky`, `seed.bsky.social`],
      [`linkedin`, `https://www.linkedin.com/in/seed`],
      [`reddit`, `r/seed`],
      [`hackernews`, `news.ycombinator.com`],
      [`newsletter`, `https://example.com/news`],
      [`other`, `https://example.com/other`],
    ] as const
  ) {
    state.openChannel(null)
    state.editChannel({
      ...state.form.value.value,
      name: `ch-${kind}`,
      kind,
      address,
      utmSource: `ch-${kind}`,
      autoPost: true,
      copyDelayDays: `4`,
    })
    expect(await state.saveChannel()).toBe(true)
    expect(`copyDelayDays` in sent.at(-1)!).toBe(false)
  }

  // Invalid values fail with localized error and clear when copyDelayDays, kind, or autoPost changes.
  for (const bad of [``, `-1`, `1.5`, `366`, `abc`, `1e2`]) {
    state.openChannel(null)
    state.editChannel({
      ...state.form.value.value,
      name: `Dev.to`,
      kind: `devto`,
      address: `https://dev.to/seed`,
      utmSource: `devto`,
      autoPost: true,
      copyDelayDays: bad,
    })
    expect(await state.saveChannel()).toBe(false)
    expect(state.form.value.errors.copyDelayDays).toBe(`Enter a whole number from 0 to 365.`)
  }
  state.editChannel({ ...state.form.value.value, copyDelayDays: `2` })
  expect(state.form.value.errors.copyDelayDays).toBeUndefined()

  state.editChannel({ ...state.form.value.value, copyDelayDays: `999` })
  expect(await state.saveChannel()).toBe(false)
  state.editChannel({ ...state.form.value.value, kind: `telegram` })
  expect(state.form.value.errors.copyDelayDays).toBeUndefined()

  state.editChannel({ ...state.form.value.value, kind: `devto`, copyDelayDays: `999` })
  expect(await state.saveChannel()).toBe(false)
  state.editChannel({ ...state.form.value.value, autoPost: false })
  expect(state.form.value.errors.copyDelayDays).toBeUndefined()
})

it(`treats an unopened channel form as clean and refuses to save without sending a request (#4139)`, async () => {
  const calls: string[] = []
  const request = ((path: string) => {
    calls.push(path)
    return Promise.resolve({ ok: true, status: 200, data: sharingOf(posted) })
  }) as unknown as AdminFetch
  const state = createSharingState(request, createToastStore())

  expect(state.form.value.id).toBeUndefined()
  expect(state.unsavedChannel()).toBe(false)
  expect(await state.saveChannel()).toBe(false)
  expect(calls).toEqual([])

  state.openChannel(null)
  state.editChannel({ ...state.form.value.value, name: `Draft` })
  expect(state.unsavedChannel()).toBe(true)

  state.closeChannel()
  expect(state.form.value.id).toBeUndefined()
  expect(state.unsavedChannel()).toBe(false)
  expect(await state.saveChannel()).toBe(false)
  expect(calls).toEqual([])
})
