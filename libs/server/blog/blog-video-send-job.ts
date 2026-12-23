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

const CUT_OFF = `An earlier run stopped before the channel answered and may have sent the video. ` +
  `Check the channel before sending it again.`

const POST_NOT_LIVE = `The post is not published, so its text and link are not public yet. ` +
  `Publish it, then withdraw the video's approval and approve it again.`

/**
 * The job, about one `post_video_sends` row, in two short transactions around the call, so no row
 * lock is held while a large file uploads. The first fails a queued row an earlier run already
 * marked attempted, before any other check. It marks withdrawn a queued row whose video is no
 * longer approved at the same cut, or whose channel is archived, fails one whose post is a
 * draft or scheduled for later, and marks any other row attempted before the call. The second
 * settles the row as sent or failed. A sender that throws fails the run, and the retry fails the
 * send (docs/jobs.md).
 */
export function blogVideoSendJob({ sql, senders }: BlogVideoSendJobDeps): JobHandler {
  return async (event) => {
    const claimed = await sql.begin(async (tx) => {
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
      if (!send.postLive) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, { error: POST_NOT_LIVE })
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
      const rows = postVideoSendRows(tx)
      if (`url` in result) {
        await rows.settle(claimed.id, PostVideoSendStatus.SENT, { url: result.url })
      } else {
        await rows.settle(claimed.id, PostVideoSendStatus.FAILED, { error: result.problem })
      }
    })
  }
}
