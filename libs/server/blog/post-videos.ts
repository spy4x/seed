/**
 * The SQL of a blog post's video and Short (docs/blog.md, "Videos"): the finished cuts
 * (`post_videos`) and the multipart upload in progress for each (`post_video_uploads`). An object a
 * new cut replaces, and a deleted row's objects, are queued in `file_deletions` by the table's
 * trigger, in the statement that replaces or deletes them.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type PostVideo,
  type PostVideoDraftText,
  PostVideoKind,
  type PostVideoRequestedEditList,
  type PostVideoReviewRequest,
  PostVideoStatus,
  type PostVideoType,
} from "@domain/blog"
import { postVideoSendRows } from "./post-video-sends.ts"

/** The multipart upload in progress for one post and kind. */
export interface PostVideoUpload {
  postId: string
  kind: PostVideoKind
  /** The store's id of the multipart upload. */
  uploadId: string
  /** The key the server made: `blog/videos/<post id>/<uuid>.<mp4|webm>`. */
  objectKey: string
  contentType: PostVideoType
  /** The size the start declared, in bytes. */
  size: number
  partSize: number
  /** The upload token that started it. */
  tokenId: string
  startedAt: Date
}

/** A finished upload, as {@link PostVideoRows.upsertCompleted} writes it. */
export interface PostVideoCompleted {
  postId: string
  kind: PostVideoKind
  fileKey: string
  contentType: PostVideoType
  size: number
}

/**
 * Whether `post_video_uploads` holds an open multipart upload matching `objectKey` and
 * `uploadId`, checked by Traefik forwardAuth before letting a part `PUT` reach the store.
 */
export async function hasActiveVideoUpload(
  sql: postgres.Sql | postgres.TransactionSql,
  objectKey: string,
  uploadId: string,
): Promise<boolean> {
  const [row] = await sql`
    SELECT 1 FROM post_video_uploads
    WHERE object_key = ${objectKey} AND upload_id = ${uploadId}
    LIMIT 1
  `
  return row !== undefined
}

/** The operations on `post_videos` and `post_video_uploads`, bound to one client or transaction. */
export interface PostVideoRows {
  /** Whether blog post `postId` exists. */
  postExists(postId: string): Promise<boolean>
  /** The upload in progress for the post and kind, or `null`. */
  findUpload(postId: string, kind: PostVideoKind): Promise<PostVideoUpload | null>
  /**
   * Writes `upload` as the one in progress for its post and kind and answers the one it replaced,
   * whose store upload the caller aborts, or `null`. Throws a foreign key violation for a post
   * that is gone.
   */
  replaceUpload(upload: Omit<PostVideoUpload, `startedAt`>): Promise<PostVideoUpload | null>
  /**
   * Removes the upload `uploadId` of the post and kind and answers it, when token `tokenId`
   * started it; `null` otherwise. Of two calls at once, one gets the row.
   */
  takeUpload(
    postId: string,
    kind: PostVideoKind,
    uploadId: string,
    tokenId: string,
  ): Promise<PostVideoUpload | null>
  /**
   * Writes a finished upload as the post's draft cut of its kind: a new row at cut 1, or the old
   * row with the new file, its cut number one higher, its approval, review and thumbnail candidates cleared.
   * A cut of either kind answers the change requested to the post's video, so it clears that too: a
   * change to the Short's passage alone may bring only a new Short. Must run in a transaction.
   * The trigger queues the replaced file and the candidates' files for deletion.
   */
  upsertCompleted(video: PostVideoCompleted): Promise<PostVideo>
  /** The id of the post at `slug`, or `null`. */
  findPostIdBySlug(slug: string): Promise<string | null>
  /** Where the store keeps the post's cut of `kind`, and its type, or `null`: never sent to a browser. */
  findFile(
    postId: string,
    kind: PostVideoKind,
  ): Promise<{ fileKey: string; contentType: string } | null>
  /** The post's current cuts, the video before the Short. */
  listVideos(postId: string): Promise<PostVideo[]>
  /** The post's uploads in progress that token `tokenId` started. */
  listUploads(postId: string, tokenId: string): Promise<PostVideoUpload[]>
  /**
   * Writes the title, description and chapters of the post's cut of `kind` while it is a draft,
   * and answers it; `null` when there is no cut, or `{ notDraft: true }` when it is approved or
   * published.
   */
  writeDraftText(
    postId: string,
    kind: PostVideoKind,
    text: PostVideoDraftText,
  ): Promise<PostVideo | { notDraft: true } | null>
  /**
   * Writes `review` as what is known about the post's cut of `kind` (only the video has one; the
   * table refuses another kind) in any status, when the cut is number `cutVersion`, and answers
   * it; `null` when there is no cut, or `{ cutChanged: true }` when another cut is current.
   */
  writeReview(
    postId: string,
    kind: PostVideoKind,
    cutVersion: number,
    review: PostVideoReviewRequest[`review`],
  ): Promise<PostVideo | { cutChanged: true } | null>
  /**
   * Points the post's cut of `kind` at the captions stored at `key` while it is a draft of number
   * `cutVersion`, and answers it; `null` when there is no cut, `{ cutChanged: true }` when another
   * cut is current, or `{ notDraft: true }` when it is approved or published. The trigger queues
   * the replaced captions.
   */
  writeCaptions(
    postId: string,
    kind: PostVideoKind,
    cutVersion: number,
    key: string,
  ): Promise<PostVideo | { cutChanged: true } | { notDraft: true } | null>
  /**
   * Sets the thumbnail candidate `name` of the post's cut of `kind` (the video) to the object at
   * `key`, in any status, when the cut is number `cutVersion`, and leaves its other candidates
   * alone. Answers the cut; `null` when there is no cut, or `{ cutChanged: true }` when another
   * cut is current. The trigger queues the replaced object.
   */
  writeThumbnailCandidate(
    postId: string,
    kind: PostVideoKind,
    cutVersion: number,
    name: string,
    key: string,
  ): Promise<PostVideo | { cutChanged: true } | null>
  /** The object key of candidate `name` of the post's cut of `kind`, or `null`. */
  findThumbnailCandidate(
    postId: string,
    kind: PostVideoKind,
    name: string,
  ): Promise<string | null>
  /** The change requested to the post's cut of `kind` (only the video takes one), or `null`. */
  findRequestedEditList(
    postId: string,
    kind: PostVideoKind,
  ): Promise<PostVideoRequestedEditList | null>
}

interface PostVideoRow {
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
}

/** Binds the video operations to `sql`, a client or a transaction. */
export function postVideoRows(sql: postgres.Sql | postgres.TransactionSql): PostVideoRows {
  return {
    async postExists(postId) {
      const [row] = await sql`SELECT 1 FROM blog_posts WHERE id = ${postId}`
      return row !== undefined
    },

    async findUpload(postId, kind) {
      const [row] = await sql<PostVideoUpload[]>`
        SELECT * FROM post_video_uploads WHERE post_id = ${postId} AND kind = ${kind}
      `
      return row ? toUpload(row) : null
    },

    async replaceUpload(upload) {
      // The CTE reads the row as it was before this statement, so it answers the replaced upload.
      const [row] = await sql<PostVideoUpload[]>`
        WITH previous AS (
          SELECT * FROM post_video_uploads
          WHERE post_id = ${upload.postId} AND kind = ${upload.kind}
          FOR UPDATE
        ),
        written AS (
          INSERT INTO post_video_uploads
            (post_id, kind, upload_id, object_key, content_type, size, part_size, token_id)
          VALUES (${upload.postId}, ${upload.kind}, ${upload.uploadId}, ${upload.objectKey},
            ${upload.contentType}, ${upload.size}, ${upload.partSize}, ${upload.tokenId})
          ON CONFLICT (post_id, kind) DO UPDATE SET
            upload_id = EXCLUDED.upload_id, object_key = EXCLUDED.object_key,
            content_type = EXCLUDED.content_type, size = EXCLUDED.size,
            part_size = EXCLUDED.part_size, token_id = EXCLUDED.token_id,
            started_at = CURRENT_TIMESTAMP
        )
        SELECT * FROM previous
      `
      return row ? toUpload(row) : null
    },

    async takeUpload(postId, kind, uploadId, tokenId) {
      const [row] = await sql<PostVideoUpload[]>`
        DELETE FROM post_video_uploads
        WHERE post_id = ${postId} AND kind = ${kind} AND upload_id = ${uploadId}
          AND token_id = ${tokenId}
        RETURNING *
      `
      return row ? toUpload(row) : null
    },

    async upsertCompleted(video) {
      // Before the cut's own row, so the long video's row is always locked first.
      await sql`
        UPDATE post_videos SET changes_requested = NULL
        WHERE post_id = ${video.postId} AND kind = ${PostVideoKind.VIDEO}
      `
      const [row] = await sql<PostVideoRow[]>`
        INSERT INTO post_videos (id, post_id, kind, file_key, content_type, size)
        VALUES (${uuidV7()}, ${video.postId}, ${video.kind}, ${video.fileKey},
          ${video.contentType}, ${video.size})
        ON CONFLICT (post_id, kind) DO UPDATE SET
          file_key = EXCLUDED.file_key, content_type = EXCLUDED.content_type,
          size = EXCLUDED.size, status = ${PostVideoStatus.DRAFT},
          cut_version = post_videos.cut_version + 1,
          approved_at = NULL, approved_by_id = NULL, approved_by_name = NULL, review = NULL,
          thumbnail_candidates = NULL, updated_at = CURRENT_TIMESTAMP
        RETURNING id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
      `
      // A new cut needs a new approval: no send queued for an older cut goes out.
      await postVideoSendRows(sql).withdrawQueued(row.id)
      return toVideo(row)
    },

    async findPostIdBySlug(slug) {
      const [row] = await sql<{ id: string }[]>`SELECT id FROM blog_posts WHERE slug = ${slug}`
      return row?.id ?? null
    },

    async findFile(postId, kind) {
      const [row] = await sql<{ fileKey: string; contentType: string }[]>`
        SELECT file_key, content_type FROM post_videos WHERE post_id = ${postId} AND kind = ${kind}
      `
      return row ?? null
    },

    async findThumbnailCandidate(postId, kind, name) {
      const [row] = await sql<{ key: string | null }[]>`
        SELECT thumbnail_candidates->>${name}::text AS key FROM post_videos
        WHERE post_id = ${postId} AND kind = ${kind}
      `
      return row?.key ?? null
    },

    async findRequestedEditList(postId, kind) {
      // A requested change always has a review: a request is refused without one, and a new cut
      // clears both.
      const [row] = await sql<PostVideoRequestedEditList[]>`
        SELECT cut_version, (review->>'recordingSeconds')::float8 AS recording_seconds,
          changes_requested AS edit_list
        FROM post_videos
        WHERE post_id = ${postId} AND kind = ${kind} AND changes_requested IS NOT NULL
      `
      return row ?? null
    },

    async listVideos(postId) {
      const rows = await sql<PostVideoRow[]>`
        SELECT id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
        FROM post_videos WHERE post_id = ${postId} ORDER BY kind
      `
      return rows.map(toVideo)
    },

    async listUploads(postId, tokenId) {
      const rows = await sql<PostVideoUpload[]>`
        SELECT * FROM post_video_uploads
        WHERE post_id = ${postId} AND token_id = ${tokenId} ORDER BY kind
      `
      return rows.map(toUpload)
    },

    async writeDraftText(postId, kind, text) {
      const [row] = await sql<PostVideoRow[]>`
        UPDATE post_videos SET title = ${text.title}, description = ${text.description},
          chapters = ${
        sql.json(text.chapters as postgres.JSONValue)
      }, updated_at = CURRENT_TIMESTAMP
        WHERE post_id = ${postId} AND kind = ${kind} AND status = ${PostVideoStatus.DRAFT}
        RETURNING id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
      `
      if (row) return toVideo(row)
      const [exists] = await sql`
        SELECT 1 FROM post_videos WHERE post_id = ${postId} AND kind = ${kind}
      `
      return exists ? { notDraft: true } : null
    },

    async writeReview(postId, kind, cutVersion, review) {
      const [row] = await sql<PostVideoRow[]>`
        UPDATE post_videos SET review = ${sql.json(review as postgres.JSONValue)}
        WHERE post_id = ${postId} AND kind = ${kind} AND cut_version = ${cutVersion}
        RETURNING id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
      `
      if (row) return toVideo(row)
      const [exists] = await sql`
        SELECT 1 FROM post_videos WHERE post_id = ${postId} AND kind = ${kind}
      `
      return exists ? { cutChanged: true } : null
    },

    async writeCaptions(postId, kind, cutVersion, key) {
      const [row] = await sql<PostVideoRow[]>`
        UPDATE post_videos SET captions_key = ${key}, updated_at = CURRENT_TIMESTAMP
        WHERE post_id = ${postId} AND kind = ${kind} AND cut_version = ${cutVersion}
          AND status = ${PostVideoStatus.DRAFT}
        RETURNING id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
      `
      if (row) return toVideo(row)
      const [current] = await sql<{ cutVersion: number }[]>`
        SELECT cut_version FROM post_videos WHERE post_id = ${postId} AND kind = ${kind}
      `
      if (!current) return null
      return current.cutVersion === cutVersion ? { notDraft: true } : { cutChanged: true }
    },

    async writeThumbnailCandidate(postId, kind, cutVersion, name, key) {
      const [row] = await sql<PostVideoRow[]>`
        UPDATE post_videos SET thumbnail_candidates =
          COALESCE(thumbnail_candidates, '{}'::jsonb) || jsonb_build_object(${name}::text, ${key}::text)
        WHERE post_id = ${postId} AND kind = ${kind} AND cut_version = ${cutVersion}
        RETURNING id, post_id, kind, content_type, size, status, cut_version, approved_at,
          approved_by_name, created_at, updated_at
      `
      if (row) return toVideo(row)
      const [exists] = await sql`
        SELECT 1 FROM post_videos WHERE post_id = ${postId} AND kind = ${kind}
      `
      return exists ? { cutChanged: true } : null
    },
  }
}

function toVideo(row: PostVideoRow): PostVideo {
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
  }
}

/** `size` is an `INT8`, which the driver may read as a string. */
function toUpload(row: PostVideoUpload): PostVideoUpload {
  return { ...row, size: Number(row.size) }
}
