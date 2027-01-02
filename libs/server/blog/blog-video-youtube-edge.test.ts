/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import type { VideoSendInput, VideoSendSession } from "./blog-video-send-job.ts"
import { youtubeVideoSender } from "./blog-video-youtube.ts"

const TOKEN_URL = `https://oauth2.googleapis.com/token`
const CLIENT_ID = `test-client-id.apps.googleusercontent.com`
const CLIENT_SECRET = `test-client-secret-XYZ123`
const REFRESH_TOKEN = `test-refresh-token-ABC789`
const ACCESS_TOKEN = `test-access-token-TOK456`
const UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=session-555`
const VIDEO_ID = `dQw4w9WgXcQ`
const NOW = Date.parse(`2030-03-01T08:00:00.000Z`)

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": `application/json` },
  })
}

function makeInput(
  video: Partial<VideoSendInput[`video`]> = {},
  post: Partial<VideoSendInput[`post`]> = {},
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
      ...post,
    },
    video: {
      id: `v`,
      kind: PostVideoKind.VIDEO,
      status: PostVideoStatus.APPROVED,
      cutVersion: 1,
      fileKey: `blog/videos/p/v.mp4`,
      contentType: `video/mp4`,
      size: 4,
      title: `Video title`,
      description: `Video description.`,
      chapters: [],
      captionsKey: null,
      thumbnailKey: null,
      publishAt: null,
      ...video,
    },
  }
}

function makeSession(uploadUrl: string | null = null): VideoSendSession {
  const session: VideoSendSession = {
    uploadUrl,
    externalVideoId: null,
    captionsSent: false,
    thumbnailSent: false,
    saveUploadUrl(url) {
      session.uploadUrl = url
      return Promise.resolve()
    },
    saveExternalVideoId(id) {
      session.externalVideoId = id
      return Promise.resolve()
    },
    markCaptionsSent() {
      session.captionsSent = true
      return Promise.resolve()
    },
    markThumbnailSent() {
      session.thumbnailSent = true
      return Promise.resolve()
    },
  }
  return session
}

const files: Pick<ServerFiles, `readRange`> = {
  readRange(_key, pick) {
    const data = new Uint8Array(4)
    const range = pick(data.length)
    return Promise.resolve({
      size: data.length,
      range,
      bytes: range ? data.slice(range.start, range.end + 1) : new Uint8Array(),
    })
  },
}

function sendWith(
  onReq: (url: string, init?: RequestInit) => Response,
  session = makeSession(),
  video: Partial<VideoSendInput[`video`]> = {},
  post: Partial<VideoSendInput[`post`]> = {},
) {
  return youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: `https://example.com`,
    now: () => NOW,
    fetch: (input, init) => Promise.resolve(onReq(String(input), init)),
    sleep: () => Promise.resolve(),
  })(makeInput(video, post), session)
}

Deno.test(`youtube video: falls back to post title and description when video fields are null and skips blank chapters`, async () => {
  let snippet: { title: string; description: string } | null = null
  const result = await sendWith(
    (url, init) => {
      if (url === TOKEN_URL) {
        return jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 })
      }
      if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
        snippet = JSON.parse(String(init.body)).snippet
        return new Response(null, { status: 200, headers: { Location: UPLOAD_URL } })
      }
      return jsonResponse({ id: VIDEO_ID })
    },
    makeSession(),
    {
      title: null,
      description: null,
      chapters: [
        { start: 0, title: `   ` },
        { start: 10, title: `<>` },
        { start: 20, title: `Real` },
      ],
    },
    { title: `Fallback title`, description: `Fallback description.` },
  )
  expect(result).toEqual({
    url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    externalVideoId: VIDEO_ID,
  })
  expect(snippet).toMatchObject({
    title: `Fallback title`,
    description:
      `Fallback description.\n\n0:20 Real\n\nhttps://example.com/blog/a-post?utm_source=youtube`,
  })
})

Deno.test(`youtube video: mid-upload token refresh distinguishes invalid_grant from transient failure`, async () => {
  for (
    const [status, error, expectedKey, expectedCalls] of [
      [400, `invalid_grant`, `problem`, 2],
      [503, `server_error`, `retry`, 4],
    ] as const
  ) {
    let calls = 0
    const result = await sendWith(
      (url) => {
        if (url !== TOKEN_URL) return jsonResponse({ error: { message: `expired` } }, 401)
        return ++calls === 1
          ? jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 })
          : jsonResponse({ error, error_description: `bad ${REFRESH_TOKEN}` }, status)
      },
      makeSession(UPLOAD_URL),
    )
    expect(calls).toBe(expectedCalls)
    expect(expectedKey in result).toBe(true)
    expect(JSON.stringify(result)).not.toContain(REFRESH_TOKEN)
  }
})

Deno.test(`youtube short: includes longVideoUrl when set, omits it when empty or for long video, and keeps both links within 5000 code points`, async () => {
  const longUrl = `https://www.youtube.com/watch?v=longVideo01`
  const postLink = `https://example.com/blog/a-post?utm_source=youtube`
  const future = new Date(`2030-03-01T09:00:00.000Z`)
  const seen: { description: string; status: unknown }[] = []
  const sender = youtubeVideoSender({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    files,
    siteUrl: `https://example.com`,
    now: () => NOW,
    fetch: (input, init) => {
      const url = String(input)
      if (url === TOKEN_URL) {
        return Promise.resolve(jsonResponse({ access_token: ACCESS_TOKEN, expires_in: 3600 }))
      }
      if (init?.method === `POST` && url.includes(`uploadType=resumable`)) {
        const body = JSON.parse(String(init.body))
        seen.push({ description: body.snippet.description, status: body.status })
        return Promise.resolve(
          new Response(null, { status: 200, headers: { Location: UPLOAD_URL } }),
        )
      }
      return Promise.resolve(jsonResponse({ id: VIDEO_ID }))
    },
    sleep: () => Promise.resolve(),
  })

  await sender(
    {
      ...makeInput({
        kind: PostVideoKind.SHORT,
        description: `Quick tip.`,
        publishAt: future,
      }),
      longVideoUrl: longUrl,
    },
    makeSession(),
  )
  await sender(
    {
      ...makeInput({ kind: PostVideoKind.SHORT, description: `Quick tip.` }),
      longVideoUrl: null,
    },
    makeSession(),
  )
  await sender(
    {
      ...makeInput({ kind: PostVideoKind.VIDEO, description: `Full talk.` }),
      longVideoUrl: longUrl,
    },
    makeSession(),
  )
  await sender(
    {
      ...makeInput({ kind: PostVideoKind.SHORT, description: `🚀`.repeat(5000) }),
      longVideoUrl: `<${longUrl}>`,
    },
    makeSession(),
  )

  expect(seen[0].description).toBe(`Quick tip.\n\n${longUrl}\n${postLink}`)
  expect(seen[0].status).toEqual({
    privacyStatus: `private`,
    publishAt: future.toISOString(),
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: false,
  })
  expect(seen[1].description).toBe(`Quick tip.\n\n${postLink}`)
  expect(seen[2].description).toBe(`Full talk.\n\n${postLink}`)
  expect(seen[3].description).not.toMatch(/[<>]/)
  expect(Array.from(seen[3].description).length).toBeLessThanOrEqual(5000)
  expect(seen[3].description.endsWith(`${longUrl}\n${postLink}`)).toBe(true)
})
