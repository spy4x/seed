import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono, type MiddlewareHandler } from "hono"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import {
  BlogVideoError,
  type BlogVideoErrorCode,
  type PostVideo,
  PostVideoKind,
} from "@domain/blog"
import { mintApiToken } from "@server/api-tokens/api-tokens.ts"
import type { FoundBlogUploadToken } from "@server/blog/upload-tokens.ts"
import { FilesOffError } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { apiError } from "../../_testing/api-error.ts"
import {
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminHostGate } from "../../middlewares/admin-host.ts"
import type { AppDbBase } from "../../services/db-base.ts"
import { createBlogUploadTokens } from "../../services/blog-upload-tokens.ts"
import type { BlogVideoApproval } from "../../services/blog-video-approval.ts"
import type { BlogVideos } from "../../services/blog-videos.ts"
import { createAdminRoute } from "./+routes.ts"
import { createBlogVideoApprovalRoutes } from "./blog-video-approval.ts"
import {
  BLOG_VIDEO_BODY_MAX_BYTES,
  BLOG_VIDEO_DRAFT_BODY_MAX_BYTES,
  BLOG_VIDEO_REVIEW_BODY_MAX_BYTES,
  createBlogVideosRoute,
} from "./blog-videos.ts"

const KEY = `test-only-api-token-key-0123456789abcdef`
const ADMIN = `http://admin.example.com/api`
const POST_ID = `0190f5a1-0000-7000-8000-000000000001`
const TOKEN_ID = `0190f5a1-0000-7000-8000-0000000000aa`
const START = `/admin/blog/posts/${POST_ID}/videos/video/uploads`
const BODY = JSON.stringify({ contentType: `video/mp4`, size: 1000 })
const EDIT_LIST_PATH = `/admin/blog/posts/${POST_ID}/videos/video/edit-list`
/** A post whose cut has no requested changes: the fake service refuses it. */
const NOTHING_REQUESTED = `0190f5a1-0000-7000-8000-000000000002`
const REQUESTED = {
  cutVersion: 2,
  recordingSeconds: 104,
  editList: {
    cuts: [],
    chapters: [{ start: 0, title: `Start` }],
    shorts: [{ start: 20, end: 60, title: `The short` }],
  },
}

const BLOG_VIDEO_CODES = [
  `INVALID_REQUEST`,
  `VIDEO_NOT_FOUND`,
  `VIDEO_CUT_CHANGED`,
  `VIDEO_NOT_DRAFT`,
] as const

const live = await mintApiToken(KEY, `tpu_`)
const revoked = await mintApiToken(KEY, `tpu_`)
const expired = await mintApiToken(KEY, `tpu_`)
const unknown = await mintApiToken(KEY, `tpu_`)
const personal = await mintApiToken(KEY)

/**
 * The API as `index.ts` and `mount.ts` build it around these routes: the admin host gate, the upload
 * routes at `/admin/blog`, then the operator area with a stand-in module and the approval routes.
 * `session` is what `parseAuth` would leave from the request's cookie. The token lookup is the real
 * one over a fake table.
 */
function buildApp(session: APIContext["Variables"]["auth"] = null) {
  const calls: unknown[][] = []
  const finds: string[] = []
  const audits: unknown[][] = []
  const limits: string[] = []
  const rows = new Map<string, FoundBlogUploadToken>([
    [live.hash, { token: { id: TOKEN_ID, createdBy: 7 }, refused: null }],
    [revoked.hash, { token: { id: TOKEN_ID, createdBy: 7 }, refused: `revoked` }],
    [expired.hash, { token: { id: TOKEN_ID, createdBy: 7 }, refused: `expired` }],
  ])
  const db = {
    blogUploadTokens: {
      find: (hash: string) => (finds.push(hash), Promise.resolve(rows.get(hash) ?? null)),
      audit: (...args: unknown[]) => (audits.push(args.slice(0, 3)), Promise.resolve()),
      touch: () => Promise.resolve(),
    },
  } as unknown as AppDbBase
  const tokens = createBlogUploadTokens({
    db,
    key: KEY,
    checkPassword: () => Promise.resolve(true),
    countPasswordCheck: (_userId, check) => check(),
    mayAuditRefusal: () => Promise.resolve(true),
    logError: () => {},
  })
  const videos: BlogVideos = {
    start: (
      target,
      body,
    ) => (calls.push([`start`, target, body]),
      Promise.resolve({ uploadId: `u1`, partSize: 8, partCount: 1 })),
    parts: (target, uploadId) => (calls.push([`parts`, target, uploadId]),
      Promise.resolve({
        uploadId,
        partSize: 8,
        partCount: 1,
        stored: [],
        missing: [],
        expiresIn: 300,
      })),
    complete: (
      target,
      uploadId,
    ) => (calls.push([`complete`, target, uploadId]),
      Promise.reject(new BlogVideoError(`PARTS_MISSING`, `missing`, undefined, { missing: [1] }))),
    abort: (target, uploadId) => (calls.push([`abort`, target, uploadId]), Promise.resolve()),
    sendState: (
      slug,
      tokenId,
    ) => (calls.push([`sendState`, slug, tokenId]),
      Promise.resolve({ postId: POST_ID, videos: [], uploads: [] })),
    writeDraftText: (
      target,
      body,
    ) => (calls.push([`writeDraftText`, target, body]),
      Promise.resolve({ video: {} as PostVideo })),
    writeReview: (target, body) => {
      calls.push([`writeReview`, target, body])
      const code = (body as { fail?: BlogVideoErrorCode }).fail
      return code
        ? Promise.reject(new BlogVideoError(code, code))
        : Promise.resolve({ video: {} as PostVideo })
    },
    writeCaptions: (target, cutVersion, file) => {
      calls.push([`writeCaptions`, target, cutVersion, file.contentType, file.bytes.length])
      // A body that names a code makes the service refuse with it.
      const code = (BLOG_VIDEO_CODES as readonly string[])
        .find((c) => new TextDecoder().decode(file.bytes).includes(c))
      return code
        ? Promise.reject(new BlogVideoError(code as BlogVideoErrorCode, code))
        : Promise.resolve({ video: {} as PostVideo })
    },
    writeThumbnailCandidate: (target, name, cutVersion, file) => {
      calls.push([
        `writeThumbnailCandidate`,
        target,
        name,
        cutVersion,
        file.contentType,
        file.bytes.length,
      ])
      return Promise.resolve({ video: {} as PostVideo })
    },
    requestedEditList: (target) => {
      calls.push([`requestedEditList`, target])
      return target.postId === NOTHING_REQUESTED
        ? Promise.reject(new BlogVideoError(`VIDEO_NOT_FOUND`, `No changes are requested`))
        : Promise.resolve(REQUESTED)
    },
  }
  const limit = (name: string): MiddlewareHandler => async (_c, next) => {
    limits.push(name)
    await next()
  }
  const app = new Hono<APIContext>().basePath(`/api`)
  app.use(`*`, async (c, next) => {
    c.set(`requestId`, `req-test-1`)
    c.set(`auth`, session)
    await next()
  })
  app.use(`*`, createAdminHostGate(`admin.example.com`))
  app.route(
    `/admin/blog`,
    createBlogVideosRoute({
      authenticate: tokens.authenticate,
      videos,
      limitByIp: limit(`ip`),
      limitByToken: limit(`token`),
    }),
  )
  const reached = new Hono<APIContext>()
    .get(`/users`, (c) => c.json({ reached: true }))
    .get(`/blog/upload-tokens`, (c) => c.json({ reached: true }))
    .post(`/blog/posts`, (c) => c.json({ reached: true }))
  const approval = {
    replaceAsset: (
      ...args: unknown[]
    ) => (calls.push([`replaceAsset`, ...args.slice(0, 3)]),
      Promise.resolve({ video: {} as PostVideo })),
    requestChanges: (
      postId: string,
    ) => (calls.push([`requestChanges`, postId]), Promise.resolve({ video: {} })),
    cancelChanges: (
      postId: string,
    ) => (calls.push([`cancelChanges`, postId]), Promise.resolve({ video: {} })),
  } as unknown as BlogVideoApproval
  app.route(
    `/admin`,
    createAdminRoute({
      auth: testSessionGuards(),
      mutationGuards: testMutationGuards,
      modules: [reached, createBlogVideoApprovalRoutes({ limit: limit(`operator`), approval })],
    }),
  )
  return { app, calls, finds, audits, limits }
}

function send(
  app: Hono<APIContext>,
  path: string,
  { method = `POST`, token, body = BODY, base = ADMIN, headers = {} }: {
    method?: string
    token?: string
    body?: string | null
    base?: string
    headers?: Record<string, string>
  } = {},
) {
  return app.request(`${base}${path}`, {
    method,
    headers: {
      ...(body === null ? {} : { "content-type": `application/json` }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: method === `GET` || method === `DELETE` || body === null ? undefined : body,
  })
}

const operator = () =>
  buildAuthData({ user: { id: 7, role: UserRole.OPERATOR, mfa: 2 }, session: { secondFactor: 2 } })

describe(`blog video upload routes: who may call them`, () => {
  // One row per caller: what it sends, and whether the upload service is reached.
  const REFUSED: { name: string; token?: string; session?: boolean; looksUp: boolean }[] = [
    { name: `no token`, looksUp: false },
    { name: `an operator's session cookie and no token`, session: true, looksUp: false },
    { name: `a personal API token`, token: personal.secret, looksUp: false },
    { name: `a malformed upload token`, token: `tpu_short`, looksUp: false },
    { name: `an upload token nobody has`, token: unknown.secret, looksUp: true },
    { name: `a revoked upload token`, token: revoked.secret, looksUp: true },
    { name: `an expired upload token`, token: expired.secret, looksUp: true },
  ]
  for (const row of REFUSED) {
    it(`refuses ${row.name} with 401 TOKEN_INVALID before an upload or the edit list`, async () => {
      for (const [method, path] of [[`POST`, START], [`GET`, EDIT_LIST_PATH]]) {
        const { app, calls, finds, limits } = buildApp(row.session ? operator() : null)
        const response = await send(app, path, {
          method,
          token: row.token,
          headers: row.session ? { cookie: `sessionIdToken=1:token` } : {},
        })

        expect({ path, status: response.status }).toEqual({ path, status: 401 })
        expect((await apiError(response)).reason).toBe(`TOKEN_INVALID`)
        expect(response.headers.get(`www-authenticate`)).toContain(`Bearer`)
        expect(calls).toEqual([])
        expect(finds.length).toBe(row.looksUp ? 1 : 0)
        // A refusal spends the address's budget, never a token's.
        expect(limits).toEqual([`ip`])
      }
    })
  }

  it(`audits a revoked and an expired token's refusal on its maker, and a token nobody has not at all`, async () => {
    for (
      const [secret, reason] of [[revoked.secret, `reason=revoked`], [
        expired.secret,
        `reason=expired`,
      ]] as const
    ) {
      const { app, audits } = buildApp()
      await send(app, START, { token: secret })
      expect(audits).toEqual([[TOKEN_ID, AuthAuditEventType.BLOG_UPLOAD_TOKEN_REFUSED, reason]])
    }
    const { app, audits } = buildApp()
    await send(app, START, { token: unknown.secret })
    expect(audits).toEqual([])
  })

  it(`lets a live upload token start an upload, spending only the token's budget`, async () => {
    const { app, calls, limits } = buildApp()
    const response = await send(app, START, { token: live.secret })

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ uploadId: `u1`, partSize: 8, partCount: 1 })
    expect(calls).toEqual([[`start`, {
      postId: POST_ID,
      kind: PostVideoKind.VIDEO,
      tokenId: TOKEN_ID,
    }, { contentType: `video/mp4`, size: 1000 }]])
    expect(limits).toEqual([`token`])
  })

  it(`answers 404 on the web app's host, before any token is read`, async () => {
    const { app, calls, finds } = buildApp()
    const response = await send(app, START, {
      token: live.secret,
      base: `http://app.example.com/api`,
    })

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
    expect(finds).toEqual([])
  })

  it(`opens no other admin route: with a live upload token they answer as with no credentials at all`, async () => {
    for (
      const [method, path] of [
        [`GET`, `/admin/users`],
        [`GET`, `/admin/blog/upload-tokens`],
        [`POST`, `/admin/blog/posts`],
        // The operator-only approval routes of the same post's video.
        [`GET`, `/admin/blog/posts/${POST_ID}/videos`],
        [`PUT`, `/admin/blog/posts/${POST_ID}/videos/video`],
        [`POST`, `/admin/blog/posts/${POST_ID}/videos/video/approve`],
        [`POST`, `/admin/blog/posts/${POST_ID}/videos/video/withdraw`],
        [`PUT`, `/admin/blog/posts/${POST_ID}/videos/video/captions`],
        [`PUT`, `/admin/blog/posts/${POST_ID}/videos/video/thumbnail`],
      ]
    ) {
      const withToken = await send(buildApp().app, path, { method, token: live.secret })
      const without = await send(buildApp().app, path, { method })

      expect({ path, status: withToken.status }).toEqual({ path, status: 401 })
      expect(await withToken.json()).toEqual(await without.json())
    }
  })

  // https://github.com/spy4x/seed/issues/2481
  it(`leaves an operator's captions upload to the operator area`, async () => {
    const session = buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })
    const { app, calls, finds, limits } = buildApp(session)
    const response = await send(app, `/admin/blog/posts/${POST_ID}/videos/video/captions`, {
      method: `PUT`,
      body: `WEBVTT\n`,
      headers: { ...sameOriginHeaders, "content-type": `text/vtt` },
    })

    expect(response.status).toBe(200)
    expect(calls).toEqual([[`replaceAsset`, POST_ID, PostVideoKind.VIDEO, `captions`]])
    expect(finds).toEqual([])
    expect(limits).toEqual([`operator`])
  })
})

describe(`blog video upload routes: the requested edit list`, () => {
  const get = (app: Hono<APIContext>, path = EDIT_LIST_PATH, token = live.secret) =>
    send(app, path, { method: `GET`, token })

  it(`gives a live upload token the list, uncached, spending the token's budget`, async () => {
    const { app, calls, limits } = buildApp()
    const response = await get(app)

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual(REQUESTED)
    expect(calls).toEqual([[`requestedEditList`, {
      postId: POST_ID,
      kind: PostVideoKind.VIDEO,
      tokenId: TOKEN_ID,
    }]])
    expect(limits).toEqual([`token`])
  })

  for (
    const [name, part, instead, status, reason] of [
      [`a cut with nothing requested`, POST_ID, NOTHING_REQUESTED, 404, `VIDEO_NOT_FOUND`],
      [`a post id that is no UUID`, POST_ID, `42`, 404, `POST_NOT_FOUND`],
      [`a kind other than video or short`, `/video/`, `/long/`, 400, `INVALID_REQUEST`],
    ] as const
  ) {
    it(`answers ${name} ${status} ${reason}`, async () => {
      const { app } = buildApp()
      const response = await get(app, EDIT_LIST_PATH.replace(part, instead))

      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(reason)
    })
  }

  it(`leaves an operator's request and cancel of changes to the operator area`, async () => {
    const session = buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })
    for (const [method, call] of [[`PUT`, `requestChanges`], [`DELETE`, `cancelChanges`]]) {
      const { app, calls, finds } = buildApp(session)
      const response = await send(app, `/admin/blog/posts/${POST_ID}/videos/video/changes`, {
        method,
        body: `{}`,
        headers: sameOriginHeaders,
      })

      expect({ method, status: response.status }).toEqual({ method, status: 200 })
      expect(calls).toEqual([[call, POST_ID]])
      expect(finds).toEqual([])
    }
  })
})

describe(`blog video upload routes: requests`, () => {
  it(`passes the parts, complete and abort calls the post, kind, token and upload id`, async () => {
    const { app, calls } = buildApp()
    const short = `/admin/blog/posts/${POST_ID}/videos/short/uploads/u1`
    const parts = await send(app, `${short}/parts`, { method: `GET`, token: live.secret })
    const aborted = await send(app, short, { method: `DELETE`, token: live.secret })

    expect(parts.status).toBe(200)
    expect(parts.headers.get(`cache-control`)).toBe(`no-store`)
    expect(aborted.status).toBe(204)
    const target = { postId: POST_ID, kind: PostVideoKind.SHORT, tokenId: TOKEN_ID }
    expect(calls).toEqual([[`parts`, target, `u1`], [`abort`, target, `u1`]])
  })

  it(`answers a complete with missing parts 409 PARTS_MISSING and lists them`, async () => {
    const { app } = buildApp()
    const response = await send(app, `${START}/u1/complete`, { token: live.secret, body: null })

    expect(response.status).toBe(409)
    const error = await apiError(response)
    expect(error.reason).toBe(`PARTS_MISSING`)
    expect(error.details).toEqual({ missing: [1] })
  })

  // One row per malformed request: the answer, and the service never reached.
  const MALFORMED: { name: string; path: string; body?: string; type?: string; reason: string }[] =
    [
      {
        name: `a kind other than video or short`,
        path: `/admin/blog/posts/${POST_ID}/videos/long/uploads`,
        reason: `INVALID_REQUEST`,
      },
      {
        name: `a post id that is no UUID`,
        path: `/admin/blog/posts/42/videos/video/uploads`,
        reason: `POST_NOT_FOUND`,
      },
      {
        name: `a body over ${BLOG_VIDEO_BODY_MAX_BYTES} bytes`,
        path: START,
        body: JSON.stringify({ contentType: `video/mp4`, size: 1, pad: `x`.repeat(2000) }),
        reason: `INVALID_REQUEST`,
      },
      { name: `a body that is not JSON`, path: START, body: `{`, reason: `INVALID_REQUEST` },
      {
        name: `a body sent as another type`,
        path: START,
        type: `text/plain`,
        reason: `INVALID_REQUEST`,
      },
    ]
  for (const row of MALFORMED) {
    it(`refuses ${row.name} with ${row.reason}`, async () => {
      const { app, calls } = buildApp()
      const response = await send(app, row.path, {
        token: live.secret,
        body: row.body ?? BODY,
        headers: row.type ? { "content-type": row.type } : {},
      })

      expect((await apiError(response)).reason).toBe(row.reason)
      expect(calls).toEqual([])
    })
  }

  it(`refuses the slug lookup, the draft text and the review without a live upload token, before the service`, async () => {
    const slug = `/admin/blog/posts/by-slug/weekly-1/videos`
    const draft = `/admin/blog/posts/${POST_ID}/videos/video/draft`
    const review = `/admin/blog/posts/${POST_ID}/videos/video/review`
    for (
      const [method, path, session] of [
        [`GET`, slug, false],
        [`GET`, slug, true],
        [`PUT`, draft, false],
        [`PUT`, draft, true],
        [`PUT`, review, false],
        [`PUT`, review, true],
      ] as const
    ) {
      const { app, calls, limits } = buildApp(session ? operator() : null)
      const response = await send(app, path, {
        method,
        token: session ? undefined : revoked.secret,
        headers: session ? { cookie: `sessionIdToken=1:token` } : {},
      })

      expect({ path, status: response.status }).toEqual({ path, status: 401 })
      expect(calls).toEqual([])
      expect(limits).toEqual([`ip`])
    }
  })

  it(`looks a post up by slug for the token, uncached, spending the token's budget`, async () => {
    const { app, calls, limits } = buildApp()
    const response = await send(app, `/admin/blog/posts/by-slug/weekly-1/videos`, {
      method: `GET`,
      token: live.secret,
    })

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ postId: POST_ID, videos: [], uploads: [] })
    expect(calls).toEqual([[`sendState`, `weekly-1`, TOKEN_ID]])
    expect(limits).toEqual([`token`])
  })

  it(`answers a slug no post can have 404 POST_NOT_FOUND, before the service`, async () => {
    const { app, calls } = buildApp()
    for (const slug of [`Not_A_Slug`, `a`.repeat(101)]) {
      const response = await send(app, `/admin/blog/posts/by-slug/${slug}/videos`, {
        method: `GET`,
        token: live.secret,
      })
      expect(response.status).toBe(404)
      expect((await apiError(response)).reason).toBe(`POST_NOT_FOUND`)
    }
    expect(calls).toEqual([])
  })

  it(`passes a draft text the post, kind, token and body`, async () => {
    const { app, calls } = buildApp()
    const text = { title: `T`, description: `D`, chapters: [] }
    const response = await send(app, `/admin/blog/posts/${POST_ID}/videos/short/draft`, {
      method: `PUT`,
      token: live.secret,
      body: JSON.stringify(text),
    })

    expect(response.status).toBe(200)
    expect(calls).toEqual([[`writeDraftText`, {
      postId: POST_ID,
      kind: PostVideoKind.SHORT,
      tokenId: TOKEN_ID,
    }, text]])
  })

  it(`refuses a draft text over ${BLOG_VIDEO_DRAFT_BODY_MAX_BYTES} bytes with INVALID_REQUEST`, async () => {
    const { app, calls } = buildApp()
    const response = await send(app, `/admin/blog/posts/${POST_ID}/videos/video/draft`, {
      method: `PUT`,
      token: live.secret,
      body: JSON.stringify({
        title: `T`,
        description: `x`.repeat(BLOG_VIDEO_DRAFT_BODY_MAX_BYTES),
      }),
    })

    expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
    expect(calls).toEqual([])
  })

  const REVIEW_PATH = `/admin/blog/posts/${POST_ID}/videos/video/review`

  it(`passes a review the post, kind, token and body, spending the token's budget`, async () => {
    const { app, calls, limits } = buildApp()
    const body = { cutVersion: 3, review: {} }
    const response = await send(app, REVIEW_PATH, {
      method: `PUT`,
      token: live.secret,
      body: JSON.stringify(body),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ video: {} })
    expect(calls).toEqual([[`writeReview`, {
      postId: POST_ID,
      kind: PostVideoKind.VIDEO,
      tokenId: TOKEN_ID,
    }, body]])
    expect(limits).toEqual([`token`])
  })

  // The service's refusals, and the status each gets.
  for (
    const [code, status] of [[`INVALID_REQUEST`, 400], [`VIDEO_NOT_FOUND`, 404], [
      `VIDEO_CUT_CHANGED`,
      409,
    ]] as const
  ) {
    it(`answers a review the service refuses with ${code} as ${status}`, async () => {
      const { app } = buildApp()
      const response = await send(app, REVIEW_PATH, {
        method: `PUT`,
        token: live.secret,
        body: JSON.stringify({ fail: code }),
      })

      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(code)
    })
  }

  it(`takes a review of 1 MiB, over the draft's cap, and refuses one over ${BLOG_VIDEO_REVIEW_BODY_MAX_BYTES} bytes`, async () => {
    const put = (pad: number) =>
      send(buildApp().app, REVIEW_PATH, {
        method: `PUT`,
        token: live.secret,
        body: JSON.stringify({ pad: `x`.repeat(pad) }),
      })
    expect((await put(1024 * 1024)).status).toBe(200)
    const refused = await put(BLOG_VIDEO_REVIEW_BODY_MAX_BYTES)
    expect(refused.status).toBe(400)
    expect((await apiError(refused)).reason).toBe(`INVALID_REQUEST`)
  })

  describe(`file routes`, () => {
    const CAPTIONS = `/admin/blog/posts/${POST_ID}/videos/video/cut-captions?cutVersion=3`
    const CANDIDATE = (name: string, query = `?cutVersion=3`) =>
      `/admin/blog/posts/${POST_ID}/videos/video/thumbnail-candidates/${name}${query}`
    const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1])
    const putFile = (
      app: Hono<APIContext>,
      path: string,
      { body, type, token = live.secret, headers = {} }: {
        body: string | Uint8Array
        type?: string
        token?: string
        headers?: Record<string, string>
      },
    ) =>
      app.request(`${ADMIN}${path}`, {
        method: `PUT`,
        headers: {
          ...(type ? { "content-type": type } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body as BodyInit,
      })

    it(`refuse the file routes without a live upload token, before the service`, async () => {
      for (const path of [CAPTIONS, CANDIDATE(`thumb-1`)]) {
        for (const session of [false, true]) {
          const { app, calls, limits } = buildApp(session ? operator() : null)
          const response = await putFile(app, path, {
            body: `WEBVTT\n`,
            type: `text/vtt`,
            token: session ? `` : revoked.secret,
            headers: session ? { cookie: `sessionIdToken=1:token` } : {},
          })

          expect({ path, status: response.status }).toEqual({ path, status: 401 })
          expect(calls).toEqual([])
          expect(limits).toEqual([`ip`])
        }
      }
    })

    it(`passes captions the target, cut version, type and bytes, spending the token's budget`, async () => {
      const { app, calls, limits } = buildApp()
      const response = await putFile(app, CAPTIONS, { body: `WEBVTT\n`, type: `text/vtt` })

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ video: {} })
      expect(calls).toEqual([[
        `writeCaptions`,
        { postId: POST_ID, kind: PostVideoKind.VIDEO, tokenId: TOKEN_ID },
        3,
        `text/vtt`,
        7,
      ]])
      expect(limits).toEqual([`token`])
    })

    it(`passes a candidate its name, cut version and type`, async () => {
      const { app, calls } = buildApp()
      const response = await putFile(app, CANDIDATE(`thumb-2-text`), {
        body: JPEG,
        type: `image/jpeg`,
      })

      expect(response.status).toBe(200)
      expect(calls).toEqual([[
        `writeThumbnailCandidate`,
        { postId: POST_ID, kind: PostVideoKind.VIDEO, tokenId: TOKEN_ID },
        `thumb-2-text`,
        3,
        `image/jpeg`,
        6,
      ]])
    })

    // The same body checks as the operator's file routes, each before the service.
    const BODY_REFUSALS: {
      name: string
      type?: string
      body: string | Uint8Array
      headers?: Record<string, string>
      status: number
      reason: string
    }[] = [
      {
        name: `another type`,
        type: `text/plain`,
        body: `WEBVTT\n`,
        status: 415,
        reason: `FILE_TYPE`,
      },
      { name: `no type`, body: `WEBVTT\n`, status: 415, reason: `FILE_TYPE` },
      {
        name: `a Content-Length over 1 MiB`,
        type: `text/vtt`,
        body: `WEBVTT\n`,
        headers: { "content-length": String(1024 * 1024 + 1) },
        status: 413,
        reason: `FILE_TOO_LARGE`,
      },
      {
        name: `a body over 1 MiB`,
        type: `text/vtt`,
        body: `WEBVTT\n${`x`.repeat(1024 * 1024)}`,
        status: 413,
        reason: `FILE_TOO_LARGE`,
      },
      { name: `an empty body`, type: `text/vtt`, body: ``, status: 422, reason: `FILE_CONTENT` },
      {
        name: `bytes that are no WebVTT`,
        type: `text/vtt`,
        body: `hello`,
        status: 422,
        reason: `FILE_CONTENT`,
      },
    ]
    for (const row of BODY_REFUSALS) {
      it(`refuses captions with ${row.name} as ${row.status} ${row.reason}`, async () => {
        const { app, calls } = buildApp()
        const response = await putFile(app, CAPTIONS, row)

        expect(response.status).toBe(row.status)
        expect((await apiError(response)).reason).toBe(row.reason)
        expect(calls).toEqual([])
      })
    }

    it(`refuses a candidate that is no image, is no JPEG inside or is over 2,000,000 bytes`, async () => {
      const { app, calls } = buildApp()
      const type = await putFile(app, CANDIDATE(`thumb-1`), { body: JPEG, type: `text/vtt` })
      const content = await putFile(app, CANDIDATE(`thumb-1`), {
        body: `hello`,
        type: `image/jpeg`,
      })
      const large = await putFile(app, CANDIDATE(`thumb-1`), {
        body: new Uint8Array(2_000_001),
        type: `image/jpeg`,
      })

      expect([type.status, content.status, large.status]).toEqual([415, 422, 413])
      expect(calls).toEqual([])
    })

    it(`refuses a cutVersion that is missing or no positive integer with 400 INVALID_REQUEST`, async () => {
      const queries = [``, `?cutVersion=0`, `?cutVersion=-1`, `?cutVersion=1.5`, `?cutVersion=a`]
      for (const query of [...queries, `?cutVersion=2147483648`]) {
        const { app, calls } = buildApp()
        for (const path of [CAPTIONS.split(`?`)[0] + query, CANDIDATE(`thumb-1`, query)]) {
          const response = await putFile(app, path, { body: `WEBVTT\n`, type: `text/vtt` })

          expect({ path, status: response.status }).toEqual({ path, status: 400 })
          expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
        }
        expect(calls).toEqual([])
      }
    })

    for (
      const [code, status] of [
        [`INVALID_REQUEST`, 400],
        [`VIDEO_NOT_FOUND`, 404],
        [`VIDEO_CUT_CHANGED`, 409],
        [`VIDEO_NOT_DRAFT`, 409],
      ] as const
    ) {
      it(`answers captions the service refuses with ${code} as ${status}`, async () => {
        const response = await putFile(buildApp().app, CAPTIONS, {
          body: `WEBVTT\n${code}`,
          type: `text/vtt`,
        })

        expect(response.status).toBe(status)
        expect((await apiError(response)).reason).toBe(code)
      })
    }
  })

  it(`answers files off as 409 FILES_OFF, not a server error`, async () => {
    const route = createBlogVideosRoute({
      authenticate: () => Promise.resolve({ id: TOKEN_ID, createdBy: 7 }),
      videos: { start: () => Promise.reject(new FilesOffError()) } as unknown as BlogVideos,
      limitByIp: async (_c, next) => await next(),
      limitByToken: async (_c, next) => await next(),
    })
    const off = new Hono<APIContext>().basePath(`/api`)
    off.route(`/admin/blog`, route)
    const response = await send(off, START, { token: live.secret })

    expect(response.status).toBe(409)
    expect((await apiError(response)).reason).toBe(`FILES_OFF`)
  })
})
