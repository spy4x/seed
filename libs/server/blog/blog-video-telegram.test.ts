/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { FakeTime } from "@std/testing/time"
import type { TelegramResult } from "@spy4x/integrations/telegram"
import { PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { VideoSendInput, VideoSendSession } from "./blog-video-send-job.ts"
import { TELEGRAM_VIDEO_MAX, telegramVideoSender } from "./blog-video-telegram.ts"

const NO_SESSION: VideoSendSession = {
  uploadUrl: null,
  externalVideoId: null,
  captionsSent: false,
  thumbnailSent: false,
  saveUploadUrl: () => Promise.resolve(),
  saveExternalVideoId: () => Promise.resolve(),
  markCaptionsSent: () => Promise.resolve(),
  markThumbnailSent: () => Promise.resolve(),
}

const TOKEN = `123456:SECRET-token`
const SITE = `https://example.com`

interface Call {
  method: string
  params: Record<string, unknown>
  options: unknown
}

function setup(
  answer: TelegramResult<{ message_id: number }> = {
    ok: true,
    result: { message_id: 7 },
    attempts: 1,
  },
  file: Uint8Array | null = new Uint8Array([1, 2, 3]),
) {
  const calls: Call[] = []
  const reads: string[] = []
  const signals: (AbortSignal | undefined)[] = []
  const sender = telegramVideoSender({
    client: {
      call: <T>(method: string, params: object, options: unknown) => {
        calls.push({ method, params: params as Record<string, unknown>, options })
        return Promise.resolve(answer as TelegramResult<T>)
      },
    },
    files: {
      read: (key, options?: { signal?: AbortSignal }) => {
        reads.push(key)
        signals.push(options?.signal)
        return Promise.resolve(file)
      },
    },
    siteUrl: SITE,
    token: TOKEN,
  })
  return { calls, reads, signals, send: (value: VideoSendInput) => sender(value, NO_SESSION) }
}

/** A sender over a file store whose `read` is `read`; no call is expected. */
function senderReading(read: (signal?: AbortSignal) => Promise<Uint8Array | null>) {
  const calls: string[] = []
  const sender = telegramVideoSender({
    client: {
      call: (method: string) => {
        calls.push(method)
        return Promise.reject(new Error(`not expected`))
      },
    },
    files: { read: (_key, options?: { signal?: AbortSignal }) => read(options?.signal) },
    siteUrl: SITE,
    token: TOKEN,
  })
  return { calls, send: (value: VideoSendInput) => sender(value, NO_SESSION) }
}

function input(
  extra: { address?: string; size?: number; post?: Partial<VideoSendInput[`post`]> } = {},
): VideoSendInput {
  return {
    channel: {
      id: `c`,
      name: `Channel`,
      kind: `telegram`,
      address: extra.address ?? `https://t.me/example_channel`,
      utmSource: `telegram`,
      addUtm: true,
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
      topic: null,
      ...extra.post,
    },
    video: {
      id: `v`,
      kind: PostVideoKind.SHORT,
      status: PostVideoStatus.APPROVED,
      cutVersion: 1,
      fileKey: `blog/videos/p/v.mp4`,
      contentType: `video/mp4`,
      size: extra.size ?? 3,
      title: null,
      description: null,
      chapters: [],
      captionsKey: null,
      thumbnailKey: null,
      publishAt: null,
    },
  }
}

Deno.test(`telegram video: an address that is no public channel is a problem and sends nothing`, async () => {
  const { calls, reads, send } = setup()
  const result = await send(input({ address: `https://example.com/x` }))
  expect(result).toEqual({
    problem: `the channel's address is not a public Telegram channel (https://t.me/name)`,
  })
  expect([calls.length, reads.length]).toEqual([0, 0])
})

Deno.test(`telegram video: a file of exactly 50 MB is sent`, async () => {
  const { calls, send } = setup()
  expect(await send(input({ size: TELEGRAM_VIDEO_MAX }))).toEqual({
    url: `https://t.me/example_channel/7`,
  })
  expect(calls).toHaveLength(1)
})

Deno.test(`telegram video: a file over 50 MB is refused with both sizes, without a read or a call`, async () => {
  const { calls, reads, send } = setup()
  const result = await send(input({ size: TELEGRAM_VIDEO_MAX + 1 }))
  expect(result).toEqual({
    problem: `The video is 50.0 MB; Telegram takes at most 50 MB from a bot.`,
  })
  expect([calls.length, reads.length]).toEqual([0, 0])
  const big = await setup().send(input({ size: Math.round(61.2 * 1024 * 1024) }))
  expect(big).toEqual({ problem: `The video is 61.2 MB; Telegram takes at most 50 MB from a bot.` })
})

Deno.test(`telegram video: a file gone from the store is a problem and sends nothing`, async () => {
  const { calls, send } = setup(undefined, null)
  expect(await send(input())).toEqual({ problem: `The video's file is gone from the file store` })
  expect(calls).toHaveLength(0)
})

Deno.test(`telegram video: a file not read within a minute is a problem and nothing is sent`, async () => {
  const time = new FakeTime()
  try {
    const { calls, send } = senderReading((signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener(`abort`, () => reject(signal.reason))
      })
    )
    let result: unknown
    send(input()).then((value) => result = value)
    await time.tickAsync(59_999)
    expect(result).toBeUndefined()
    await time.tickAsync(1)
    await time.runMicrotasks()
    expect(result).toEqual({
      problem: `The video's file could not be read from the file store in time; nothing was sent`,
    })
    expect(calls).toHaveLength(0)
  } finally {
    time.restore()
  }
})

Deno.test(`telegram video: a file store error before the deadline is thrown`, async () => {
  const { calls, send } = senderReading(() => Promise.reject(new Error(`store is down`)))
  await expect(send(input())).rejects.toThrow(`store is down`)
  expect(calls).toHaveLength(0)
})

Deno.test(`telegram video: the call is one attempt that uploads the file with the full text as caption`, async () => {
  const { calls, reads, signals, send } = setup()
  expect(await send(input())).toEqual({ url: `https://t.me/example_channel/7` })
  expect(reads).toEqual([`blog/videos/p/v.mp4`])
  expect(signals[0]).toBeInstanceOf(AbortSignal)
  const [call] = calls
  expect(call.method).toBe(`sendVideo`)
  expect(call.options).toEqual({ retry: false, timeoutMs: 300_000 })
  const { video, ...rest } = call.params
  expect(video).toBeInstanceOf(Blob)
  expect((video as File).name).toBe(`short.mp4`)
  expect((video as Blob).type).toBe(`video/mp4`)
  expect(rest).toEqual({
    chat_id: `@example_channel`,
    caption: expect.stringMatching(
      /^<b>A post<\/b>\n\nAbout it\.\n\n• One\n\nhttps:\/\/example\.com\/.*a-post/,
    ),
    parse_mode: `HTML`,
    supports_streaming: true,
  })
})

Deno.test(`telegram video: a text over 1,024 characters is cut to the bold title and the link`, async () => {
  const { calls, send } = setup()
  await send(input({ post: { description: `Q`.repeat(1100) } }))
  const caption = calls[0].params.caption as string
  expect(caption).toMatch(
    /^<b>A post<\/b>\n\nhttps:\/\/example\.com\/blog\/a-post\?utm_source=telegram$/,
  )
  expect(caption).not.toContain(`Q`)
})

Deno.test(`telegram video: a refusal Telegram explained is a problem without may-have-been-sent`, async () => {
  const { send } = setup({
    ok: false,
    code: `http_error`,
    status: 400,
    message: `Bad Request: chat not found`,
    attempts: 1,
  })
  expect(await send(input())).toEqual({ problem: `Bad Request: chat not found` })
})

Deno.test(`telegram video: a server error or a timeout says the video may have been sent`, async () => {
  for (
    const failure of [
      { code: `http_error` as const, status: 502, message: `Bad Gateway` },
      { code: `timeout` as const, message: `timed out` },
    ]
  ) {
    const { send } = setup({ ok: false, attempts: 1, ...failure })
    expect(await send(input())).toEqual({
      problem: `${failure.message}. It may have been sent; check the channel.`,
    })
  }
})

Deno.test(`telegram video: the bot token in Telegram's message never reaches the problem`, async () => {
  const { send } = setup({
    ok: false,
    code: `http_error`,
    status: 401,
    message: `Unauthorized for ${TOKEN}`,
    attempts: 1,
  })
  const result = await send(input())
  expect(JSON.stringify(result)).not.toContain(TOKEN)
  expect(result).toEqual({ problem: `Unauthorized for <REDACTED:TOKEN>` })
})
