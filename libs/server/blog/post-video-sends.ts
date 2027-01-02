/**
 * The SQL of a video's approval and its sends (docs/blog.md, "Approval"): the operator's draft
 * edit, requested change, approve and withdraw on `post_videos`, and the `post_video_sends` rows
 * the `blog.video-send` job reads. Every write locks the video row first and its send rows second, and a send the job
 * marked attempted counts as sent, so a withdraw never races a send in flight.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BLOG_POST_ENTITY,
  BLOG_VIDEO_AUDIT_KINDS,
  BLOG_VIDEO_SEND_JOB,
  type BlogChannelKind,
  type BlogVideoErrorCode,
  buildPostVideoEditList,
  channelListsPost,
  POST_VIDEO_THUMBNAIL_CANDIDATES,
  type PostVideoApproval,
  type PostVideoAsset,
  type PostVideoChanges,
  type PostVideoChapter,
  type PostVideoDetail,
  type PostVideoDraftEdit,
  PostVideoKind,
  type PostVideoSend,
  PostVideoSendStatus,
  PostVideoStatus,
  type PostVideoThumbnailCandidate,
  type PostVideoType,
} from "@domain/blog"
import type { Language } from "@domain/identity"
import { enqueueJob } from "../jobs/jobs.ts"
import type { BlogActor } from "./postgres-blog-repository.ts"

/** Why a write changed nothing; the service turns it into its error. */
export type VideoRefusal = Extract<
  BlogVideoErrorCode,
  | `VIDEO_NOT_FOUND`
  | `VIDEO_NOT_DRAFT`
  | `VIDEO_CUT_CHANGED`
  | `VIDEO_CHANGES_REQUESTED`
  | `VIDEO_NOT_APPROVED`
  | `VIDEO_ALREADY_SENT`
>

/** A write that changed nothing, and why. */
export type Refused = { refused: VideoRefusal }

/** One send as the job reads it at send time, with its channel, video and post. */
export interface VideoSendRow {
  id: string
  status: PostVideoSendStatus
  cutVersion: number
  channel: {
    id: string
    name: string
    kind: BlogChannelKind
    address: string
    utmSource: string
    addUtm: boolean
    archived: boolean
  }
  video: {
    id: string
    kind: PostVideoKind
    status: PostVideoStatus
    cutVersion: number
    fileKey: string
    contentType: PostVideoType
    size: number
    title: string | null
    description: string | null
    chapters: PostVideoChapter[]
    captionsKey: string | null
    thumbnailKey: string | null
    publishAt: Date | null
  }
  post: {
    id: string
    slug: string
    language: Language
    title: string
    description: string
    intro: string | null
    tldr: string[]
    topic: string | null
  }
  /** When a run marked the send before calling the channel; `null` while none has. */
  attemptedAt: Date | null
  /** Secret resumable upload session URL while in flight; cleared once settled. */
  uploadUrl: string | null
  /** External channel video id once uploaded (such as YouTube's video id). */
  externalVideoId: string | null
  captionsSent: boolean
  thumbnailSent: boolean
  /** The newest sent long video URL on the same channel, when this send is a Short. */
  longVideoUrl: string | null
}

/** The approval and send operations, bound to one transaction. */
export interface PostVideoSendRows {
  /** The post's cuts with their text and every send, the video before the Short. */
  list(postId: string): Promise<PostVideoDetail[]>
  /**
   * Writes the draft's text, and its publish time unless `edit.publishAt` is left out. Refuses
   * `VIDEO_NOT_FOUND`, or `VIDEO_NOT_DRAFT` for an approved or published cut.
   */
  editDraft(
    postId: string,
    kind: PostVideoKind,
    edit: PostVideoDraftEdit,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Approves the draft at `approval.cutVersion`, sets its publish time, and queues one send and
   * its job, at that time, for each channel of `kinds` that lists the post. Refuses
   * `VIDEO_NOT_FOUND`, `VIDEO_NOT_DRAFT`, `VIDEO_CUT_CHANGED`, or `VIDEO_CHANGES_REQUESTED` while
   * the post's long video holds a request, whichever the kind: both files are rendered from one
   * edit list. A refusal changes nothing.
   */
  approve(
    postId: string,
    kind: PostVideoKind,
    approval: PostVideoApproval,
    kinds: ReadonlySet<BlogChannelKind>,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Keeps the edit list `changes` asks for on the draft, in place of an earlier one. Refuses
   * `VIDEO_NOT_FOUND`, `VIDEO_NOT_DRAFT` or `VIDEO_CUT_CHANGED`, and throws what
   * `buildPostVideoEditList` throws: `VIDEO_NO_REVIEW`, always so for a Short, or
   * `INVALID_REQUEST`.
   */
  requestChanges(
    postId: string,
    kind: PostVideoKind,
    changes: PostVideoChanges,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Drops the requested change, so the post's cuts can be approved again. Refuses
   * `VIDEO_NOT_FOUND`; with nothing requested it writes nothing and answers the cut.
   */
  cancelChanges(
    postId: string,
    kind: PostVideoKind,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Makes an approved cut a draft again and marks its queued sends withdrawn; the publish time
   * stays. Refuses `VIDEO_NOT_FOUND`, `VIDEO_NOT_APPROVED` for a draft, or `VIDEO_ALREADY_SENT`
   * when a channel sent the cut, and then changes nothing.
   */
  withdraw(
    postId: string,
    kind: PostVideoKind,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Points the cut's captions or thumbnail at `key`; the table's trigger queues the old object for
   * deletion. An approved cut no channel sent yet becomes a draft again and its queued sends are
   * withdrawn, since the operator approved other files. Refuses `VIDEO_NOT_FOUND`, or
   * `VIDEO_ALREADY_SENT` for a published cut or one a channel sent, and then changes nothing.
   */
  replaceAsset(
    postId: string,
    kind: PostVideoKind,
    asset: PostVideoAsset,
    key: string,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused>
  /**
   * Points the thumbnail at the object of candidate `name`, unless it already is that one. An
   * approved cut becomes a draft again, as in {@link replaceAsset}. `stored` says whether the
   * store still has the object. Answers `null` when the cut has no such candidate or the store
   * lost it; refuses `VIDEO_NOT_FOUND`, `VIDEO_CUT_CHANGED`, or `VIDEO_ALREADY_SENT`.
   */
  chooseThumbnail(
    postId: string,
    kind: PostVideoKind,
    name: PostVideoThumbnailCandidate,
    cutVersion: number,
    stored: (key: string) => Promise<boolean>,
    actor: BlogActor,
  ): Promise<PostVideoDetail | Refused | null>
  /**
   * Marks every queued send of video `videoId` withdrawn: a new cut needs a new approval. A send
   * a run marked as attempted stays: the channel may have it already.
   */
  withdrawQueued(videoId: string): Promise<void>
  /** Send `sendId` with what it sends, locked until the transaction ends; `null` when gone. */
  lockSend(sendId: string): Promise<VideoSendRow | null>
  /** Marks send `sendId` as about to call its channel (`attempted_at`). */
  markAttempted(sendId: string): Promise<void>
  /** Saves a queued send's resumable upload session URL before sending bytes. */
  saveUploadUrl(sendId: string, uploadUrl: string): Promise<void>
  /** Saves a queued send's external video id once the upload completes. */
  saveExternalVideoId(sendId: string, externalVideoId: string): Promise<void>
  markCaptionsSent(sendId: string): Promise<void>
  markThumbnailSent(sendId: string): Promise<void>
  /** Settles queued send `sendId`: sent at `url`, or withdrawn or failed with `error`. */
  settle(
    sendId: string,
    status: PostVideoSendStatus,
    outcome?: { url: string; externalVideoId?: string } | { error: string },
  ): Promise<void>
}

interface LockedVideo {
  id: string
  status: PostVideoStatus
  cutVersion: number
  publishAt: Date | null
  /** Whether it holds a requested change; never on a Short. */
  changesRequested: boolean
  slug: string
  postPublishAt: Date | null
  postPublishedAt: Date | null
  language: Language
  translationOf: string | null
}

/** Binds the operations to `sql`, which must be a transaction for the writes and `lockSend`. */
export function postVideoSendRows(
  sql: postgres.Sql | postgres.TransactionSql,
): PostVideoSendRows {
  /** The post's cut of `kind` and the post's times, locked; `null` when there is none. */
  async function lockVideo(postId: string, kind: PostVideoKind): Promise<LockedVideo | null> {
    const [row] = await sql<LockedVideo[]>`
      SELECT v.id, v.status, v.cut_version, v.publish_at,
        v.changes_requested IS NOT NULL AS changes_requested, p.slug,
        p.publish_at AS post_publish_at, p.published_at AS post_published_at, p.language,
        p.translation_of
      FROM post_videos v JOIN blog_posts p ON p.id = v.post_id
      WHERE v.post_id = ${postId} AND v.kind = ${kind}
      FOR UPDATE OF v
    `
    return row ?? null
  }

  async function audit(
    kind: string,
    actor: BlogActor,
    postId: string,
    details: Record<string, string | number | null>,
  ): Promise<void> {
    await sql`
      INSERT INTO audit_events
        (event_kind, actor_user_id, request_id, entity_type, entity_id, details)
      VALUES (${kind}, ${actor.userId}, ${actor.requestId}, ${BLOG_POST_ENTITY}, ${postId},
        ${sql.json(details)})
    `
  }

  /**
   * Whether a channel already has the locked cut, or a run is sending it (a queued send marked
   * attempted); locks the cut's sends.
   */
  async function sentThisCut(video: LockedVideo): Promise<boolean> {
    const sends = await sql<{ status: PostVideoSendStatus; attemptedAt: Date | null }[]>`
      SELECT status, attempted_at FROM post_video_sends
      WHERE video_id = ${video.id} AND cut_version = ${video.cutVersion}
      FOR UPDATE
    `
    return sends.some((s) =>
      s.status === PostVideoSendStatus.SENT ||
      (s.status === PostVideoSendStatus.QUEUED && s.attemptedAt !== null)
    )
  }

  /** Makes the locked cut a draft again and withdraws its queued sends. */
  async function unapprove(video: LockedVideo): Promise<void> {
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL,
        approved_by_id = NULL, approved_by_name = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = ${video.id}
    `
    await rows.withdrawQueued(video.id)
  }

  async function detail(postId: string, kind: PostVideoKind): Promise<PostVideoDetail> {
    const [video] = (await rows.list(postId)).filter((v) => v.kind === kind)
    return video
  }

  async function updateQueued(id: string, patch: Record<string, string | postgres.Fragment>) {
    await sql`UPDATE post_video_sends SET ${
      sql(patch)
    }, updated_at = CURRENT_TIMESTAMP WHERE id = ${id} AND status = ${PostVideoSendStatus.QUEUED}`
  }

  const rows: PostVideoSendRows = {
    async list(postId) {
      const videos = await sql<VideoDetailRow[]>`
        SELECT id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at, title, description, chapters, review,
          changes_requested, publish_at, captions_key IS NOT NULL AS captions,
          thumbnail_key, thumbnail_candidates
        FROM post_videos WHERE post_id = ${postId} ORDER BY kind
      `
      const sends = await sql<SendRow[]>`
        SELECT s.id, s.video_id, s.channel_id, c.name AS channel_name, c.kind AS channel_kind,
          s.cut_version, s.status, s.url, s.error, s.updated_at
        FROM post_video_sends s
        JOIN post_videos v ON v.id = s.video_id
        JOIN blog_channels c ON c.id = s.channel_id
        WHERE v.post_id = ${postId}
        ORDER BY s.cut_version DESC, s.id DESC
      `
      return videos.map((v) => toDetail(v, sends.filter((s) => s.videoId === v.id)))
    },

    async editDraft(postId, kind, edit, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.status !== PostVideoStatus.DRAFT) return { refused: `VIDEO_NOT_DRAFT` }
      await sql`
        UPDATE post_videos SET title = ${edit.title}, description = ${edit.description},
          chapters = ${sql.json(edit.chapters as postgres.JSONValue)},
          publish_at = ${edit.publishAt === undefined ? video.publishAt : edit.publishAt},
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${video.id}
      `
      await audit(BLOG_VIDEO_AUDIT_KINDS.draftEdited, actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
      })
      return await detail(postId, kind)
    },

    async approve(postId, kind, approval, kinds, actor) {
      // The long video first, also for a Short: every transaction that takes both locks them so.
      const long = await lockVideo(postId, PostVideoKind.VIDEO)
      const video = kind === PostVideoKind.VIDEO ? long : await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.status !== PostVideoStatus.DRAFT) return { refused: `VIDEO_NOT_DRAFT` }
      if (video.cutVersion !== approval.cutVersion) return { refused: `VIDEO_CUT_CHANGED` }
      if (long?.changesRequested) return { refused: `VIDEO_CHANGES_REQUESTED` }
      const [{ publishAt }] = await sql<{ publishAt: Date }[]>`
        UPDATE post_videos SET status = ${PostVideoStatus.APPROVED},
          approved_at = CURRENT_TIMESTAMP, approved_by_id = ${actor.userId},
          approved_by_name = (
            SELECT NULLIF(btrim(concat_ws(' ', first_name, last_name)), '')
            FROM users WHERE id = ${actor.userId}
          ),
          publish_at = coalesce(${approval.publishAt}::timestamptz, ${video.publishAt}::timestamptz,
            ${video.postPublishAt}::timestamptz, ${video.postPublishedAt}::timestamptz,
            CURRENT_TIMESTAMP),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${video.id}
        RETURNING publish_at
      `
      const channels = await sql<ChannelRow[]>`
        SELECT id, kind, languages, starts_at, archived_at FROM blog_channels
        WHERE kind = ANY(${[...kinds]}) AND archived_at IS NULL ORDER BY id
      `
      // The post as it will be when the video goes out: a scheduled post is live by then.
      const live = {
        id: postId,
        language: video.language,
        translationOf: video.translationOf,
        status: `published` as const,
        publishedAt: (video.postPublishedAt ?? publishAt).toISOString(),
      }
      // A send of this cut withdrawn or failed before is replaced by a new row, so its old job,
      // still waiting or not, finds it gone and does nothing.
      await sql`
        DELETE FROM post_video_sends
        WHERE video_id = ${video.id} AND cut_version = ${video.cutVersion}
          AND status <> ${PostVideoSendStatus.SENT}
      `
      for (const channel of channels) {
        const listed = channelListsPost({
          id: channel.id,
          languages: channel.languages,
          startsAt: channel.startsAt?.toISOString() ?? null,
          archivedAt: null,
        }, live)
        if (!listed) continue
        const [send] = await sql<{ id: string }[]>`
          INSERT INTO post_video_sends (id, video_id, channel_id, cut_version)
          VALUES (${uuidV7()}, ${video.id}, ${channel.id}, ${video.cutVersion})
          ON CONFLICT (video_id, channel_id, cut_version) DO NOTHING
          RETURNING id
        `
        if (send) {
          const when = channel.kind === `youtube` ? { inMs: 0 } : { at: publishAt }
          await enqueueJob(sql, BLOG_VIDEO_SEND_JOB, send.id, when)
        }
      }
      await audit(BLOG_VIDEO_AUDIT_KINDS.approved, actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
        publishAt: publishAt.toISOString(),
      })
      return await detail(postId, kind)
    },

    async requestChanges(postId, kind, changes, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.status !== PostVideoStatus.DRAFT) return { refused: `VIDEO_NOT_DRAFT` }
      if (video.cutVersion !== changes.cutVersion) return { refused: `VIDEO_CUT_CHANGED` }
      const [{ review }] = await sql<{ review: PostVideoDetail[`review`] }[]>`
        SELECT review FROM post_videos WHERE id = ${video.id}
      `
      const list = buildPostVideoEditList(review, changes)
      await sql`
        UPDATE post_videos SET changes_requested = ${sql.json(list as postgres.JSONValue)},
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${video.id}
      `
      await audit(BLOG_VIDEO_AUDIT_KINDS.changesRequested, actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
      })
      return await detail(postId, kind)
    },

    async cancelChanges(postId, kind, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.changesRequested) {
        await sql`
          UPDATE post_videos SET changes_requested = NULL, updated_at = CURRENT_TIMESTAMP
          WHERE id = ${video.id}
        `
        await audit(BLOG_VIDEO_AUDIT_KINDS.changesCancelled, actor, postId, {
          slug: video.slug,
          kind,
          cutVersion: video.cutVersion,
        })
      }
      return await detail(postId, kind)
    },

    async withdraw(postId, kind, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.status === PostVideoStatus.DRAFT) return { refused: `VIDEO_NOT_APPROVED` }
      if (await sentThisCut(video)) return { refused: `VIDEO_ALREADY_SENT` }
      await unapprove(video)
      await audit(BLOG_VIDEO_AUDIT_KINDS.withdrawn, actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
      })
      return await detail(postId, kind)
    },

    async replaceAsset(postId, kind, asset, key, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.status === PostVideoStatus.PUBLISHED) return { refused: `VIDEO_ALREADY_SENT` }
      if (video.status === PostVideoStatus.APPROVED) {
        if (await sentThisCut(video)) return { refused: `VIDEO_ALREADY_SENT` }
        await unapprove(video)
      }
      await sql`
        UPDATE post_videos SET ${sql(ASSET_COLUMNS[asset])} = ${key},
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${video.id}
      `
      await audit(ASSET_AUDIT_KINDS[asset], actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
      })
      return await detail(postId, kind)
    },

    async chooseThumbnail(postId, kind, name, cutVersion, stored, actor) {
      const video = await lockVideo(postId, kind)
      if (!video) return { refused: `VIDEO_NOT_FOUND` }
      if (video.cutVersion !== cutVersion) return { refused: `VIDEO_CUT_CHANGED` }
      if (video.status === PostVideoStatus.PUBLISHED || await sentThisCut(video)) {
        return { refused: `VIDEO_ALREADY_SENT` }
      }
      const [{ key, chosen }] = await sql<{ key: string | null; chosen: string | null }[]>`
        SELECT thumbnail_candidates->>${name}::text AS key, thumbnail_key AS chosen
        FROM post_videos WHERE id = ${video.id}
      `
      if (key === null) return null
      if (key === chosen) return await detail(postId, kind)
      if (!await stored(key)) return null
      if (video.status === PostVideoStatus.APPROVED) await unapprove(video)
      await sql`
        UPDATE post_videos SET thumbnail_key = ${key}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${video.id}
      `
      await audit(BLOG_VIDEO_AUDIT_KINDS.thumbnailReplaced, actor, postId, {
        slug: video.slug,
        kind,
        cutVersion: video.cutVersion,
        name,
      })
      return await detail(postId, kind)
    },

    async withdrawQueued(videoId) {
      await sql`
        UPDATE post_video_sends SET status = ${PostVideoSendStatus.WITHDRAWN},
          upload_url = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE video_id = ${videoId} AND status = ${PostVideoSendStatus.QUEUED}
          AND attempted_at IS NULL
      `
    },

    async lockSend(sendId) {
      const [row] = await sql<LockedSendRow[]>`
        SELECT s.id, s.status, s.cut_version, s.attempted_at, s.upload_url, s.external_video_id,
          s.captions_sent_at IS NOT NULL AS captions_sent,
          s.thumbnail_sent_at IS NOT NULL AS thumbnail_sent,
          c.id AS channel_id, c.name AS channel_name, c.kind AS channel_kind,
          c.address AS channel_address, c.utm_source AS channel_utm_source,
          c.add_utm AS channel_add_utm, c.archived_at IS NOT NULL AS channel_archived,
          v.id AS video_id, v.kind AS video_kind, v.status AS video_status,
          v.cut_version AS video_cut_version, v.file_key, v.content_type, v.size, v.title,
          v.description, v.chapters, v.captions_key, v.thumbnail_key, v.publish_at,
          p.id AS post_id, p.slug, p.language, p.title AS post_title,
          p.description AS post_description, p.intro AS post_intro, p.tldr AS post_tldr,
          p.topic AS post_topic,
          CASE WHEN v.kind = ${PostVideoKind.SHORT} THEN (
            SELECT ls.url FROM post_video_sends ls
            JOIN post_videos lv ON lv.id = ls.video_id
            WHERE lv.post_id = v.post_id AND lv.kind = ${PostVideoKind.VIDEO}
              AND ls.channel_id = s.channel_id
              AND ls.status = ${PostVideoSendStatus.SENT} AND ls.url IS NOT NULL
            ORDER BY ls.cut_version DESC, ls.updated_at DESC
            LIMIT 1
          ) ELSE NULL END AS long_video_url
        FROM post_video_sends s
        JOIN blog_channels c ON c.id = s.channel_id
        JOIN post_videos v ON v.id = s.video_id
        JOIN blog_posts p ON p.id = v.post_id
        WHERE s.id = ${sendId}
        FOR UPDATE OF s
      `
      if (!row) return null
      return {
        id: row.id,
        status: row.status,
        cutVersion: row.cutVersion,
        channel: {
          id: row.channelId,
          name: row.channelName,
          kind: row.channelKind,
          address: row.channelAddress,
          utmSource: row.channelUtmSource,
          addUtm: row.channelAddUtm,
          archived: row.channelArchived,
        },
        video: {
          id: row.videoId,
          kind: row.videoKind,
          status: row.videoStatus,
          cutVersion: row.videoCutVersion,
          fileKey: row.fileKey,
          contentType: row.contentType,
          size: Number(row.size),
          title: row.title,
          description: row.description,
          chapters: row.chapters ?? [],
          captionsKey: row.captionsKey,
          thumbnailKey: row.thumbnailKey,
          publishAt: row.publishAt,
        },
        post: {
          id: row.postId,
          slug: row.slug,
          language: row.language,
          title: row.postTitle,
          description: row.postDescription,
          intro: row.postIntro,
          tldr: row.postTldr,
          topic: row.postTopic,
        },
        attemptedAt: row.attemptedAt,
        uploadUrl: row.uploadUrl,
        externalVideoId: row.externalVideoId,
        captionsSent: row.captionsSent,
        thumbnailSent: row.thumbnailSent,
        longVideoUrl: row.longVideoUrl,
      }
    },

    async markAttempted(sendId) {
      await sql`
        UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${sendId}
      `
    },

    saveUploadUrl: (id, url) => updateQueued(id, { upload_url: url }),
    saveExternalVideoId: (id, extId) =>
      updateQueued(id, { external_video_id: extId.slice(0, 100) }),
    markCaptionsSent: (id) => updateQueued(id, { captions_sent_at: sql`CURRENT_TIMESTAMP` }),
    markThumbnailSent: (id) => updateQueued(id, { thumbnail_sent_at: sql`CURRENT_TIMESTAMP` }),

    async settle(sendId, status, outcome) {
      const url = outcome && `url` in outcome ? outcome.url.slice(0, 2000) : null
      const externalVideoId = outcome && `url` in outcome && outcome.externalVideoId
        ? outcome.externalVideoId.slice(0, 100)
        : null
      const error = outcome && `error` in outcome ? outcome.error.slice(0, 500) : null
      const updated = await sql<{ id: string }[]>`
        UPDATE post_video_sends SET status = ${status}, url = ${url}, error = ${error},
          upload_url = NULL,
          external_video_id = COALESCE(${externalVideoId}, external_video_id),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${sendId} AND status = ${PostVideoSendStatus.QUEUED}
        RETURNING id
      `
      if (updated.length > 0 && status === PostVideoSendStatus.SENT && url !== null) {
        const [meta] = await sql<{
          postId: string
          channelId: string
          videoKind: PostVideoKind
          channelKind: BlogChannelKind
        }[]>`
          SELECT v.post_id, s.channel_id, v.kind AS video_kind, c.kind AS channel_kind
          FROM post_video_sends s
          JOIN post_videos v ON v.id = s.video_id
          JOIN blog_channels c ON c.id = s.channel_id
          WHERE s.id = ${sendId}
        `
        if (meta && meta.channelKind === `youtube`) {
          const isLong = meta.videoKind === PostVideoKind.VIDEO
          await sql`
            INSERT INTO blog_post_shares
              (id, post_id, channel_id, status, url, shared_at, automatic)
            VALUES (${uuidV7()}, ${meta.postId}, ${meta.channelId}, 'posted', ${url},
              CURRENT_TIMESTAMP, true)
            ON CONFLICT (post_id, channel_id) DO UPDATE SET
              status = 'posted', url = EXCLUDED.url, shared_at = CURRENT_TIMESTAMP,
              skip_reason = NULL, automatic = true, error = NULL, post_attempted_at = NULL,
              read_error = NULL, read_failed_at = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE blog_post_shares.status <> 'posted'
              OR (${isLong} AND blog_post_shares.automatic = true AND EXISTS (
                SELECT 1 FROM post_video_sends ss
                JOIN post_videos sv ON sv.id = ss.video_id
                WHERE sv.post_id = blog_post_shares.post_id
                  AND sv.kind = ${PostVideoKind.SHORT}
                  AND ss.channel_id = blog_post_shares.channel_id
                  AND ss.status = ${PostVideoSendStatus.SENT}
                  AND ss.url = blog_post_shares.url
              ))
          `
        }
      }
    },
  }
  return rows
}

/** The `post_videos` column of each asset; never built from input. */
const ASSET_COLUMNS: Readonly<Record<PostVideoAsset, string>> = {
  captions: `captions_key`,
  thumbnail: `thumbnail_key`,
}

const ASSET_AUDIT_KINDS: Readonly<Record<PostVideoAsset, string>> = {
  captions: BLOG_VIDEO_AUDIT_KINDS.captionsReplaced,
  thumbnail: BLOG_VIDEO_AUDIT_KINDS.thumbnailReplaced,
}

interface ChannelRow {
  id: string
  kind: BlogChannelKind
  languages: Language[]
  startsAt: Date | null
  archivedAt: Date | null
}

interface VideoDetailRow {
  id: string
  postId: string
  kind: PostVideoKind
  contentType: PostVideoType
  size: string | number | bigint
  status: PostVideoStatus
  cutVersion: number
  approvedAt: Date | null
  approvedByName: string | null
  createdAt: Date
  updatedAt: Date
  title: string | null
  description: string | null
  chapters: PostVideoChapter[] | null
  review: PostVideoDetail[`review`]
  changesRequested: PostVideoDetail[`changesRequested`]
  publishAt: Date | null
  captions: boolean
  thumbnailKey: string | null
  thumbnailCandidates: Record<string, string> | null
}

interface SendRow {
  id: string
  videoId: string
  channelId: string
  channelName: string
  channelKind: BlogChannelKind
  cutVersion: number
  status: PostVideoSendStatus
  url: string | null
  error: string | null
  updatedAt: Date
}

interface LockedSendRow {
  id: string
  status: PostVideoSendStatus
  cutVersion: number
  attemptedAt: Date | null
  uploadUrl: string | null
  externalVideoId: string | null
  captionsSent: boolean
  thumbnailSent: boolean
  channelId: string
  channelName: string
  channelKind: BlogChannelKind
  channelAddress: string
  channelUtmSource: string
  channelAddUtm: boolean
  channelArchived: boolean
  videoId: string
  videoKind: PostVideoKind
  videoStatus: PostVideoStatus
  videoCutVersion: number
  fileKey: string
  contentType: PostVideoType
  size: string | number | bigint
  title: string | null
  description: string | null
  chapters: PostVideoChapter[] | null
  captionsKey: string | null
  thumbnailKey: string | null
  publishAt: Date | null
  postId: string
  slug: string
  language: Language
  postTitle: string
  postDescription: string
  postIntro: string | null
  postTldr: string[]
  postTopic: string | null
  longVideoUrl: string | null
}

function toDetail(row: VideoDetailRow, sends: SendRow[]): PostVideoDetail {
  return {
    id: row.id,
    postId: row.postId,
    kind: row.kind,
    contentType: row.contentType,
    size: Number(row.size),
    status: row.status,
    cutVersion: row.cutVersion,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    approvedByName: row.approvedByName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    title: row.title,
    description: row.description,
    chapters: row.chapters ?? [],
    review: row.review,
    changesRequested: row.changesRequested,
    publishAt: row.publishAt?.toISOString() ?? null,
    captions: row.captions,
    thumbnail: row.thumbnailKey !== null,
    thumbnailCandidates: POST_VIDEO_THUMBNAIL_CANDIDATES.flatMap((name) => {
      const key = row.thumbnailCandidates?.[name]
      return key ? [{ name, chosen: key === row.thumbnailKey }] : []
    }),
    sends: sends.map((s): PostVideoSend => ({
      id: s.id,
      channelId: s.channelId,
      channelName: s.channelName,
      channelKind: s.channelKind,
      cutVersion: s.cutVersion,
      status: s.status,
      url: s.url,
      error: s.error,
      updatedAt: s.updatedAt.toISOString(),
    })),
  }
}
