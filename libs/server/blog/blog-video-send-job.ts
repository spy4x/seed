/**
 * The `blog.video-send` job: sends one approved cut of a post's video to one channel, at the
 * video's publish time (docs/blog.md, "Approval").
 *
 * @module
 */
import type postgres from "postgres"
import { type BlogChannelKind, PostVideoSendStatus, PostVideoStatus } from "@domain/blog"
import type { JobHandler } from "../jobs/jobs.ts"
import { postVideoSendRows, type VideoSendRow } from "./post-video-sends.ts"

/** What a sender gets: the channel, the post and the video, read from their rows at send time. */
export type VideoSendInput = Pick<VideoSendRow, `channel` | `post` | `video`>

/**
 * Where the channel shows the video, why it did not take it, or a transient failure to retry.
 * Every message holds no secret.
 */
export type VideoSendResult =
  | { url: string; externalVideoId?: string }
  | { problem: string }
  | { retry: string }

/** Persisted progress for a resumable sender (such as YouTube's upload session). */
export interface VideoSendSession {
  uploadUrl: string | null
  externalVideoId: string | null
  saveUploadUrl(uploadUrl: string): Promise<void>
  saveExternalVideoId(externalVideoId: string): Promise<void>
}

/**
 * Sends one video to one channel of its kind.
 *
 * Non-resumable senders are called at most once per send: the job marks the send before calling
 * and fails a marked send on retry. Resumable senders (`resumable: true`) are called again after
 * a crash or `{ retry }` result and resume from `session`.
 */
export interface VideoSender {
  (input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult>
  resumable?: true
}

/** What the job needs. */
export interface BlogVideoSendJobDeps {
  sql: postgres.Sql
  /** The sender of each channel kind; a kind without one fails its sends. */
  senders: Partial<Record<BlogChannelKind, VideoSender>>
}

/** The time each of the job's two saves gets: 10 s to connect and its statements. */
const SAVE_MS = 30_000

/** At most three statements follow it in a save, so they fit `SAVE_MS` after the connection. */
const STATEMENT_TIMEOUT_MS = 6_000

/** How long a sender gets to read the video's file. */
export const VIDEO_SEND_READ_TIMEOUT_MS = 60_000

/** How long a channel gets to take the upload. */
export const VIDEO_SEND_UPLOAD_TIMEOUT_MS = 300_000

/** The most one run takes. The worker's `stop_grace_period` must be longer. */
export const VIDEO_SEND_BUDGET_MS = SAVE_MS + VIDEO_SEND_READ_TIMEOUT_MS +
  VIDEO_SEND_UPLOAD_TIMEOUT_MS + SAVE_MS

/** Bounds each later statement of this transaction, its commit included. */
async function boundSave(tx: postgres.TransactionSql): Promise<void> {
  await tx.unsafe(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`)
}

const CUT_OFF = `An earlier run stopped before the channel answered and may have sent the video. ` +
  `Check the channel before sending it again.`

/**
 * The job, about one `post_video_sends` row, in two short transactions around the call, so no row
 * lock is held while a large file uploads. For non-resumable senders, the first fails a queued row
 * an earlier run already marked attempted, before any other check. A resumable sender with saved
 * progress (`uploadUrl` or `externalVideoId`) resumes even if the video or channel changed; with
 * no saved progress it still withdraws an ineligible send. The second settles the row as sent or
 * failed, or throws on `{ retry }` so the outbox retries while keeping `upload_url`.
 */
export function blogVideoSendJob({ sql, senders }: BlogVideoSendJobDeps): JobHandler {
  return async (event) => {
    const claimed = await sql.begin(async (tx) => {
      await boundSave(tx)
      const rows = postVideoSendRows(tx)
      const send = await rows.lockSend(event.aggregateId)
      if (!send || send.status !== PostVideoSendStatus.QUEUED) return null
      const { channel, post, video } = send
      const sender = senders[channel.kind]
      const resumable = sender?.resumable === true
      const hasProgress = send.uploadUrl !== null || send.externalVideoId !== null
      // Checked first for non-resumable senders: a send that may be on the channel is never
      // quietly withdrawn.
      if (send.attemptedAt && !resumable) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, { error: CUT_OFF })
        return null
      }
      if (
        !hasProgress && (
          video.status === PostVideoStatus.DRAFT || video.cutVersion !== send.cutVersion ||
          channel.archived
        )
      ) {
        await rows.settle(send.id, PostVideoSendStatus.WITHDRAWN)
        return null
      }
      if (!sender) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, {
          error: `No sender for ${channel.kind} channels`,
        })
        return null
      }
      if (!send.attemptedAt) await rows.markAttempted(send.id)
      return {
        id: send.id,
        sender,
        input: { channel, post, video },
        uploadUrl: send.uploadUrl,
        externalVideoId: send.externalVideoId,
      }
    })
    if (!claimed) return
    const session: VideoSendSession = {
      uploadUrl: claimed.uploadUrl,
      externalVideoId: claimed.externalVideoId,
      async saveUploadUrl(uploadUrl) {
        await postVideoSendRows(sql).saveUploadUrl(claimed.id, uploadUrl)
        session.uploadUrl = uploadUrl
      },
      async saveExternalVideoId(externalVideoId) {
        await postVideoSendRows(sql).saveExternalVideoId(claimed.id, externalVideoId)
        session.externalVideoId = externalVideoId
      },
    }
    const result = await claimed.sender(claimed.input, session)
    if (`retry` in result) throw new Error(result.retry)
    await sql.begin(async (tx) => {
      await boundSave(tx)
      const rows = postVideoSendRows(tx)
      if (`url` in result) {
        await rows.settle(claimed.id, PostVideoSendStatus.SENT, {
          url: result.url,
          externalVideoId: result.externalVideoId,
        })
      } else {
        await rows.settle(claimed.id, PostVideoSendStatus.FAILED, { error: result.problem })
      }
    })
  }
}
