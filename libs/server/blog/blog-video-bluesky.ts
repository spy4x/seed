import { postBlueskyVideo, uploadBlueskyVideo } from "@spy4x/integrations/bluesky"
import { blogPostPath, channelUtmSource, withUtmSource } from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import { autoPostReason, mayHavePosted } from "./auto-post.ts"
import {
  type BlueskyAccount,
  type BlueskyRequest,
  blueskySession,
  blueskyText,
  readBlueskyAccount,
} from "./blog-post-bluesky-job.ts"
import type { VideoSender } from "./blog-video-send-job.ts"

/**
 * The Bluesky {@link VideoSender}: the post's short text with its link and the uploaded video, on
 * the account `BLUESKY_IDENTIFIER` signs in to with `BLUESKY_APP_PASSWORD`, whatever the channel's
 * address. The job marks the send before calling, so the post is never repeated; a failure that
 * may have posted the video says so.
 *
 * @module
 */

/** The one call the sender makes: signs in, uploads the video and posts it. */
export interface BlueskyVideoClient {
  send(input: {
    data: Uint8Array<ArrayBuffer>
    text: string
    link: string
    langs: string[]
    alt: string
  }): Promise<{ success: true; output: { url: string } } | { success: false; error: string }>
}

/**
 * The largest video this server sends to Bluesky. Bluesky takes more; the limit is ours, because
 * the worker holds the whole file in memory (`WORKER_MEM_LIMIT`).
 */
export const BLUESKY_VIDEO_MAX = 50 * 1024 * 1024

/** What the sender uses; `appPassword` is only kept out of stored errors. */
export interface BlueskyVideoSenderDeps {
  client: BlueskyVideoClient
  files: Pick<ServerFiles, `read`>
  /** The website's origin, such as `https://seedsaas.com`. */
  siteUrl: string
  appPassword: string
}

/** The client of `account`, from `@spy4x/integrations/bluesky`. */
export function blueskyVideoClient(
  account: BlueskyAccount,
  request: BlueskyRequest = {},
): BlueskyVideoClient {
  return {
    async send({ data, text, link, langs, alt }) {
      const signedIn = await blueskySession(account, request)
      if (!signedIn.success) return signedIn
      const session = signedIn.output
      const uploaded = await uploadBlueskyVideo({ ...request, session, data })
      if (!uploaded.success) return uploaded
      return await postBlueskyVideo({
        ...request,
        session,
        text,
        link,
        langs,
        // `video:cut` makes every Short 1080x1920.
        video: { blob: uploaded.output, alt, aspectRatio: { width: 9, height: 16 } },
      })
    },
  }
}

/** The sender of Short videos to Bluesky. */
export function blueskyVideoSender(
  { client, files, siteUrl, appPassword }: BlueskyVideoSenderDeps,
): VideoSender {
  return async ({ channel, post, video }) => {
    if (video.contentType !== `video/mp4`) {
      return { problem: `The video is ${video.contentType}; Bluesky takes only MP4.` }
    }
    if (video.size > BLUESKY_VIDEO_MAX) {
      const megabytes = (video.size / 1024 / 1024).toFixed(1)
      return {
        problem: `The video is ${megabytes} MB; this server sends at most 50 MB to Bluesky.`,
      }
    }
    const bytes = await files.read(video.fileKey)
    if (bytes === null) return { problem: `The video's file is gone from the file store` }
    // The fragment makes this link differ from the automatic link post's. A retried link post looks
    // for its own link on the account first: without the fragment it would find this video, take it
    // for itself and post no link. The browser still opens the post, and the visit counts the same.
    const link = `${
      withUtmSource(`${siteUrl}${blogPostPath(post)}`, channelUtmSource(channel))
    }#short`
    const sent = await client.send({
      // The file store reads into a plain `ArrayBuffer`; the type only says it may be shared.
      data: bytes as Uint8Array<ArrayBuffer>,
      text: blueskyText(post, link),
      link,
      langs: [post.language],
      alt: video.title ?? post.title,
    })
    if (sent.success) return { url: sent.output.url }
    const reason = autoPostReason(sent.error, [appPassword])
    return {
      problem: mayHavePosted(sent.error)
        ? `${reason}. It may have been sent; check the channel.`
        : reason,
    }
  }
}

/** The sender from `BLUESKY_IDENTIFIER` and `BLUESKY_APP_PASSWORD`, or `null` without both. */
export function readBlueskyVideoSender(
  env: { get(name: string): string | undefined },
  { request, ...deps }: Pick<BlueskyVideoSenderDeps, `files` | `siteUrl`> & {
    request?: BlueskyRequest
  },
): VideoSender | null {
  const account = readBlueskyAccount(env)
  return account && blueskyVideoSender({
    ...deps,
    client: blueskyVideoClient(account, request),
    appPassword: account.appPassword,
  })
}
