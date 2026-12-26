import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import {
  BlogVideoError,
  POST_VIDEO_ASSETS,
  type PostVideoDetail,
  PostVideoKind,
  PostVideoStatus,
} from "@domain/blog"
import { FilesOffError } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { apiError } from "../../_testing/api-error.ts"
import type { BlogVideoApproval } from "../../services/blog-video-approval.ts"
import { createAdminRoute } from "./+routes.ts"
import { BLOG_VIDEO_CHUNK_MAX_BYTES, createBlogVideoApprovalRoutes } from "./blog-video-approval.ts"
import { BLOG_VIDEO_REVIEW_BODY_MAX_BYTES } from "./blog-videos.ts"

const POST_ID = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7100`
const ACTOR = { userId: 7, requestId: `req-test-1` }
const VIDEO: PostVideoDetail = {
  id: `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7200`,
  postId: POST_ID,
  kind: PostVideoKind.VIDEO,
  contentType: `video/mp4`,
  size: 1000,
  status: PostVideoStatus.DRAFT,
  cutVersion: 1,
  approvedAt: null,
  approvedByName: null,
  createdAt: `2026-12-01T00:00:00.000Z`,
  updatedAt: `2026-12-01T00:00:00.000Z`,
  title: null,
  description: null,
  chapters: [],
  review: {
    recordingSeconds: 5,
    words: [{ start: 0, end: 1, text: `Hello` }],
    keeps: [{ start: 0, end: 5 }],
    cuts: [],
    chapters: [],
    shorts: [],
    titles: [],
  },
  changesRequested: null,
  publishAt: null,
  captions: false,
  thumbnail: false,
  thumbnailCandidates: [],
  sends: [],
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

/** The operator area with the approval routes over a fake service that records every call. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = buildAuthData({
    user: { id: 7, role: UserRole.OPERATOR },
  }),
  fail: Error | null = null,
  fileSize = 1000,
) {
  const calls: unknown[][] = []
  const answer = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve({ video: VIDEO })
  }
  const approval: BlogVideoApproval = {
    list: (postId) => (calls.push([`list`, postId]), Promise.resolve({ videos: [VIDEO] })),
    editDraft: answer(`editDraft`),
    approve: answer(`approve`),
    withdraw: answer(`withdraw`),
    requestChanges: answer(`requestChanges`),
    cancelChanges: answer(`cancelChanges`),
    replaceAsset: answer(`replaceAsset`),
    chooseThumbnail: answer(`chooseThumbnail`),
    readThumbnailCandidate(postId, kind, name) {
      calls.push([`readThumbnailCandidate`, postId, kind, name])
      return fail ? Promise.reject(fail) : Promise.resolve({ contentType: `image/png`, bytes: PNG })
    },
    readFile(postId, kind, pick) {
      calls.push([`readFile`, postId, kind])
      if (fail) return Promise.reject(fail)
      const range = pick(fileSize)
      // The byte at position i is i % 251, so a test can tell which bytes came back.
      const bytes = range === null ? new Uint8Array() : Uint8Array.from(
        { length: range.end - range.start + 1 },
        (_, i) => (range.start + i) % 251,
      )
      return Promise.resolve({ contentType: `video/mp4`, size: fileSize, range, bytes })
    },
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createBlogVideoApprovalRoutes({ limit: passThrough, approval })],
  })
  return { app: mountRoute(`/admin`, route, auth), calls }
}

/** Sends `body` as JSON, or as it is when it is bytes. */
function request(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/blog${path}`, {
    method,
    headers: { ...headers },
    body: body === undefined
      ? undefined
      : body instanceof Uint8Array
      ? body as Uint8Array<ArrayBuffer>
      : JSON.stringify(body),
  })
}

const BASE = `/posts/${POST_ID}/videos`
const TEXT = { title: `A title`, description: `Words`, chapters: [] }
const CHANGES = { cutVersion: 1, cuts: [], short: { start: 20, end: 60 } }
const bytes = (text: string) => new TextEncoder().encode(text)
const VTT = bytes(`WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n`)
const SRT = bytes(`1\n00:00:00,000 --> 00:00:01,000\nHello\n`)
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1])
const as = (type: string) => ({ ...sameOriginHeaders, "content-type": type })

/** Every approval path, each with a body it accepts. */
const ROUTES: { method: string; path: string; body?: unknown; type?: string; ok?: number }[] = [
  { method: `GET`, path: BASE },
  { method: `GET`, path: `${BASE}/video/file`, ok: 206 },
  { method: `PUT`, path: `${BASE}/video`, body: TEXT },
  { method: `POST`, path: `${BASE}/video/approve`, body: { cutVersion: 1 } },
  { method: `POST`, path: `${BASE}/video/withdraw` },
  { method: `PUT`, path: `${BASE}/video/changes`, body: CHANGES },
  { method: `DELETE`, path: `${BASE}/video/changes` },
  { method: `PUT`, path: `${BASE}/video/captions`, body: VTT, type: `text/vtt` },
  { method: `PUT`, path: `${BASE}/video/thumbnail`, body: PNG, type: `image/png` },
  { method: `GET`, path: `${BASE}/video/thumbnail-candidates/thumb-1` },
  {
    method: `POST`,
    path: `${BASE}/video/thumbnail-candidates/thumb-1/choose`,
    body: { cutVersion: 1 },
  },
]

/**
 * A body of `size` bytes as a stream, with the count of bytes the server pulled from it, so a test
 * can prove a refusal read none of it.
 */
function counted(size: number) {
  const read = { bytes: 0 }
  let left = size
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (left === 0) return controller.close()
      const chunk = new Uint8Array(Math.min(64 * 1024, left))
      left -= chunk.length
      read.bytes += chunk.length
      controller.enqueue(chunk)
    },
  }, { highWaterMark: 0 })
  return { body, read }
}

describe(`operator area: video approval routes`, () => {
  for (const route of ROUTES) {
    const headers = route.type ? as(route.type) : sameOriginHeaders
    it(`answers 404 to a viewer on ${route.method} ${route.path} and calls nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls } = buildApp(viewer)
      const response = await request(app, route.method, route.path, route.body, headers)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
    })

    it(`answers 401 without a session on ${route.method} ${route.path}, an upload token or not`, async () => {
      const { app, calls } = buildApp(null)
      const response = await request(app, route.method, route.path, route.body, {
        ...sameOriginWithoutCookieHeaders,
        ...(route.type ? { "content-type": route.type } : {}),
        authorization: `Bearer tpu_${`a`.repeat(43)}`,
      })

      expect(response.status).toBe(401)
      expect(calls).toEqual([])
    })

    it(`answers an operator on ${route.method} ${route.path}`, async () => {
      const { app } = buildApp()
      const response = await request(app, route.method, route.path, route.body, headers)

      expect(response.status).toBe(route.ok ?? 200)
    })

    if (route.method !== `GET`) {
      it(`refuses an operator's cross-site ${route.method} ${route.path} with 403`, async () => {
        const { app, calls } = buildApp()
        const response = await request(app, route.method, route.path, route.body, {
          ...crossSiteHeaders,
          ...(route.type ? { "content-type": route.type } : {}),
        })

        expect(response.status).toBe(403)
        expect(calls).toEqual([])
      })
    }
  }

  it(`answers a candidate's whole image, sandboxed and never cached`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `GET`, `${BASE}/video/thumbnail-candidates/thumb-2-text`)

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect([
      `content-type`,
      `x-content-type-options`,
      `content-security-policy`,
      `cache-control`,
    ].map((name) => response.headers.get(name))).toEqual([
      `image/png`,
      `nosniff`,
      `sandbox; default-src 'none'`,
      `no-store`,
    ])
    expect(calls).toEqual([
      [`readThumbnailCandidate`, POST_ID, PostVideoKind.VIDEO, `thumb-2-text`],
    ])
  })

  it(`passes a choice's post, kind, name, body and operator to the service`, async () => {
    const { app, calls } = buildApp()
    const response = await request(
      app,
      `POST`,
      `${BASE}/video/thumbnail-candidates/thumb-3/choose`,
      { cutVersion: 4 },
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ video: VIDEO })
    expect(calls).toEqual([
      [`chooseThumbnail`, POST_ID, PostVideoKind.VIDEO, `thumb-3`, { cutVersion: 4 }, ACTOR],
    ])
  })

  it(`passes the captions' bytes and bare type, and a thumbnail's, to the service`, async () => {
    const { app, calls } = buildApp()
    const captions = await request(
      app,
      `PUT`,
      `${BASE}/short/captions`,
      VTT,
      as(`text/vtt; charset=utf-8`),
    )
    const png = await request(app, `PUT`, `${BASE}/video/thumbnail`, PNG, as(`image/png`))
    const jpeg = await request(app, `PUT`, `${BASE}/video/thumbnail`, JPEG, as(`Image/JPEG`))

    expect([captions.status, png.status, jpeg.status]).toEqual([200, 200, 200])
    expect(await captions.json()).toEqual({ video: VIDEO })
    expect(calls).toEqual([
      [`replaceAsset`, POST_ID, PostVideoKind.SHORT, `captions`, {
        bytes: VTT,
        contentType: `text/vtt`,
      }, ACTOR],
      [`replaceAsset`, POST_ID, PostVideoKind.VIDEO, `thumbnail`, {
        bytes: PNG,
        contentType: `image/png`,
      }, ACTOR],
      [`replaceAsset`, POST_ID, PostVideoKind.VIDEO, `thumbnail`, {
        bytes: JPEG,
        contentType: `image/jpeg`,
      }, ACTOR],
    ])
  })

  for (
    const [name, path, body, type] of [
      [`captions without a type`, `captions`, VTT, ``],
      [`captions sent as SRT's type`, `captions`, VTT, `application/x-subrip`],
      [`a thumbnail sent as WebP`, `thumbnail`, PNG, `image/webp`],
      [`a thumbnail sent as captions`, `thumbnail`, VTT, `text/vtt`],
    ] as const
  ) {
    it(`refuses ${name} with 415 FILE_TYPE and calls nothing`, async () => {
      const { app, calls } = buildApp()
      const response = await request(app, `PUT`, `${BASE}/video/${path}`, body, as(type))

      expect([response.status, (await apiError(response)).reason]).toEqual([415, `FILE_TYPE`])
      expect(calls).toEqual([])
    })
  }

  for (
    const [name, path, body, type] of [
      [`SRT bytes sent as text/vtt`, `captions`, SRT, `text/vtt`],
      [`a PNG sent as image/jpeg`, `thumbnail`, PNG, `image/jpeg`],
      [`an empty captions body`, `captions`, new Uint8Array(), `text/vtt`],
      [`an empty thumbnail body`, `thumbnail`, new Uint8Array(), `image/png`],
    ] as const
  ) {
    it(`refuses ${name} with 422 FILE_CONTENT and calls nothing`, async () => {
      const { app, calls } = buildApp()
      const response = await request(app, `PUT`, `${BASE}/video/${path}`, body, as(type))

      expect([response.status, (await apiError(response)).reason]).toEqual([422, `FILE_CONTENT`])
      expect(calls).toEqual([])
    })
  }

  for (const [asset, type] of [[`captions`, `text/vtt`], [`thumbnail`, `image/png`]] as const) {
    const cap = POST_VIDEO_ASSETS[asset].maxBytes

    it(`refuses ${asset} whose Content-Length is over ${cap} bytes with 413 without reading the body`, async () => {
      const { app, calls } = buildApp()
      const { body, read } = counted(cap + 1)
      const response = await app.request(`${API_URL}/admin/blog${BASE}/video/${asset}`, {
        method: `PUT`,
        headers: { ...as(type), "content-length": String(cap + 1) },
        body,
      })

      expect([response.status, (await apiError(response)).reason]).toEqual([
        413,
        `FILE_TOO_LARGE`,
      ])
      expect(read.bytes).toBe(0)
      expect(calls).toEqual([])
    })

    it(`refuses ${asset} over ${cap} bytes sent without a Content-Length with 413`, async () => {
      const { app, calls } = buildApp()
      const response = await app.request(`${API_URL}/admin/blog${BASE}/video/${asset}`, {
        method: `PUT`,
        headers: as(type),
        body: counted(cap + 1).body,
      })

      expect([response.status, (await apiError(response)).reason]).toEqual([
        413,
        `FILE_TOO_LARGE`,
      ])
      expect(calls).toEqual([])
    })
  }

  it(`refuses captions for a kind other than video or short with 400 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `PUT`, `${BASE}/film/captions`, VTT, as(`text/vtt`))

    expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect(calls).toEqual([])
  })

  it(`refuses captions for a post id that is no UUID with 404 POST_NOT_FOUND`, async () => {
    const { app, calls } = buildApp()
    const response = await request(
      app,
      `PUT`,
      `/posts/not-a-uuid/videos/video/captions`,
      VTT,
      as(`text/vtt`),
    )

    expect([response.status, (await apiError(response)).reason]).toEqual([404, `POST_NOT_FOUND`])
    expect(calls).toEqual([])
  })

  it(`answers a thumbnail while files are off with 409 FILES_OFF`, async () => {
    const { app } = buildApp(undefined, new FilesOffError())
    const response = await request(app, `PUT`, `${BASE}/video/thumbnail`, PNG, as(`image/png`))

    expect([response.status, (await apiError(response)).reason]).toEqual([409, `FILES_OFF`])
  })

  it(`answers the service's VIDEO_ALREADY_SENT on captions with 409 and that reason`, async () => {
    const { app } = buildApp(undefined, new BlogVideoError(`VIDEO_ALREADY_SENT`, `Refused`))
    const response = await request(app, `PUT`, `${BASE}/video/captions`, VTT, as(`text/vtt`))

    expect([response.status, (await apiError(response)).reason]).toEqual([
      409,
      `VIDEO_ALREADY_SENT`,
    ])
  })

  it(`passes the post, kind, body and operator to the service`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `GET`, BASE)
    expect(await response.json()).toEqual({ videos: [VIDEO] })
    await request(app, `PUT`, `${BASE}/short`, TEXT)
    await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 2 })
    await request(app, `POST`, `${BASE}/short/withdraw`)
    const changed = await request(app, `PUT`, `${BASE}/video/changes`, CHANGES)
    const cancelled = await request(app, `DELETE`, `${BASE}/short/changes`)

    expect([await changed.json(), await cancelled.json()]).toEqual([
      { video: VIDEO },
      { video: VIDEO },
    ])
    expect(calls).toEqual([
      [`list`, POST_ID],
      [`editDraft`, POST_ID, PostVideoKind.SHORT, TEXT, ACTOR],
      [`approve`, POST_ID, PostVideoKind.VIDEO, { cutVersion: 2 }, ACTOR],
      [`withdraw`, POST_ID, PostVideoKind.SHORT, ACTOR],
      [`requestChanges`, POST_ID, PostVideoKind.VIDEO, CHANGES, ACTOR],
      [`cancelChanges`, POST_ID, PostVideoKind.SHORT, ACTOR],
    ])
  })

  it(`takes a requested change over the draft's cap and refuses one over ${BLOG_VIDEO_REVIEW_BODY_MAX_BYTES} bytes with 400`, async () => {
    const { app, calls } = buildApp()
    const put = (pad: number) =>
      request(app, `PUT`, `${BASE}/video/changes`, { pad: `x`.repeat(pad) })
    expect((await put(1024 * 1024)).status).toBe(200)
    const refused = await put(BLOG_VIDEO_REVIEW_BODY_MAX_BYTES)

    expect([refused.status, (await apiError(refused)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect(calls).toHaveLength(1)
  })

  it(`refuses a requested change and its cancel for a kind other than video or short with 400`, async () => {
    const { app, calls } = buildApp()
    for (const [method, body] of [[`PUT`, CHANGES], [`DELETE`, undefined]] as const) {
      const response = await request(app, method, `${BASE}/film/changes`, body)

      expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    }
    expect(calls).toEqual([])
  })

  it(`answers a requested change the service refuses with 400 and the field it names`, async () => {
    const error = new BlogVideoError(`INVALID_REQUEST`, `Refused`, {
      short: { code: `min`, values: { rule: 30 } },
    })
    const { app } = buildApp(undefined, error)
    const response = await request(app, `PUT`, `${BASE}/video/changes`, CHANGES)

    expect(response.status).toBe(400)
    expect(await response.text()).toContain(`"short"`)
  })

  for (const kind of [`video`, `short`]) {
    it(`answers approve of the ${kind} while changes are requested with 409 VIDEO_CHANGES_REQUESTED`, async () => {
      const { app } = buildApp(undefined, new BlogVideoError(`VIDEO_CHANGES_REQUESTED`, `Refused`))
      const response = await request(app, `POST`, `${BASE}/${kind}/approve`, { cutVersion: 1 })

      expect([response.status, (await apiError(response)).reason]).toEqual([
        409,
        `VIDEO_CHANGES_REQUESTED`,
      ])
    })
  }

  it(`refuses an operator's cross-site approve with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 1 }, {
      ...crossSiteHeaders,
    })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`answers a kind other than video or short 400 and a post id that is no UUID 404`, async () => {
    const { app, calls } = buildApp()
    const kind = await request(app, `POST`, `${BASE}/film/withdraw`)
    const post = await request(app, `GET`, `/posts/not-a-uuid/videos`)

    expect([kind.status, (await apiError(kind)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect([post.status, (await apiError(post)).reason]).toEqual([404, `POST_NOT_FOUND`])
    expect(calls).toEqual([])
  })

  /** The file route's answer to `range` over a file of `size` bytes. */
  const file = (range: string | null, size = 1000, path = `${BASE}/video/file`) => {
    const { app, calls } = buildApp(undefined, null, size)
    const headers: Record<string, string> = { ...sameOriginHeaders }
    if (range !== null) headers.range = range
    return Promise.resolve(request(app, `GET`, path, undefined, headers)).then((response) => ({
      response,
      calls,
    }))
  }
  const expectBytes = async (response: Response, start: number, end: number) => {
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      Uint8Array.from({ length: end - start + 1 }, (_, i) => (start + i) % 251),
    )
  }

  it(`answers bytes=0-99 of a 1000-byte file with 206 and exactly those bytes`, async () => {
    const { response } = await file(`bytes=0-99`)

    expect(response.status).toBe(206)
    expect(response.headers.get(`content-range`)).toBe(`bytes 0-99/1000`)
    expect(response.headers.get(`content-length`)).toBe(`100`)
    expect(response.headers.get(`accept-ranges`)).toBe(`bytes`)
    expect(response.headers.get(`content-type`)).toBe(`video/mp4`)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(response.headers.get(`content-security-policy`)).toBe(`sandbox; default-src 'none'`)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    await expectBytes(response, 0, 99)
  })

  it(`answers an open-ended range from the middle with the rest of the file`, async () => {
    const { response } = await file(`bytes=900-`)

    expect([response.status, response.headers.get(`content-range`)]).toEqual([
      206,
      `bytes 900-999/1000`,
    ])
    await expectBytes(response, 900, 999)
  })

  it(`answers bytes=0- of a file over the cap with exactly the cap`, async () => {
    const size = BLOG_VIDEO_CHUNK_MAX_BYTES * 2 + 10
    const { response } = await file(`bytes=0-`, size)

    expect([response.status, response.headers.get(`content-range`)]).toEqual([
      206,
      `bytes 0-${BLOG_VIDEO_CHUNK_MAX_BYTES - 1}/${size}`,
    ])
    expect((await response.arrayBuffer()).byteLength).toBe(BLOG_VIDEO_CHUNK_MAX_BYTES)
  })

  it(`answers bytes=-4 with the last four bytes`, async () => {
    const { response } = await file(`bytes=-4`)

    expect([response.status, response.headers.get(`content-range`)]).toEqual([
      206,
      `bytes 996-999/1000`,
    ])
    await expectBytes(response, 996, 999)
  })

  it(`answers a range past the end with 416, bytes */size and no body`, async () => {
    const { response } = await file(`bytes=2000-`)

    expect(response.status).toBe(416)
    expect(response.headers.get(`content-range`)).toBe(`bytes */1000`)
    expect(response.headers.get(`accept-ranges`)).toBe(`bytes`)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect((await response.arrayBuffer()).byteLength).toBe(0)
  })

  for (const range of [null, `bytes=abc`, `items=0-9`, `bytes=0-1,5-6`, `bytes=9-2`]) {
    it(`treats the Range ${range === null ? `being absent` : `"${range}"`} as bytes=0-: the first capped chunk`, async () => {
      const size = BLOG_VIDEO_CHUNK_MAX_BYTES + 5
      const { response } = await file(range, size)

      expect([response.status, response.headers.get(`content-range`)]).toEqual([
        206,
        `bytes 0-${BLOG_VIDEO_CHUNK_MAX_BYTES - 1}/${size}`,
      ])
      expect((await response.arrayBuffer()).byteLength).toBe(BLOG_VIDEO_CHUNK_MAX_BYTES)
    })
  }

  it(`answers the file of a post and kind that do not exist with the service's 404 reasons`, async () => {
    for (const reason of [`POST_NOT_FOUND`, `VIDEO_NOT_FOUND`] as const) {
      const { app } = buildApp(undefined, new BlogVideoError(reason, `Refused`))
      const response = await request(app, `GET`, `${BASE}/video/file`)

      expect([response.status, (await apiError(response)).reason]).toEqual([404, reason])
    }
  })

  it(`answers the file while files are off with 409 FILES_OFF`, async () => {
    const { app } = buildApp(undefined, new FilesOffError())
    const response = await request(app, `GET`, `${BASE}/video/file`)

    expect([response.status, (await apiError(response)).reason]).toEqual([409, `FILES_OFF`])
  })

  it(`answers the file of a bad kind 400 and of a post id that is no UUID 404, calling nothing`, async () => {
    const kind = await file(null, 1000, `${BASE}/film/file`)
    const post = await file(null, 1000, `/posts/not-a-uuid/videos/video/file`)

    expect([kind.response.status, (await apiError(kind.response)).reason]).toEqual([
      400,
      `INVALID_REQUEST`,
    ])
    expect([post.response.status, (await apiError(post.response)).reason]).toEqual([
      404,
      `POST_NOT_FOUND`,
    ])
    expect([...kind.calls, ...post.calls]).toEqual([])
  })

  it(`answers a body that is not JSON 400 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`${API_URL}/admin/blog${BASE}/video/approve`, {
      method: `POST`,
      headers: { ...sameOriginHeaders },
      body: `{cutVersion`,
    })

    expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect(calls).toEqual([])
  })

  for (
    const code of [
      `VIDEO_NOT_DRAFT`,
      `VIDEO_CUT_CHANGED`,
      `VIDEO_NO_REVIEW`,
      `VIDEO_NOT_APPROVED`,
      `VIDEO_ALREADY_SENT`,
    ] as const
  ) {
    it(`answers the service's ${code} with 409 and that reason`, async () => {
      const { app } = buildApp(undefined, new BlogVideoError(code, `Refused`))
      const response = await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 1 })

      expect([response.status, (await apiError(response)).reason]).toEqual([409, code])
    })
  }
})
