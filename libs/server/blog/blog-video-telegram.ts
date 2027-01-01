import type { TelegramMessage, TelegramResult } from "@spy4x/integrations/telegram"
import { channelUtmSource } from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import { autoPostReason } from "./auto-post.ts"
import {
  TELEGRAM_CAPTION_MAX,
  telegramChatId,
  telegramHtml,
  telegramMayHaveSent,
} from "./blog-post-telegram-job.ts"
import {
  VIDEO_SEND_READ_TIMEOUT_MS,
  VIDEO_SEND_UPLOAD_TIMEOUT_MS,
  type VideoSender,
} from "./blog-video-send-job.ts"
import { socialTexts } from "./social-texts.ts"

/**
 * The Telegram {@link VideoSender}: the post's Telegram text as the caption of the video, uploaded
 * by the bot (`TELEGRAM_BOT_TOKEN`) to the channel at `https://t.me/<name>`. The bot must be an
 * administrator of that channel. The job marks the send before calling, so the upload is never
 * repeated; a failure that may have sent the video says so.
 *
 * @module
 */

/** The one Bot API call the sender makes: one attempt, with the time a large upload needs. */
export interface TelegramVideoClient {
  call<T>(
    method: string,
    params: object,
    options: { retry: false; timeoutMs: number },
  ): Promise<TelegramResult<T>>
}

/** The largest file a bot may upload to Telegram. */
export const TELEGRAM_VIDEO_MAX = 50 * 1024 * 1024

/** What the sender uses; `token` is only kept out of stored errors. */
export interface TelegramVideoSenderDeps {
  client: TelegramVideoClient
  files: Pick<ServerFiles, `read`>
  /** The website's origin, such as `https://seedsaas.com`. */
  siteUrl: string
  token: string
}

/** The sender of Short videos to Telegram channels. */
export function telegramVideoSender(
  { client, files, siteUrl, token }: TelegramVideoSenderDeps,
): VideoSender {
  return async ({ channel, post, video }) => {
    const chatId = telegramChatId(channel.address)
    if (chatId === null) {
      return {
        problem: `the channel's address is not a public Telegram channel (https://t.me/name)`,
      }
    }
    if (video.size > TELEGRAM_VIDEO_MAX) {
      const megabytes = (video.size / 1024 / 1024).toFixed(1)
      return { problem: `The video is ${megabytes} MB; Telegram takes at most 50 MB from a bot.` }
    }
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(), VIDEO_SEND_READ_TIMEOUT_MS)
    let bytes: Uint8Array | null
    try {
      bytes = await files.read(video.fileKey, { signal: deadline.signal })
    } catch (error) {
      if (!deadline.signal.aborted) throw error
      return {
        problem: `The video's file could not be read from the file store in time; nothing was sent`,
      }
    } finally {
      clearTimeout(timer)
    }
    if (bytes === null) return { problem: `The video's file is gone from the file store` }
    const utm = channelUtmSource(channel)
    let caption = telegramHtml(socialTexts(post, siteUrl, utm).telegram)
    if (caption.length > TELEGRAM_CAPTION_MAX) {
      // Too long for a caption: the bold title and the link.
      caption = telegramHtml(
        socialTexts({ ...post, intro: null, description: ``, tldr: [] }, siteUrl, utm).telegram,
      )
    }
    const sent = await client.call<TelegramMessage>(
      `sendVideo`,
      {
        chat_id: chatId,
        video: new File(
          // The file store reads into a plain `ArrayBuffer`; the type only says it may be shared.
          [bytes as Uint8Array<ArrayBuffer>],
          `short.${video.contentType.slice(6)}`,
          { type: video.contentType },
        ),
        caption: caption.html,
        parse_mode: `HTML`,
        supports_streaming: true,
      },
      { retry: false, timeoutMs: VIDEO_SEND_UPLOAD_TIMEOUT_MS },
    )
    if (sent.ok) return { url: `https://t.me/${chatId.slice(1)}/${sent.result.message_id}` }
    const reason = autoPostReason(sent.message, [token])
    return {
      problem: telegramMayHaveSent(sent)
        ? `${reason}. It may have been sent; check the channel.`
        : reason,
    }
  }
}
