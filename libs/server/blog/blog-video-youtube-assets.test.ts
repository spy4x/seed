/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import type { VideoSendInput, VideoSendSession } from "./blog-video-send-job.ts"
import { youtubeVideoSender } from "./blog-video-youtube.ts"

const CLIENT_ID = `test-client-id.apps.googleusercontent.com`
const CLIENT_SECRET = `test-client-secret-XYZ123`
const REFRESH_TOKEN = `test-refresh-token-ABC789`
const ACCESS_TOKEN = `test-access-token-TOK456`
const ACCESS_TOKEN_2 = `test-access-token-NEW999`
const UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=upload-id-555`
const VIDEO_ID = `dQw4w9WgXcQ`
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`
const LONG_URL = `https://www.youtube.com/watch?v=longVid1234`
const SITE = `https://example.com`
const NOW = Date.parse(`2030-03-01T08:00:00.000Z`)
const FUTURE = new Date(`2030-03-01T09:00:00.000Z`)

const VIDEO_BYTES = new TextEncoder().encode(`0123456789`)
const VTT_BYTES = new TextEncoder().encode(`WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n`)
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CAPTIONS_URL = `https://www.googleapis.com/upload/youtube/v3/captions`
const THUMBNAIL_URL = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set`

function videoInput(
  extra: {
    video?: Partial<VideoSendInput[`video`]>
    post?: Partial<VideoSendInput[`post`]>
    longVideoUrl?: string | null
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
      size: VIDEO_BYTES.length,
      title: `Video title`,
      description: `Video description.`,
      chapters: [],
      captionsKey: `blog/videos/p/captions.vtt`,
      thumbnailKey: `blog/videos/p/thumb.jpg`,
      publishAt: FUTURE,
      ...extra.video,
    },
    longVideoUrl: extra.longVideoUrl ?? null,
  }
}

interface TrackedSession extends VideoSendSession {
  captionsSent: boolean
  thumbnailSent: boolean
  markCaptionsSent(): Promise<void>
  markThumbnailSent(): Promise<void>
}

function makeSession(
  initial: {
    uploadUrl?: string | null
    externalVideoId?: string | null
    captionsSent?: boolean
    thumbnailSent?: boolean
  } = {},
) {
  const events: string[] = []
  const session: TrackedSession = {
    uploadUrl: initial.uploadUrl ?? null,
    externalVideoId: initial.externalVideoId ?? null,
    captionsSent: initial.captionsSent ?? false,
    thumbnailSent: initial.thumbnailSent ?? false,
    saveUploadUrl(url) {
      events.push(`saveUploadUrl`)
      session.uploadUrl = url
      return Promise.resolve()
    },
    saveExternalVideoId(id) {
      events.push(`saveExternalVideoId`)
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
  return { session, events }
}

function makeFiles(
  store: Record<string, Uint8Array | null>,
): Pick<ServerFiles, `readRange`> {
  return {
    readRange(key, pick) {
      const bytes = store[key] ?? null
      if (bytes === null) return Promise.resolve(null)
      const range = pick(bytes.length)
      if (range === null) {
        return Promise.resolve({ size: bytes.length, range: null, bytes: new Uint8Array() })
      }
      return Promise.resolve({
        size: bytes.length,
        range,
        bytes: bytes.slice(range.start, range.end + 1),
      })
    },
  }
}

function defaultFiles(extra: Record<string, Uint8Array | null> = {}) {
  return makeFiles({
    "blog/videos/p/v.mp4": VIDEO_BYTES,
    "blog/videos/p/captions.vtt": VTT_BYTES,
    "blog/videos/p/thumb.jpg": JPEG_BYTES,
    "blog/videos/p/thumb.png": PNG_BYTES,
    ...extra,
  })
}

interface RecordedRequest {
  url: string
  method: string
  auth: string | null
  contentType: string | null
  bodyText: string
  bodyBytes: Uint8Array
}

function tokenResponse(token = ACCESS_TOKEN) {
  return new Response(JSON.stringify({ access_token: token, expires_in: 3600 }), {
    status: 200,
    headers: { "content-type": `application/json` },
  })
}

function captionResponse(id = `cap-1`) {
  return new Response(JSON.stringify({ id, snippet: { videoId: VIDEO_ID, language: `en` } }), {
    status: 200,
    headers: { "content-type": `application/json` },
  })
}

function thumbnailResponse() {
  return new Response(
    JSON.stringify({
      items: [{ default: { url: `https://i.ytimg.com/vi/${VIDEO_ID}/default.jpg` } }],
    }),
    { status: 200, headers: { "content-type": `application/json` } },
  )
}

function makeFetch(
  handler: (req: RecordedRequest) => Response | Promise<Response>,
): { fetch: typeof globalThis.fetch; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const req = new Request(input, init)
    const buf = new Uint8Array(await req.arrayBuffer())
    const rec: RecordedRequest = {
      url: req.url,
      method: req.method,
      auth: req.headers.get(`authorization`),
      contentType: req.headers.get(`content-type`),
      bodyText: new TextDecoder().decode(buf),
      bodyBytes: buf,
    }
    requests.push(rec)
    return await handler(rec)
  }
  return { fetch, requests }
}

function standardYoutubeHandler(overrides: {
  captions?: (req: RecordedRequest) => Response | Promise<Response>
  thumbnail?: (req: RecordedRequest) => Response | Promise<Response>
  token?: (req: RecordedRequest) => Response | Promise<Response>
} = {}) {
  return (req: RecordedRequest): Response | Promise<Response> => {
    if (req.url.startsWith(`https://oauth2.googleapis.com/token`)) {
      return overrides.token ? overrides.token(req) : tokenResponse()
    }
    if (req.url.startsWith(`https://www.googleapis.com/upload/youtube/v3/videos`)) {
      if (req.url.includes(`upload_id=`)) {
        if (req.bodyBytes.length === 0) {
          return new Response(null, { status: 308 })
        }
        return new Response(JSON.stringify({ id: VIDEO_ID }), {
          status: 200,
          headers: { "content-type": `application/json` },
        })
      }
      return new Response(null, { status: 200, headers: { location: UPLOAD_URL } })
    }
    if (req.url.startsWith(CAPTIONS_URL)) {
      return overrides.captions ? overrides.captions(req) : captionResponse()
    }
    if (req.url.startsWith(THUMBNAIL_URL)) {
      return overrides.thumbnail ? overrides.thumbnail(req) : thumbnailResponse()
    }
    throw new Error(`Unexpected URL: ${req.url}`)
  }
}

const noSleep = () => Promise.resolve()

function makeSender(
  files: Pick<ServerFiles, `readRange`>,
  fetch: typeof globalThis.fetch,
) {
  return youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: SITE,
    now: () => NOW,
    fetch,
    sleep: noSleep,
  })
}

Deno.test(`uploads long video with captions and JPEG thumbnail and marks both sent`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession()
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)

  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  const capReq = requests.find((r) => r.url.startsWith(CAPTIONS_URL))
  expect(capReq).toBeDefined()
  expect(capReq!.contentType).toContain(`multipart/related`)
  expect(capReq!.bodyText).toContain(`"videoId":"${VIDEO_ID}"`)
  expect(capReq!.bodyText).toContain(`"language":"en"`)
  expect(capReq!.bodyText).toContain(`"name":""`)
  expect(capReq!.bodyText).toContain(`text/vtt`)
  expect(capReq!.bodyText).toContain(`WEBVTT`)

  const thumbReq = requests.find((r) => r.url.startsWith(THUMBNAIL_URL))
  expect(thumbReq).toBeDefined()
  expect(thumbReq!.url).toContain(`videoId=${VIDEO_ID}`)
  expect(thumbReq!.contentType).toBe(`image/jpeg`)
  expect(thumbReq!.bodyBytes).toEqual(JPEG_BYTES)

  expect(events).toEqual([
    `saveUploadUrl`,
    `saveExternalVideoId`,
    `markCaptionsSent`,
    `markThumbnailSent`,
  ])
})

Deno.test(`uploads Short with captions, PNG thumbnail detected by magic bytes, and longVideoUrl`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession()
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({
      video: {
        kind: PostVideoKind.SHORT,
        thumbnailKey: `blog/videos/p/thumb.png`,
      },
      longVideoUrl: LONG_URL,
    }),
    session,
  )

  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  const startReq = requests.find((r) =>
    r.url ===
      `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`
  )
  expect(startReq?.bodyText).toContain(LONG_URL)
  const capReq = requests.find((r) => r.url.startsWith(CAPTIONS_URL))
  expect(capReq).toBeDefined()
  const thumbReq = requests.find((r) => r.url.startsWith(THUMBNAIL_URL))
  expect(thumbReq?.contentType).toBe(`image/png`)
  expect(thumbReq?.bodyBytes).toEqual(PNG_BYTES)
  expect(events).toEqual([
    `saveUploadUrl`,
    `saveExternalVideoId`,
    `markCaptionsSent`,
    `markThumbnailSent`,
  ])
})

Deno.test(`detects PNG magic bytes even when key has no image extension`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session } = makeSession()
  const result = await makeSender(
    defaultFiles({ "blog/videos/p/thumb-bin": PNG_BYTES }),
    fetch,
  )(
    videoInput({ video: { captionsKey: null, thumbnailKey: `blog/videos/p/thumb-bin` } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.find((r) => r.url.startsWith(CAPTIONS_URL))).toBeUndefined()
  expect(requests.find((r) => r.url.startsWith(THUMBNAIL_URL))?.contentType).toBe(`image/png`)
})

Deno.test(`sends only captions when thumbnailKey is null`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession()
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({ video: { thumbnailKey: null } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(1)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(0)
  expect(events).toEqual([`saveUploadUrl`, `saveExternalVideoId`, `markCaptionsSent`])
})

Deno.test(`sends only thumbnail when captionsKey is null`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession()
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({ video: { captionsKey: null } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(1)
  expect(events).toEqual([`saveUploadUrl`, `saveExternalVideoId`, `markThumbnailSent`])
})

Deno.test(`skips both endpoints when captionsKey and thumbnailKey are null`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession()
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({ video: { captionsKey: null, thumbnailKey: null } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(0)
  expect(events).toEqual([`saveUploadUrl`, `saveExternalVideoId`])
})

Deno.test(`retry after externalVideoId and captionsSent skips video and captions upload`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession({
    externalVideoId: VIDEO_ID,
    captionsSent: true,
    thumbnailSent: false,
  })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.includes(`/videos`))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(1)
  expect(events).toEqual([`markThumbnailSent`])
})

Deno.test(`retry after externalVideoId only skips video upload and sends captions and thumbnail`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession({
    externalVideoId: VIDEO_ID,
    captionsSent: false,
    thumbnailSent: false,
  })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.includes(`/videos`))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(1)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(1)
  expect(events).toEqual([`markCaptionsSent`, `markThumbnailSent`])
})

Deno.test(`retry after externalVideoId, captionsSent and thumbnailSent makes no YouTube calls`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session, events } = makeSession({
    externalVideoId: VIDEO_ID,
    captionsSent: true,
    thumbnailSent: true,
  })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests).toHaveLength(0)
  expect(events).toHaveLength(0)
})

Deno.test(`passes non-English post.language such as pt-BR to uploadYoutubeCaptions`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const { session } = makeSession({ externalVideoId: VIDEO_ID })
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({ post: { language: `pt-BR` }, video: { thumbnailKey: null } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.find((r) => r.url.startsWith(CAPTIONS_URL))?.bodyText).toContain(
    `"language":"pt-BR"`,
  )
})

Deno.test(`refreshes access token on 401 from captions and succeeds`, async () => {
  let tokenCount = 0
  let capCount = 0
  const { fetch, requests } = makeFetch(standardYoutubeHandler({
    token: () => tokenResponse(++tokenCount === 1 ? ACCESS_TOKEN : ACCESS_TOKEN_2),
    captions: () => ++capCount === 1 ? new Response(`expired`, { status: 401 }) : captionResponse(),
  }))
  const { session, events } = makeSession({ externalVideoId: VIDEO_ID })
  const result = await makeSender(defaultFiles(), fetch)(
    videoInput({ video: { thumbnailKey: null } }),
    session,
  )
  expect(result).toEqual({ url: WATCH_URL, externalVideoId: VIDEO_ID })
  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL)).map((r) => r.auth)).toEqual([
    `Bearer ${ACCESS_TOKEN}`,
    `Bearer ${ACCESS_TOKEN_2}`,
  ])
  expect(events).toEqual([`markCaptionsSent`])
})

Deno.test(`refreshes access token on 401 from thumbnail and stops after MAX_TOKEN_REFRESHES`, async () => {
  let tokenCount = 0
  const { fetch, requests } = makeFetch(standardYoutubeHandler({
    token: () => tokenResponse(`${ACCESS_TOKEN}-${++tokenCount}`),
    thumbnail: () => new Response(`expired`, { status: 401 }),
  }))
  const { session, events } = makeSession({ externalVideoId: VIDEO_ID, captionsSent: true })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(`retry` in result).toBe(true)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(6)
  expect(events).toHaveLength(0)
})

Deno.test(`returns retry with scrubbed secrets on transient captions 503`, async () => {
  const { fetch } = makeFetch(standardYoutubeHandler({
    captions: () =>
      new Response(
        JSON.stringify({
          error: { message: `unavailable ${ACCESS_TOKEN} ${CLIENT_SECRET} ${REFRESH_TOKEN}` },
        }),
        { status: 503, headers: { "content-type": `application/json` } },
      ),
  }))
  const { session, events } = makeSession({ externalVideoId: VIDEO_ID })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(`retry` in result).toBe(true)
  if (`retry` in result) {
    expect(result.retry).not.toContain(ACCESS_TOKEN)
    expect(result.retry).not.toContain(CLIENT_SECRET)
    expect(result.retry).not.toContain(REFRESH_TOKEN)
  }
  expect(events).toHaveLength(0)
})

Deno.test(`returns retry with scrubbed secrets on transient thumbnail 503`, async () => {
  const { fetch } = makeFetch(standardYoutubeHandler({
    thumbnail: () => new Response(`backend error ${ACCESS_TOKEN}`, { status: 503 }),
  }))
  const { session, events } = makeSession({ externalVideoId: VIDEO_ID, captionsSent: true })
  const result = await makeSender(defaultFiles(), fetch)(videoInput(), session)
  expect(`retry` in result).toBe(true)
  if (`retry` in result) expect(result.retry).not.toContain(ACCESS_TOKEN)
  expect(events).toHaveLength(0)
})

Deno.test(`returns problem with scrubbed secrets on permanent captions 400 and malformed JSON`, async () => {
  const { fetch: fetch400 } = makeFetch(standardYoutubeHandler({
    captions: () => new Response(`bad captions ${ACCESS_TOKEN}`, { status: 400 }),
  }))
  const res400 = await makeSender(defaultFiles(), fetch400)(
    videoInput({ video: { thumbnailKey: null } }),
    makeSession({ externalVideoId: VIDEO_ID }).session,
  )
  expect(`problem` in res400).toBe(true)
  if (`problem` in res400) expect(res400.problem).not.toContain(ACCESS_TOKEN)

  const { fetch: fetchBadJson } = makeFetch(standardYoutubeHandler({
    captions: () =>
      new Response(JSON.stringify({ wrong: true }), {
        status: 200,
        headers: { "content-type": `application/json` },
      }),
  }))
  const resBadJson = await makeSender(defaultFiles(), fetchBadJson)(
    videoInput({ video: { thumbnailKey: null } }),
    makeSession({ externalVideoId: VIDEO_ID }).session,
  )
  expect(`problem` in resBadJson).toBe(true)
})

Deno.test(`returns problem on permanent thumbnail 403 and malformed JSON`, async () => {
  const { fetch: fetch403 } = makeFetch(standardYoutubeHandler({
    thumbnail: () => new Response(`forbidden ${ACCESS_TOKEN}`, { status: 403 }),
  }))
  const res403 = await makeSender(defaultFiles(), fetch403)(
    videoInput({ video: { captionsKey: null } }),
    makeSession({ externalVideoId: VIDEO_ID }).session,
  )
  expect(`problem` in res403).toBe(true)
  if (`problem` in res403) expect(res403.problem).not.toContain(ACCESS_TOKEN)

  const { fetch: fetchBadJson } = makeFetch(standardYoutubeHandler({
    thumbnail: () =>
      new Response(JSON.stringify({ items: [{ default: { url: `not-a-url` } }] }), {
        status: 200,
        headers: { "content-type": `application/json` },
      }),
  }))
  const resBadJson = await makeSender(defaultFiles(), fetchBadJson)(
    videoInput({ video: { captionsKey: null } }),
    makeSession({ externalVideoId: VIDEO_ID }).session,
  )
  expect(`problem` in resBadJson).toBe(true)
})

Deno.test(`returns problem without calling YouTube when captions or thumbnail is missing, empty, or oversized`, async () => {
  const { fetch, requests } = makeFetch(standardYoutubeHandler())
  const baseSession = () => makeSession({ externalVideoId: VIDEO_ID }).session

  const capMissing = await makeSender(
    defaultFiles({ "blog/videos/p/captions.vtt": null }),
    fetch,
  )(videoInput({ video: { thumbnailKey: null } }), baseSession())
  expect(`problem` in capMissing).toBe(true)

  const capEmpty = await makeSender(
    defaultFiles({ "blog/videos/p/captions.vtt": new Uint8Array(0) }),
    fetch,
  )(videoInput({ video: { thumbnailKey: null } }), baseSession())
  expect(`problem` in capEmpty).toBe(true)

  const capBig = await makeSender(
    defaultFiles({ "blog/videos/p/captions.vtt": new Uint8Array(1024 * 1024 + 1) }),
    fetch,
  )(videoInput({ video: { thumbnailKey: null } }), baseSession())
  expect(`problem` in capBig).toBe(true)

  const thumbMissing = await makeSender(
    defaultFiles({ "blog/videos/p/thumb.jpg": null }),
    fetch,
  )(videoInput({ video: { captionsKey: null } }), baseSession())
  expect(`problem` in thumbMissing).toBe(true)

  const thumbTiny = await makeSender(
    defaultFiles({ "blog/videos/p/thumb.jpg": new Uint8Array([0xff, 0xd8, 0xff]) }),
    fetch,
  )(videoInput({ video: { captionsKey: null } }), baseSession())
  expect(`problem` in thumbTiny).toBe(true)

  const thumbBig = await makeSender(
    defaultFiles({ "blog/videos/p/thumb.jpg": new Uint8Array(2_000_001) }),
    fetch,
  )(videoInput({ video: { captionsKey: null } }), baseSession())
  expect(`problem` in thumbBig).toBe(true)

  expect(requests.filter((r) => r.url.startsWith(CAPTIONS_URL))).toHaveLength(0)
  expect(requests.filter((r) => r.url.startsWith(THUMBNAIL_URL))).toHaveLength(0)
})
