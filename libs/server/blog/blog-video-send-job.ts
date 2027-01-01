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

/** Where the channel shows the video, or why it did not take it. A problem holds no secret. */
export type VideoSendResult = { url: string } | { problem: string }

/**
 * Sends one video to one channel of its kind.
 *
 * The job marks the send before it calls the sender, and fails a marked send instead of calling
 * again, so a sender is called at most once per send and need not be idempotent. A sender that
 * throws leaves the send marked: the retry fails it for the operator to check the channel.
 */
export type VideoSender = (input: VideoSendInput) => Promise<VideoSendResult>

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
 * lock is held while a large file uploads. The first fails a queued row an earlier run already
 * marked attempted, before any other check. It marks withdrawn a queued row whose video is no
 * longer approved at the same cut, or whose channel is archived, and marks any other row attempted
 * before the call. The second settles the row as sent or failed. A sender that throws fails the
 * run, and the retry fails the send (docs/jobs.md).
 */
export function blogVideoSendJob({ sql, senders }: BlogVideoSendJobDeps): JobHandler {
  return async (event) => {
    const claimed = await sql.begin(async (tx) => {
      await boundSave(tx)
      const rows = postVideoSendRows(tx)
      const send = await rows.lockSend(event.aggregateId)
      if (!send || send.status !== PostVideoSendStatus.QUEUED) return null
      // Checked first: a send that may be on the channel is never quietly withdrawn.
      if (send.attemptedAt) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, { error: CUT_OFF })
        return null
      }
      const { channel, post, video } = send
      if (
        video.status === PostVideoStatus.DRAFT || video.cutVersion !== send.cutVersion ||
        channel.archived
      ) {
        await rows.settle(send.id, PostVideoSendStatus.WITHDRAWN)
        return null
      }
      const sender = senders[channel.kind]
      if (!sender) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, {
          error: `No sender for ${channel.kind} channels`,
        })
        return null
      }
      await rows.markAttempted(send.id)
      return { id: send.id, sender, input: { channel, post, video } }
    })
    if (!claimed) return
    const result = await claimed.sender(claimed.input)
    await sql.begin(async (tx) => {
      await boundSave(tx)
      const rows = postVideoSendRows(tx)
      if (`url` in result) {
        await rows.settle(claimed.id, PostVideoSendStatus.SENT, { url: result.url })
      } else {
        await rows.settle(claimed.id, PostVideoSendStatus.FAILED, { error: result.problem })
      }
    })
  }
}
