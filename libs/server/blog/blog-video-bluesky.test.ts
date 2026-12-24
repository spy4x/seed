/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { findBlueskyPostByLink } from "@spy4x/integrations/bluesky"
import { PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { VideoSendInput } from "./blog-video-send-job.ts"
import {
  BLUESKY_VIDEO_MAX,
  type BlueskyVideoClient,
  blueskyVideoClient,
  blueskyVideoSender,
  readBlueskyVideoSender,
} from "./blog-video-bluesky.ts"

const PASSWORD = `abcd-efgh-ijkl-mnop`
const SITE = `https://example.com`
const DID = `did:plc:example`
const POST_URL = `https://bsky.app/profile/${DID}/post/3kabc`
const LINK = `${SITE}/blog/a-post?utm_source=bluesky`

type Sent = Parameters<BlueskyVideoClient[`send`]>[0]

function setup(
  answer: Awaited<ReturnType<BlueskyVideoClient[`send`]>> = {
    success: true,
    output: { url: POST_URL },
  },
  file: Uint8Array | null = new Uint8Array([1, 2, 3]),
) {
  const calls: Sent[] = []
  const reads: string[] = []
  const send = blueskyVideoSender({
    client: {
      send: (sent) => {
        calls.push(sent)
        return Promise.resolve(answer)
      },
    },
    files: {
      read: (key) => {
        reads.push(key)
        return Promise.resolve(file)
      },
    },
    siteUrl: SITE,
    appPassword: PASSWORD,
  })
  return { calls, reads, send }
}

function input(
  extra: {
    addUtm?: boolean
    post?: Partial<VideoSendInput[`post`]>
    video?: Partial<VideoSendInput[`video`]>
  } = {},
): VideoSendInput {
  return {
    channel: {
      id: `c`,
      name: `Channel`,
      kind: `bluesky`,
      address: `example.com`,
      utmSource: `bluesky`,
      addUtm: extra.addUtm ?? true,
      archived: false,
    },
    post: {
      id: `p`,
      slug: `a-post`,
      language: `en`,
      title: `A post`,
      description: `About it.`,
      intro: null,
      tldr: [`One`],
      ...extra.post,
    },
    video: {
      id: `v`,
      kind: PostVideoKind.SHORT,
      status: PostVideoStatus.APPROVED,
      cutVersion: 1,
      fileKey: `blog/videos/p/v.mp4`,
      contentType: `video/mp4`,
      size: 3,
      title: null,
      description: null,
      chapters: [],
      captionsKey: null,
      thumbnailKey: null,
      publishAt: null,
      ...extra.video,
    },
  }
}

interface Request {
  method: string
  host: string
  path: string
  headers: Headers
  body: unknown
}

/** A Bluesky of one account over `fetch`; `answers` replaces the answer of a path's last part. */
function fakeBluesky(answers: Record<string, () => Response> = {}) {
  const requests: Request[] = []
  const blob = { $type: `blob`, ref: { $link: `bafyvideo` }, mimeType: `video/mp4`, size: 3 }
  const normal: Record<string, () => Response> = {
    "com.atproto.server.createSession": () =>
      Response.json({ did: DID, handle: `example.com`, accessJwt: `access-token` }),
    "com.atproto.server.getServiceAuth": () => Response.json({ token: `service-token` }),
    "app.bsky.video.getUploadLimits": () => Response.json({ canUpload: true }),
    "app.bsky.video.uploadVideo": () =>
      Response.json({ jobId: `job-1`, state: `JOB_STATE_ENCODING` }),
    "app.bsky.video.getJobStatus": () =>
      Response.json({ jobStatus: { jobId: `job-1`, state: `JOB_STATE_COMPLETED`, blob } }),
    "com.atproto.repo.createRecord": () =>
      Response.json({ uri: `at://${DID}/app.bsky.feed.post/3kabc`, cid: `bafypost` }),
  }
  const fake: typeof fetch = (to, init) => {
    const url = new URL(String(to))
    const path = url.pathname.replace(`/xrpc/`, ``)
    requests.push({
      method: init?.method ?? `GET`,
      host: url.host,
      path,
      headers: new Headers(init?.headers),
      body: init?.body,
    })
    const answer = answers[path] ?? normal[path]
    return Promise.resolve(answer ? answer() : new Response(null, { status: 404 }))
  }
  return { request: { fetch: fake, sleep: () => Promise.resolve() }, requests, blob }
}

const refused = (status: number, message: string) => () =>
  Response.json({ error: `Refused`, message }, { status })

const files = { read: () => Promise.resolve(new Uint8Array([1, 2, 3])) }

/** The sender over the real client and `bluesky`. */
function realSender(bluesky: ReturnType<typeof fakeBluesky>) {
  const account = { identifier: `example.com`, appPassword: PASSWORD }
  return blueskyVideoSender({
    client: blueskyVideoClient(account, bluesky.request),
    files,
    siteUrl: SITE,
    appPassword: PASSWORD,
  })
}

/** An environment that holds `values`. */
const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

Deno.test(`bluesky video: a WebM file is refused without a read or a call`, async () => {
  const { calls, reads, send } = setup()
  expect(await send(input({ video: { contentType: `video/webm` } }))).toEqual({
    problem: `The video is video/webm; Bluesky takes only MP4.`,
  })
  expect([calls.length, reads.length]).toEqual([0, 0])
})

Deno.test(`bluesky video: a file of exactly 50 MB is sent`, async () => {
  const { calls, send } = setup()
  expect(await send(input({ video: { size: BLUESKY_VIDEO_MAX } }))).toEqual({ url: POST_URL })
  expect(calls).toHaveLength(1)
})

Deno.test(`bluesky video: a file over 50 MB is refused with both sizes, without a read or a call`, async () => {
  const { calls, reads, send } = setup()
  expect(await send(input({ video: { size: 50 * 1024 * 1024 + 1 } }))).toEqual({
    problem: `The video is 50.0 MB; this server sends at most 50 MB to Bluesky.`,
  })
  expect(await send(input({ video: { size: Math.round(61.2 * 1024 * 1024) } }))).toEqual({
    problem: `The video is 61.2 MB; this server sends at most 50 MB to Bluesky.`,
  })
  expect([calls.length, reads.length]).toEqual([0, 0])
})

Deno.test(`bluesky video: a file gone from the store is a problem and sends nothing`, async () => {
  const { calls, send } = setup(undefined, null)
  expect(await send(input())).toEqual({ problem: `The video's file is gone from the file store` })
  expect(calls).toHaveLength(0)
})

Deno.test(`bluesky video: the client gets the file, the text ending in the link, the language and the alt text`, async () => {
  const { calls, reads, send } = setup()
  expect(await send(input())).toEqual({ url: POST_URL })
  expect(reads).toEqual([`blog/videos/p/v.mp4`])
  expect(calls).toEqual([{
    data: new Uint8Array([1, 2, 3]),
    text: `A post\n\nAbout it.\n\n${LINK}#short`,
    link: `${LINK}#short`,
    langs: [`en`],
    alt: `A post`,
  }])
})

Deno.test(`bluesky video: a channel that adds no utm_source gets the plain link with #short`, async () => {
  const { calls, send } = setup()
  await send(input({ addUtm: false }))
  expect(calls.map((call) => call.link)).toEqual([`${SITE}/blog/a-post#short`])
})

Deno.test(`bluesky video: the video's own title is the alt text`, async () => {
  const { calls, send } = setup()
  await send(input({ video: { title: `The Short` } }))
  expect(calls.map((call) => call.alt)).toEqual([`The Short`])
})

Deno.test(`bluesky video: a long intro is left out, so the text is the title and the link`, async () => {
  const { calls, send } = setup()
  await send(input({ post: { intro: `Q`.repeat(300) } }))
  expect(calls.map((call) => call.text)).toEqual([`A post\n\n${LINK}#short`])
})

Deno.test(`bluesky video: a title too long for the post is cut to 300 characters with the link whole`, async () => {
  const { calls, send } = setup()
  await send(input({ post: { title: `T`.repeat(400) } }))
  expect(calls).toHaveLength(1)
  expect(calls[0].text).toHaveLength(300)
  expect(calls[0].text.endsWith(`T…\n\n${LINK}#short`)).toBe(true)
})

Deno.test(`bluesky video: an unsure post says the video may have been sent`, async () => {
  const { send } = setup({ success: false, error: `timed out; the post may exist, look it up` })
  expect(await send(input())).toEqual({
    problem: `timed out; the post may exist, look it up. It may have been sent; check the channel.`,
  })
})

Deno.test(`bluesky video: the app password in an error never reaches the problem`, async () => {
  const { send } = setup({ success: false, error: `bad password ${PASSWORD}` })
  expect(await send(input())).toEqual({ problem: `bad password <REDACTED:TOKEN>` })
})

Deno.test(`bluesky video: the real client signs in, asks for the limits, uploads, waits for the job and posts`, async () => {
  const bluesky = fakeBluesky()
  expect(await realSender(bluesky)(input())).toEqual({ url: POST_URL })
  const { requests } = bluesky
  expect(requests.map(({ method, host, path }) => `${method} ${host} ${path}`)).toEqual([
    `POST bsky.social com.atproto.server.createSession`,
    `GET bsky.social com.atproto.server.getServiceAuth`,
    `GET video.bsky.app app.bsky.video.getUploadLimits`,
    `GET bsky.social com.atproto.server.getServiceAuth`,
    `POST video.bsky.app app.bsky.video.uploadVideo`,
    `GET video.bsky.app app.bsky.video.getJobStatus`,
    `POST bsky.social com.atproto.repo.createRecord`,
  ])
  expect(JSON.parse(requests[0].body as string)).toEqual({
    identifier: `example.com`,
    password: PASSWORD,
  })
  for (const { path, headers, body } of requests.slice(1)) {
    expect(`${path} ${JSON.stringify([...headers])} ${body}`).not.toContain(PASSWORD)
  }
  expect(requests[4].body).toEqual(new Uint8Array([1, 2, 3]))
  expect(JSON.parse(requests[6].body as string).record).toMatchObject({
    text: `A post\n\nAbout it.\n\n${LINK}#short`,
    langs: [`en`],
    embed: {
      $type: `app.bsky.embed.video`,
      video: bluesky.blob,
      alt: `A post`,
      aspectRatio: { width: 9, height: 16 },
    },
  })
})

Deno.test(`bluesky video: a failure before the post keeps its reason, and nothing after it is called`, async () => {
  const cases = [
    {
      path: `com.atproto.server.createSession`,
      answer: refused(401, `Invalid password ${PASSWORD}`),
      reason: `Invalid password`,
    },
    {
      path: `app.bsky.video.getUploadLimits`,
      answer: () => Response.json({ canUpload: true, remainingDailyVideos: 0 }),
      reason: `bluesky daily video limit reached: 0 videos left`,
    },
    {
      path: `app.bsky.video.uploadVideo`,
      answer: refused(400, `The file is broken`),
      reason: `The file is broken`,
    },
    {
      path: `app.bsky.video.getJobStatus`,
      answer: () =>
        Response.json({
          jobStatus: { jobId: `job-1`, state: `JOB_STATE_FAILED`, message: `Too long` },
        }),
      reason: `bluesky could not process the video: Too long`,
    },
  ]
  for (const { path, answer, reason } of cases) {
    const bluesky = fakeBluesky({ [path]: answer })
    const result = await realSender(bluesky)(input())
    expect(result).toEqual({ problem: expect.stringContaining(reason) })
    expect(JSON.stringify(result)).not.toContain(PASSWORD)
    expect(JSON.stringify(result)).not.toContain(`may have been sent`)
    expect(bluesky.requests.at(-1)?.path).toBe(path)
  }
})

Deno.test(`bluesky video: a post Bluesky refused is sure, a post it answered with a server error is not`, async () => {
  const path = `com.atproto.repo.createRecord`
  const sure = await realSender(fakeBluesky({ [path]: refused(400, `Bad record`) }))(input())
  expect(sure).toEqual({ problem: expect.stringContaining(`Bad record`) })
  expect(JSON.stringify(sure)).not.toContain(`may have been sent`)

  const bluesky = fakeBluesky({ [path]: refused(502, `Upstream failed`) })
  expect(await realSender(bluesky)(input())).toEqual({
    problem: expect.stringMatching(/It may have been sent; check the channel\.$/),
  })
  expect(bluesky.requests.filter((request) => request.path === path)).toHaveLength(1)
})

Deno.test(`bluesky video: a link post that looks for its own link does not find the video's post`, async () => {
  const bluesky = fakeBluesky()
  await realSender(bluesky)(input())
  const posted = bluesky.requests.find(({ path }) => path === `com.atproto.repo.createRecord`)
  expect(posted).toBeDefined()
  const { record } = JSON.parse(posted!.body as string)
  const feed = () =>
    Response.json({
      feed: [{
        post: {
          uri: `at://${DID}/app.bsky.feed.post/3kabc`,
          cid: `bafypost`,
          author: { did: DID, handle: `example.com` },
          record,
        },
      }],
    })
  const find = (uri: string) =>
    findBlueskyPostByLink({
      actor: DID,
      uri,
      fetch: () => Promise.resolve(feed()),
    })
  expect(await find(LINK)).toMatchObject({ success: true, output: null })
  expect(await find(`${LINK}#short`)).toMatchObject({ success: true, output: { url: POST_URL } })
})

Deno.test(`bluesky video: without both the identifier and the app password there is no sender`, () => {
  const deps = { files, siteUrl: SITE }
  expect(readBlueskyVideoSender(env({}), deps)).toBeNull()
  expect(readBlueskyVideoSender(env({ BLUESKY_IDENTIFIER: `example.com` }), deps)).toBeNull()
  expect(readBlueskyVideoSender(env({ BLUESKY_APP_PASSWORD: PASSWORD }), deps)).toBeNull()
})

Deno.test(`bluesky video: with both keys the sender signs in at Bluesky, or at BLUESKY_SERVICE when set`, async () => {
  const keys = { BLUESKY_IDENTIFIER: `example.com`, BLUESKY_APP_PASSWORD: PASSWORD }
  for (
    const [values, host] of [
      [keys, `bsky.social`],
      [{ ...keys, BLUESKY_SERVICE: `https://pds.example.com` }, `pds.example.com`],
    ] as const
  ) {
    const { request, requests } = fakeBluesky()
    const send = readBlueskyVideoSender(env(values), { files, siteUrl: SITE, request })
    expect(await send?.(input())).toEqual({ url: POST_URL })
    expect(requests[0].host).toBe(host)
  }
})
