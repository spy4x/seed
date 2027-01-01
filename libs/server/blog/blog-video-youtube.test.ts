/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import type { VideoSendInput, VideoSendSession } from "./blog-video-send-job.ts"
import { fitYoutubeTags, readYoutubeVideoSender, youtubeVideoSender } from "./blog-video-youtube.ts"

const CLIENT_ID = `test-client-id.apps.googleusercontent.com`
const CLIENT_SECRET = `test-client-secret-XYZ123`
const REFRESH_TOKEN = `test-refresh-token-ABC789`
const ACCESS_TOKEN = `test-access-token-TOK456`
const ACCESS_TOKEN_2 = `test-access-token-NEW999`
const UPLOAD_ID = `upload-session-secret-ID555`
const UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=${UPLOAD_ID}`
const VIDEO_ID = `dQw4w9WgXcQ`
const SITE = `https://example.com`
const NOW = Date.parse(`2030-03-01T08:00:00.000Z`)
const FUTURE = new Date(`2030-03-01T09:00:00.000Z`)
const PAST = new Date(`2030-03-01T07:00:00.000Z`)

function videoInput(
  extra: {
    video?: Partial<VideoSendInput[`video`]>
    post?: Partial<VideoSendInput[`post`]>
    channel?: Partial<VideoSendInput[`channel`]>
  } = {},
): VideoSendInput {
  return {
    channel: {
      id: `c`,
      name: `YouTube`,
      kind: `youtube`,
      address: `https://www.youtube.com/@example`,
      utmSource: `youtube`,
      addUtm: true,
      archived: false,
      ...extra.channel,
    },
    post: {
      id: `p`,
      slug: `a-post`,
      language: `en`,
      title: `Post title`,
      description: `Post description.`,
      intro: null,
      tldr: [],
      topic: `engineering`,
      ...extra.post,
    },
    video: {
      id: `v`,
      kind: PostVideoKind.VIDEO,
      status: PostVideoStatus.APPROVED,
      cutVersion: 1,
      fileKey: `blog/videos/p/v.mp4`,
      contentType: `video/mp4`,
      size: 10,
      title: `Video title`,
      description: `Video description.`,
      chapters: [
        { start: 3750, title: `Wrap up` },
        { start: 0, title: `Intro` },
        { start: 65, title: `Details` },
      ],
      captionsKey: null,
      thumbnailKey: null,
      publishAt: FUTURE,
      ...extra.video,
    },
  }
}

function makeSession(
  initial: Partial<Pick<VideoSendSession, `uploadUrl` | `externalVideoId`>> = {},
) {
  const events: string[] = []
  const savedUploadUrls: string[] = []
  const savedVideoIds: string[] = []
  const session: VideoSendSession = {
    uploadUrl: initial.uploadUrl ?? null,
    externalVideoId: initial.externalVideoId ?? null,
    captionsSent: false,
    thumbnailSent: false,
    saveUploadUrl(url) {
      events.push(`saveUploadUrl`)
      savedUploadUrls.push(url)
      session.uploadUrl = url
      return Promise.resolve()
    },
    saveExternalVideoId(id) {
      events.push(`saveExternalVideoId`)
      savedVideoIds.push(id)
      session.externalVideoId = id
      return Promise.resolve()
    },
    markCaptionsSent() {
      events.push(`markCaptionsSent`)
      session.captionsSent = true
      return Promise.resolve()
    },
    markThumbnailSent() {
      events.push(`markThumbnailSent`)
      session.thumbnailSent = true
      return Promise.resolve()
    },
  }
  return { session, events, savedUploadUrls, savedVideoIds }
}

function makeFiles(
  bytes: Uint8Array | null,
  options: { reportedSize?: number; onRange?: (start: number, end: number) => Uint8Array | null } =
    {},
): { files: Pick<ServerFiles, `readRange`>; calls: { start: number; end: number }[] } {
  const calls: { start: number; end: number }[] = []
  const files: Pick<ServerFiles, `readRange`> = {
    readRange(_key, pick) {
      if (bytes === null) return Promise.resolve(null)
      const size = options.reportedSize ?? bytes.length
      const range = pick(size)
      if (range === null) return Promise.resolve({ size, range: null, bytes: new Uint8Array() })
      calls.push(range)
      if (options.onRange) {
        const custom = options.onRange(range.start, range.end)
        if (custom === null) return Promise.resolve(null)
        return Promise.resolve({ size, range, bytes: custom })
      }
      return Promise.resolve({ size, range, bytes: bytes.slice(range.start, range.end + 1) })
    },
  }
  return { files, calls }
}

function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": `application/json`, ...headers },
  })
}

Deno.test(`youtube video: happy path refreshes token, saves session before resuming, uploads and returns watch URL`, async () => {
  const data = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  const { files } = makeFiles(data)
  const { session, events, savedUploadUrls, savedVideoIds } = makeSession()
  const requests: {
    url: string
    method: string
    contentRange: string | null
    auth: string | null
    body: unknown
  }[] = []

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === `string` ? input : input instanceof URL ? input.href : input.url
    const method = init?.method ?? `GET`
    const headers = new Headers(init?.headers)
    if (url === `https://oauth2.googleapis.com/token`) {
      events.push(`refresh`)
      requests.push({ url, method, contentRange: null, auth: null, body: String(init?.body ?? ``) })
      return jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 })
    }
    if (
      method === `POST` &&
      url.startsWith(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable`)
    ) {
      events.push(`start`)
      requests.push({
        url,
        method,
        contentRange: null,
        auth: headers.get(`Authorization`),
        body: JSON.parse(String(init?.body)),
      })
      return new Response(null, { status: 200, headers: { Location: UPLOAD_URL } })
    }
    if (url === UPLOAD_URL) {
      const contentRange = headers.get(`Content-Range`)
      events.push(contentRange === `bytes */10` ? `status` : `upload`)
      const bodyBytes = init?.body instanceof Blob
        ? new Uint8Array(await init.body.arrayBuffer())
        : null
      requests.push({
        url,
        method,
        contentRange,
        auth: headers.get(`Authorization`),
        body: bodyBytes,
      })
      if (contentRange === `bytes */10`) return new Response(null, { status: 308 })
      return jsonResponse({ id: VIDEO_ID })
    }
    throw new Error(`unexpected fetch: ${method} ${url}`)
  }

  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: SITE,
    now: () => NOW,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })
  expect(sender.resumable).toBe(true)
  const result = await sender(videoInput(), session)
  expect(result).toEqual({
    url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    externalVideoId: VIDEO_ID,
  })
  expect(events).toEqual([
    `refresh`,
    `start`,
    `saveUploadUrl`,
    `status`,
    `upload`,
    `saveExternalVideoId`,
  ])
  expect(savedUploadUrls).toEqual([UPLOAD_URL])
  expect(savedVideoIds).toEqual([VIDEO_ID])

  const startMeta = requests[1].body as {
    snippet: { title: string; description: string; tags?: string[] }
    status: {
      privacyStatus: string
      publishAt?: string
      selfDeclaredMadeForKids: boolean
      containsSyntheticMedia: boolean
    }
  }
  expect(startMeta).toEqual({
    snippet: {
      title: `Video title`,
      description: [
        `Video description.`,
        `0:00 Intro\n1:05 Details\n1:02:30 Wrap up`,
        `https://example.com/blog/a-post?utm_source=youtube`,
      ].join(`\n\n`),
      tags: [`engineering`],
    },
    status: {
      privacyStatus: `private`,
      publishAt: FUTURE.toISOString(),
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    },
  })
  expect(requests[3].body).toEqual(data)
})

Deno.test(`youtube video: past or null publishAt uploads as public without publishAt`, async () => {
  for (const publishAt of [PAST, new Date(NOW), null]) {
    let sentStatus: unknown = null
    const fakeFetch: typeof fetch = (input, init) => {
      const url = String(input)
      if (url === `https://oauth2.googleapis.com/token`) {
        return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
      }
      if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
        sentStatus = JSON.parse(String(init?.body)).status
        return Promise.resolve(
          new Response(null, { status: 200, headers: { Location: UPLOAD_URL } }),
        )
      }
      return Promise.resolve(jsonResponse({ id: VIDEO_ID }))
    }
    const sender = youtubeVideoSender({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      refreshToken: REFRESH_TOKEN,
      files: makeFiles(new Uint8Array(4)).files,
      siteUrl: SITE,
      now: () => NOW,
      fetch: fakeFetch,
      sleep: () => Promise.resolve(),
    })
    const result = await sender(
      videoInput({ video: { size: 4, publishAt } }),
      makeSession().session,
    )
    expect(result).toEqual({
      url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
      externalVideoId: VIDEO_ID,
    })
    expect(sentStatus).toEqual({
      privacyStatus: `public`,
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    })
  }
})

Deno.test(`youtube video: strips angle brackets, falls back from empty title, caps code points and keeps tagged link`, async () => {
  let snippet: { title: string; description: string; tags?: string[] } | null = null
  const fakeFetch: typeof fetch = (input, init) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
    }
    if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
      snippet = JSON.parse(String(init?.body)).snippet
      return Promise.resolve(new Response(null, { status: 200, headers: { Location: UPLOAD_URL } }))
    }
    return Promise.resolve(jsonResponse({ id: VIDEO_ID }))
  }
  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    now: () => NOW,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })

  // Case 1: emoji title > 100 code points, angle brackets everywhere, long body + chapters > 5000.
  await sender(
    videoInput({
      video: {
        size: 4,
        title: `🚀`.repeat(60) + `<script>alert(1)</script>` + `Z`.repeat(60),
        description: `D`.repeat(4980) + `<b>ignored</b>`,
        chapters: [{ start: 0, title: `<Intro>` }, { start: 65, title: `Next>` }],
      },
      post: { topic: `<ai, tools>` },
    }),
    makeSession().session,
  )
  const expectedLink = `https://example.com/blog/a-post?utm_source=youtube`
  expect(snippet!.title).not.toMatch(/[<>]/)
  expect(Array.from(snippet!.title).length).toBe(100)
  expect(snippet!.description).not.toMatch(/[<>]/)
  expect(Array.from(snippet!.description).length).toBeLessThanOrEqual(5000)
  expect(snippet!.description).toContain(`0:00 Intro\n1:05 Next`)
  expect(snippet!.description.endsWith(expectedLink)).toBe(true)
  expect(snippet!.tags).toEqual([`ai tools`])

  // Case 2: empty title after stripping angle brackets falls back to "Untitled"; chapters alone > 5000 drop trailing chapters; addUtm false omits utm.
  const manyChapters = Array.from({ length: 80 }, (_, i) => ({
    start: i * 10,
    title: `Chapter ${i} ` + `C`.repeat(70),
  }))
  await sender(
    videoInput({
      channel: { addUtm: false },
      video: { size: 4, title: `<>`, description: `Short`, chapters: manyChapters },
      post: { topic: null },
    }),
    makeSession().session,
  )
  expect(snippet!.title).toBe(`Untitled`)
  expect(Array.from(snippet!.description).length).toBeLessThanOrEqual(5000)
  expect(snippet!.description).toContain(`0:00 Chapter 0 `)
  expect(snippet!.description).not.toContain(`Chapter 79 `)
  expect(snippet!.description.endsWith(`https://example.com/blog/a-post`)).toBe(true)
  expect(snippet!.tags).toBeUndefined()
})

Deno.test(`fitYoutubeTags: respects YouTube 500-char budget including quotes for spaces and commas`, () => {
  expect(fitYoutubeTags([`<alpha>`, `beta, gamma`, `ALPHA`, ``, `  `])).toEqual([
    `alpha`,
    `beta gamma`,
  ])
  // Two tags with spaces: each gets +2 for quotes, plus +1 comma between them.
  const tagA = `a `.repeat(124).trim() // length 247, quoted 249
  const tagB = `b `.repeat(124).trim() // length 247, quoted 249 -> 249 + 1 + 249 = 499 <= 500
  const tagC = `x` // + 1 + 1 = 501 > 500 -> skipped
  expect(fitYoutubeTags([tagA, tagB, tagC])).toEqual([tagA, tagB])
  expect(fitYoutubeTags([`z`.repeat(501), `ok`])).toEqual([`ok`])
})

Deno.test(`youtube video: stored uploadUrl skips startYoutubeUpload and resumes from YouTube byte offset`, async () => {
  const data = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  const { files, calls: readCalls } = makeFiles(data)
  const { session, savedVideoIds } = makeSession({ uploadUrl: UPLOAD_URL })
  let started = false
  let uploadedBytes: Uint8Array | null = null
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      return jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 })
    }
    if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
      started = true
      return new Response(null, { status: 200, headers: { Location: UPLOAD_URL } })
    }
    if (url === UPLOAD_URL) {
      const range = new Headers(init?.headers).get(`Content-Range`)
      if (range === `bytes */10`) {
        return new Response(null, { status: 308, headers: { Range: `bytes=0-3` } })
      }
      uploadedBytes = init?.body instanceof Blob
        ? new Uint8Array(await init.body.arrayBuffer())
        : null
      return jsonResponse({ id: VIDEO_ID })
    }
    throw new Error(`unexpected ${url}`)
  }
  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })
  const result = await sender(videoInput(), session)
  expect(started).toBe(false)
  expect(readCalls).toEqual([{ start: 4, end: 9 }])
  expect(uploadedBytes).toEqual(data.slice(4))
  expect(savedVideoIds).toEqual([VIDEO_ID])
  expect(result).toEqual({
    url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    externalVideoId: VIDEO_ID,
  })
})

Deno.test(`youtube video: stored externalVideoId returns watch URL without calling YouTube or file store`, async () => {
  let fetches = 0
  const { files, calls: readCalls } = makeFiles(new Uint8Array(10))
  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: SITE,
    fetch: () => {
      fetches++
      throw new Error(`should not fetch`)
    },
  })
  const result = await sender(videoInput(), makeSession({ externalVideoId: VIDEO_ID }).session)
  expect(result).toEqual({
    url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    externalVideoId: VIDEO_ID,
  })
  expect([fetches, readCalls.length]).toEqual([0, 0])
})

Deno.test(`youtube video: unauthorized during resume refreshes access token and continues, capped at 5`, async () => {
  const tokens = [ACCESS_TOKEN, ACCESS_TOKEN_2]
  let tokenIndex = 0
  const authsSeen: (string | null)[] = []
  const fakeFetch: typeof fetch = (input, init) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      const access_token = tokens[Math.min(tokenIndex++, tokens.length - 1)]
      return Promise.resolve(jsonResponse({ access_token, expires_in: 3600 }))
    }
    const auth = new Headers(init?.headers).get(`Authorization`)
    authsSeen.push(auth)
    if (auth === `Bearer ${ACCESS_TOKEN}`) {
      return Promise.resolve(jsonResponse({ error: { message: `Invalid Credentials` } }, 401))
    }
    const range = new Headers(init?.headers).get(`Content-Range`)
    if (range === `bytes */4`) return Promise.resolve(new Response(null, { status: 308 }))
    return Promise.resolve(jsonResponse({ id: VIDEO_ID }))
  }
  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })
  const ok = await sender(
    videoInput({ video: { size: 4 } }),
    makeSession({ uploadUrl: UPLOAD_URL }).session,
  )
  expect(ok).toEqual({
    url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    externalVideoId: VIDEO_ID,
  })
  expect(tokenIndex).toBe(2)
  expect(authsSeen).toEqual([
    `Bearer ${ACCESS_TOKEN}`,
    `Bearer ${ACCESS_TOKEN_2}`,
    `Bearer ${ACCESS_TOKEN_2}`,
  ])

  // Cap check: persistent 401 stops after 5 refreshes and returns retry.
  let refreshCount = 0
  const always401: typeof fetch = (input) => {
    if (String(input) === `https://oauth2.googleapis.com/token`) {
      refreshCount++
      return Promise.resolve(
        jsonResponse({ access_token: `tok-${refreshCount}`, expires_in: 3600 }),
      )
    }
    return Promise.resolve(jsonResponse({ error: { message: `expired` } }, 401))
  }
  const capped = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: always401,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(`retry` in capped).toBe(true)
  expect(refreshCount).toBe(6) // initial + 5 refreshes
})

Deno.test(`youtube video: expired upload session fails permanently and never starts a new session`, async () => {
  let starts = 0
  const fakeFetch: typeof fetch = (input, init) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
    }
    if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
      starts++
      throw new Error(`must not start a new session`)
    }
    return Promise.resolve(jsonResponse({ error: { message: `Not Found` } }, 404))
  }
  const result = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(starts).toBe(0)
  expect(result).toEqual({
    problem:
      `The YouTube upload session expired before finishing. Check the channel before uploading again.`,
  })
})

Deno.test(`youtube video: revoked refresh token fails permanently without uploading`, async () => {
  let uploads = 0
  const fakeFetch: typeof fetch = (input) => {
    if (String(input) === `https://oauth2.googleapis.com/token`) {
      return Promise.resolve(
        jsonResponse(
          {
            error: `invalid_grant`,
            error_description: `Token revoked for ${CLIENT_SECRET} and ${REFRESH_TOKEN}`,
          },
          400,
        ),
      )
    }
    uploads++
    throw new Error(`must not upload`)
  }
  const result = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession().session)
  expect(uploads).toBe(0)
  expect(`problem` in result).toBe(true)
  expect(JSON.stringify(result)).not.toContain(CLIENT_SECRET)
  expect(JSON.stringify(result)).not.toContain(REFRESH_TOKEN)
})

Deno.test(`youtube video: transient refresh or upload failure returns retry with secrets scrubbed`, async () => {
  const refreshFail = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: () =>
      Promise.resolve(
        jsonResponse({ error: `server_error`, error_description: `bad ${REFRESH_TOKEN}` }, 503),
      ),
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession().session)
  expect(`retry` in refreshFail).toBe(true)
  expect(JSON.stringify(refreshFail)).not.toContain(REFRESH_TOKEN)

  const uploadFail = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    fetch: (input) => {
      if (String(input) === `https://oauth2.googleapis.com/token`) {
        return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
      }
      return Promise.resolve(
        jsonResponse(
          { error: { message: `leak ${ACCESS_TOKEN} ${UPLOAD_URL} ${UPLOAD_ID}` } },
          503,
        ),
      )
    },
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(`retry` in uploadFail).toBe(true)
  const serialized = JSON.stringify(uploadFail)
  expect(serialized).not.toContain(ACCESS_TOKEN)
  expect(serialized).not.toContain(UPLOAD_URL)
  expect(serialized).not.toContain(UPLOAD_ID)
})

const TOKEN_URL = `https://oauth2.googleapis.com/token`
const sendWith = (
  onReq: (url: string, init?: RequestInit) => Response,
  session = makeSession().session,
  extra: Parameters<typeof videoInput>[0] = {},
) =>
  youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4)).files,
    siteUrl: SITE,
    now: () => NOW,
    fetch: (input, init) => Promise.resolve(onReq(String(input), init)),
    sleep: () => Promise.resolve(),
  })(videoInput({ ...extra, video: { size: 4, ...extra.video } }), session)

const okToken = (url: string) =>
  url === TOKEN_URL ? jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }) : null

Deno.test(`youtube video: startYoutubeUpload retries transient errors and fails permanently on 400, 403, redirect, or missing upload address`, async () => {
  for (
    const [key, make] of [
      ...([408, 429, 500, 503].map((s) =>
        [`retry`, () => jsonResponse({ error: { message: `t ${ACCESS_TOKEN}` } }, s)] as const
      )),
      [`problem`, () => jsonResponse({ error: { message: `b ${ACCESS_TOKEN}` } }, 400)] as const,
      [`problem`, () => jsonResponse({ error: { message: `f ${ACCESS_TOKEN}` } }, 403)] as const,
      [
        `problem`,
        () => new Response(null, { status: 302, headers: { Location: `https://evil.example/` } }),
      ] as const,
      [`problem`, () => new Response(null, { status: 200 })] as const,
    ]
  ) {
    const { session, savedUploadUrls } = makeSession()
    const res = await sendWith((url) => okToken(url) ?? make(), session)
    expect(key in res).toBe(true)
    expect(JSON.stringify(res)).not.toContain(ACCESS_TOKEN)
    expect(savedUploadUrls).toEqual([])
  }
})

Deno.test(`youtube video: resumeYoutubeUpload fails permanently on 400, 403, redirect, or malformed Range and retries on 408 or 429`, async () => {
  const secretErr = `${ACCESS_TOKEN} ${UPLOAD_URL} ${UPLOAD_ID}`
  for (
    const [key, make] of [
      [`problem`, () => jsonResponse({ error: { message: `b ${secretErr}` } }, 400)] as const,
      [`problem`, () => jsonResponse({ error: { message: `d ${secretErr}` } }, 403)] as const,
      [
        `problem`,
        () => new Response(null, { status: 302, headers: { Location: `https://evil.example/` } }),
      ] as const,
      [
        `problem`,
        () => new Response(null, { status: 308, headers: { Range: `bytes=0-99` } }),
      ] as const,
      [`retry`, () => jsonResponse({ error: { message: `wait` } }, 408)] as const,
      [`retry`, () => jsonResponse({ error: { message: `wait` } }, 429)] as const,
    ]
  ) {
    const res = await sendWith(
      (url) => okToken(url) ?? make(),
      makeSession({ uploadUrl: UPLOAD_URL }).session,
    )
    expect(key in res).toBe(true)
    const serialized = JSON.stringify(res)
    expect(serialized).not.toContain(ACCESS_TOKEN)
    expect(serialized).not.toContain(UPLOAD_URL)
    expect(serialized).not.toContain(UPLOAD_ID)
  }
})

Deno.test(`youtube video: missing file or size mismatch fails permanently before opening a session`, async () => {
  let starts = 0
  const fakeFetch: typeof fetch = (input) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
    }
    starts++
    throw new Error(`must not start session`)
  }
  const missing = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(null).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession().session)
  expect(missing).toEqual({ problem: `The video's file is gone from the file store` })

  const wrongSize = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4), { reportedSize: 9 }).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession().session)
  expect(`problem` in wrongSize).toBe(true)
  expect(starts).toBe(0)
})

Deno.test(`youtube video: file disappearing or resizing mid-upload fails permanently, short chunk retries`, async () => {
  const fakeFetch: typeof fetch = (input, init) => {
    const url = String(input)
    if (url === `https://oauth2.googleapis.com/token`) {
      return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
    }
    const range = new Headers(init?.headers).get(`Content-Range`)
    if (range === `bytes */4`) return Promise.resolve(new Response(null, { status: 308 }))
    throw new Error(`must not send wrong bytes`)
  }
  const gone = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4), { onRange: () => null }).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(gone).toEqual({ problem: `The video's file is gone from the file store` })

  const resized = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4), { reportedSize: 9 }).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(`problem` in resized).toBe(true)
  expect((resized as { problem: string }).problem).toContain(`expected 4 bytes, found 9`)

  const short = await youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files: makeFiles(new Uint8Array(4), { onRange: () => new Uint8Array(2) }).files,
    siteUrl: SITE,
    fetch: fakeFetch,
    sleep: () => Promise.resolve(),
  })(videoInput({ video: { size: 4 } }), makeSession({ uploadUrl: UPLOAD_URL }).session)
  expect(`retry` in short).toBe(true)
})

Deno.test(`readYoutubeVideoSender: returns null when any var is missing and warns without logging values`, () => {
  const warnings: string[] = []
  const deps = {
    files: makeFiles(new Uint8Array(1)).files,
    siteUrl: SITE,
    log: (line: string) => warnings.push(line),
  }
  const none = readYoutubeVideoSender(new Map(), deps)
  expect(none).toBeNull()
  expect(warnings).toEqual([])

  const partial = readYoutubeVideoSender(
    new Map([
      [`YOUTUBE_CLIENT_ID`, CLIENT_ID],
      [`YOUTUBE_CLIENT_SECRET`, CLIENT_SECRET],
    ]),
    deps,
  )
  expect(partial).toBeNull()
  expect(warnings).toHaveLength(1)
  expect(warnings[0]).toContain(`YOUTUBE_REFRESH_TOKEN`)
  expect(warnings[0]).not.toContain(CLIENT_ID)
  expect(warnings[0]).not.toContain(CLIENT_SECRET)

  const full = readYoutubeVideoSender(
    new Map([
      [`YOUTUBE_CLIENT_ID`, CLIENT_ID],
      [`YOUTUBE_CLIENT_SECRET`, CLIENT_SECRET],
      [`YOUTUBE_REFRESH_TOKEN`, REFRESH_TOKEN],
    ]),
    deps,
  )
  expect(full).not.toBeNull()
  expect(full!.resumable).toBe(true)
})
