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
 * Each sender must be idempotent: a run that dies after the channel took the video but before
 * the send row was written is retried, and the retry calls the sender again with the same send.
 * A sender asks its channel first, or passes `input.video.id` and the cut as an idempotency key.
 */
export type VideoSender = (input: VideoSendInput) => Promise<VideoSendResult>

/** What the job needs. */
export interface BlogVideoSendJobDeps {
  sql: postgres.Sql
  /** The sender of each channel kind; a kind without one fails its sends. */
  senders: Partial<Record<BlogChannelKind, VideoSender>>
}

/**
 * The job, about one `post_video_sends` row. It locks the row for the whole send, so a withdraw
 * waits for a send in flight, and sends only a queued row whose video is still approved at the
 * same cut on a channel that is not archived; any other queued row is marked withdrawn. A sender
 * that throws fails the run, and the job system tries again later (docs/jobs.md).
 */
export function blogVideoSendJob({ sql, senders }: BlogVideoSendJobDeps): JobHandler {
  return async (event) => {
    await sql.begin(async (tx) => {
      const rows = postVideoSendRows(tx)
      const send = await rows.lockSend(event.aggregateId)
      if (!send || send.status !== PostVideoSendStatus.QUEUED) return
      const { channel, post, video } = send
      if (
        video.status === PostVideoStatus.DRAFT || video.cutVersion !== send.cutVersion ||
        channel.archived
      ) {
        await rows.settle(send.id, PostVideoSendStatus.WITHDRAWN)
        return
      }
      const sender = senders[channel.kind]
      if (!sender) {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, {
          error: `No sender for ${channel.kind} channels`,
        })
        return
      }
      const result = await sender({ channel, post, video })
      if (`url` in result) {
        await rows.settle(send.id, PostVideoSendStatus.SENT, { url: result.url })
      } else {
        await rows.settle(send.id, PostVideoSendStatus.FAILED, { error: result.problem })
      }
    })
  }
}
