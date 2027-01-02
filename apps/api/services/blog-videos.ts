import {
  BlogVideoError,
  parsePostVideoDraftText,
  parsePostVideoReview,
  parsePostVideoUploadStart,
  POST_VIDEO_KIND_NAMES,
  POST_VIDEO_THUMBNAIL_CANDIDATES,
  type PostVideo,
  PostVideoKind,
  postVideoPartBytes,
  postVideoPartCount,
  postVideoPartSize,
  type PostVideoRequestedEditList,
  type PostVideoSendState,
  type PostVideoUploadParts,
  type PostVideoUploadStarted,
} from "@domain/blog"
import { AuthAuditEventType } from "@domain/identity"
import type { ApiTokenAuditRequest } from "@server/api-tokens/api-tokens.ts"
import type { PostVideoUpload } from "@server/blog/post-videos.ts"
import {
  deleteOrQueue,
  FILE_URL_SECONDS,
  FileRefusal,
  type FileStore,
  type ServerFiles,
  type StoredPart,
} from "@server/files/files.ts"
import { queueFileDeletion } from "@server/files/upload-ledger.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type postgres from "postgres"
import type { AppDbBase } from "@server/db/db-base.ts"
import type { PostVideoAssetFile } from "./blog-video-approval.ts"

/** Options for {@link createBlogVideos}. */
export interface BlogVideosOptions {
  db: Pick<AppDbBase, `postVideos` | `blogUploadTokens` | `begin`>
  files: FileStore
  /** Where a cut's captions and thumbnail candidates are stored. */
  assets: Pick<ServerFiles, `put` | `delete`>
  /** The raw client, for the deletion queue of an object no row kept (`file_deletions`). */
  sql: postgres.Sql
  /** Told when a clean-up that does not change the answer failed, such as aborting an old upload. */
  logError: (message: string, error: unknown) => void
}

/** Which upload a call names, and who calls. */
export interface BlogVideoTarget {
  postId: string
  kind: PostVideoKind
  /** The upload token the request presented. */
  tokenId: string
}

/**
 * The upload of a post's video or Short in parts (docs/blog.md, "Videos"). The server makes the
 * object key and picks the part size; the client sends each part straight to the store with a
 * signed URL. One upload per post and kind is open at a time, and only the token that started it
 * may see, finish or abort it.
 */
export interface BlogVideos {
  /**
   * Starts an upload of `body` (`{ contentType, size }`). A new start replaces the open upload of
   * the post and kind, whose parts are dropped. Throws `INVALID_REQUEST`, `FILE_TYPE`,
   * `FILE_TOO_LARGE` or `POST_NOT_FOUND`.
   */
  start(target: BlogVideoTarget, body: unknown): Promise<PostVideoUploadStarted>
  /**
   * The parts stored with their right size, and a signed `PUT` URL for every other part from 1 to
   * the part count: how a client resumes. Throws `UPLOAD_NOT_FOUND`.
   */
  parts(target: BlogVideoTarget, uploadId: string): Promise<PostVideoUploadParts>
  /**
   * Joins the parts, checks the object (size, type, first bytes) and writes it as the post's draft
   * cut, with the token's audit row. A part missing or of the wrong size throws `PARTS_MISSING`
   * and keeps the upload; an object that fails a check is deleted and throws `FILE_TOO_LARGE`,
   * `FILE_TYPE` or `FILE_CONTENT`.
   */
  complete(
    target: BlogVideoTarget,
    uploadId: string,
    request: ApiTokenAuditRequest,
  ): Promise<{ video: PostVideo }>
  /** Drops the upload and its parts. Throws `UPLOAD_NOT_FOUND`. */
  abort(target: BlogVideoTarget, uploadId: string): Promise<void>
  /**
   * What `video:send` needs to resume: the post at `slug`, its cuts, and the uploads in progress
   * token `tokenId` started (another token's stay hidden). Throws `POST_NOT_FOUND`.
   */
  sendState(slug: string, tokenId: string): Promise<PostVideoSendState>
  /**
   * The change requested to the target's cut, for `video:cut`. Throws `VIDEO_NOT_FOUND` when
   * there is none.
   */
  requestedEditList(target: BlogVideoTarget): Promise<PostVideoRequestedEditList>
  /**
   * Writes `body` (`{ title, description, chapters }`) to the target's cut while it is a draft.
   * Throws `INVALID_REQUEST`, `VIDEO_NOT_FOUND` or `VIDEO_NOT_DRAFT`.
   */
  writeDraftText(target: BlogVideoTarget, body: unknown): Promise<{ video: PostVideo }>
  /**
   * Writes `body` (`{ cutVersion, review }`) as what is known about the target's cut, in any
   * status: it describes the cut and changes nothing that goes out. Throws `INVALID_REQUEST` (a
   * wrong shape, or the Short, which has no review), `VIDEO_NOT_FOUND` or `VIDEO_CUT_CHANGED`
   * (the current cut is another one).
   */
  writeReview(target: BlogVideoTarget, body: unknown): Promise<{ video: PostVideo }>
  /**
   * Stores `file` (WebVTT the route checked) under a new key and points the target's cut at it
   * while it is a draft of number `cutVersion`. Throws `POST_NOT_FOUND` before storing anything,
   * `VIDEO_NOT_FOUND`, `VIDEO_CUT_CHANGED` or `VIDEO_NOT_DRAFT` after deleting the stored object,
   * or `FilesOffError`.
   */
  writeCaptions(
    target: BlogVideoTarget,
    cutVersion: number,
    file: PostVideoAssetFile,
  ): Promise<{ video: PostVideo }>
  /**
   * Stores `file` (an image the route checked) under a new key and sets the long video's thumbnail
   * candidate `name` to it, in any status, when the cut is number `cutVersion`. Throws
   * `INVALID_REQUEST` (a name that is none of `POST_VIDEO_THUMBNAIL_CANDIDATES`, or the Short)
   * and `POST_NOT_FOUND` before storing anything, `VIDEO_NOT_FOUND` or `VIDEO_CUT_CHANGED` after
   * deleting the stored object, or `FilesOffError`.
   */
  writeThumbnailCandidate(
    target: BlogVideoTarget,
    name: string,
    cutVersion: number,
    file: PostVideoAssetFile,
  ): Promise<{ video: PostVideo }>
}

const EXTENSIONS = { "video/mp4": `mp4`, "video/webm": `webm` } as const
const ASSET_EXTENSIONS: Readonly<Record<string, string>> = {
  "text/vtt": `vtt`,
  "image/jpeg": `jpg`,
  "image/png": `png`,
}

const REFUSALS: Record<FileRefusal, () => BlogVideoError> = {
  [FileRefusal.Size]: () =>
    new BlogVideoError(`FILE_TOO_LARGE`, `The stored file is not the size the upload declared`),
  [FileRefusal.Type]: () =>
    new BlogVideoError(`FILE_TYPE`, `The stored file is not the type the upload declared`),
  [FileRefusal.Missing]: () => uploadNotFound(),
  [FileRefusal.Content]: () =>
    new BlogVideoError(`FILE_CONTENT`, `The file is not the video its type says`),
}

/** Builds the video upload operations over `options.db` and `options.files`. */
export function createBlogVideos(
  { db, files, assets, sql, logError }: BlogVideosOptions,
): BlogVideos {
  /**
   * Stores `file` under a new key, runs `write` with it and keeps the object only when the answer
   * is a cut; a refusal, a `BlogVideoError` or a foreign-key violation deletes it (or queues it
   * when the store is down). Ambiguous database errors leave the object alone.
   */
  async function storeAsset<T extends object>(
    target: BlogVideoTarget,
    file: PostVideoAssetFile,
    write: (key: string) => Promise<T | null>,
  ): Promise<T | null> {
    if (!(await db.postVideos.postExists(target.postId))) throw postNotFound()
    const key = `blog/videos/${target.postId}/${uuidV7()}.${ASSET_EXTENSIONS[file.contentType]}`
    await assets.put(key, file.bytes)
    const forget = () =>
      deleteOrQueue(assets, key, (objectKey) => queueFileDeletion(sql, objectKey))
    let written: T | null
    try {
      written = await write(key)
    } catch (error) {
      if (error instanceof BlogVideoError || isForeignKeyViolation(error)) await forget()
      throw error
    }
    const kept = written !== null && !(`cutChanged` in written) && !(`notDraft` in written)
    if (!kept) await forget()
    return written
  }

  /** The open upload `uploadId` of the target, when the target's token started it. */
  async function openUpload(target: BlogVideoTarget, uploadId: string): Promise<PostVideoUpload> {
    const upload = await db.postVideos.findUpload(target.postId, target.kind)
    if (!upload || upload.uploadId !== uploadId || upload.tokenId !== target.tokenId) {
      throw uploadNotFound()
    }
    return upload
  }

  return {
    async start(target, body) {
      const { contentType, size } = parsePostVideoUploadStart(body, target.kind)
      if (!(await db.postVideos.postExists(target.postId))) throw postNotFound()
      const partSize = postVideoPartSize(size)
      const objectKey = `blog/videos/${target.postId}/${uuidV7()}.${EXTENSIONS[contentType]}`
      const uploadId = await files.startMultipart(objectKey, contentType)
      let previous: PostVideoUpload | null
      try {
        previous = await db.postVideos.replaceUpload({
          postId: target.postId,
          kind: target.kind,
          uploadId,
          objectKey,
          contentType,
          size,
          partSize,
          tokenId: target.tokenId,
        })
      } catch (error) {
        await abortQuietly(objectKey, uploadId)
        // The post was deleted between the check and the write.
        if (isForeignKeyViolation(error)) throw postNotFound()
        throw error
      }
      if (previous) await abortQuietly(previous.objectKey, previous.uploadId)
      return { uploadId, partSize, partCount: postVideoPartCount(size, partSize) }
    },

    async parts(target, uploadId) {
      const upload = await openUpload(target, uploadId)
      const { stored, missing } = sortParts(
        upload,
        await files.listParts(upload.objectKey, uploadId),
      )
      return {
        uploadId,
        partSize: upload.partSize,
        partCount: postVideoPartCount(upload.size, upload.partSize),
        stored: stored.map(({ partNumber, size }) => ({ partNumber, size })),
        missing: await Promise.all(
          missing.map(async (partNumber) => ({
            partNumber,
            url: await files.signPart(upload.objectKey, uploadId, partNumber),
          })),
        ),
        expiresIn: FILE_URL_SECONDS,
      }
    },

    async complete(target, uploadId, request) {
      const upload = await openUpload(target, uploadId)
      const { stored, missing } = sortParts(
        upload,
        await files.listParts(upload.objectKey, uploadId),
      )
      if (missing.length > 0) {
        throw new BlogVideoError(
          `PARTS_MISSING`,
          `${missing.length} part(s) are not stored with their size yet`,
          undefined,
          { missing },
        )
      }
      // Of two completes at once, one takes the row; the other answers as for a finished upload.
      const taken = await db.postVideos.takeUpload(
        target.postId,
        target.kind,
        uploadId,
        target.tokenId,
      )
      if (!taken) throw uploadNotFound()
      const key = taken.objectKey
      try {
        await files.completeMultipart(key, uploadId, stored)
      } catch (error) {
        await abortQuietly(key, uploadId)
        throw error
      }
      const forget = () =>
        deleteOrQueue(files, key, (objectKey) => queueFileDeletion(sql, objectKey))
      let checked: Awaited<ReturnType<FileStore[`checkStored`]>>
      try {
        checked = await files.checkStored(key, {
          contentType: taken.contentType,
          size: taken.size,
        })
      } catch (error) {
        await forget()
        throw error
      }
      if (!checked.success) {
        await forget()
        throw REFUSALS[checked.error]()
      }
      try {
        return await db.begin(async (tx) => {
          const video = await tx.postVideos.upsertCompleted({
            postId: target.postId,
            kind: target.kind,
            fileKey: key,
            contentType: taken.contentType,
            size: taken.size,
          })
          await tx.blogUploadTokens.audit(
            target.tokenId,
            AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED,
            `post=${target.postId} kind=${POST_VIDEO_KIND_NAMES[target.kind]}`,
            request,
          )
          return { video }
        })
      } catch (error) {
        // The post vanished before commit: no row can point at the joined object.
        if (isForeignKeyViolation(error)) {
          await forget()
          throw postNotFound()
        }
        throw error
      }
    },

    async abort(target, uploadId) {
      const upload = await openUpload(target, uploadId)
      // The store first: when it fails, the row stays and the abort can be sent again.
      await files.abortMultipart(upload.objectKey, uploadId)
      await db.postVideos.takeUpload(target.postId, target.kind, uploadId, target.tokenId)
    },

    async sendState(slug, tokenId) {
      const postId = await db.postVideos.findPostIdBySlug(slug)
      if (postId === null) throw postNotFound()
      const [videos, uploads] = await Promise.all([
        db.postVideos.listVideos(postId),
        db.postVideos.listUploads(postId, tokenId),
      ])
      return {
        postId,
        videos,
        uploads: uploads.map(({ kind, uploadId, contentType, size }) => ({
          kind,
          uploadId,
          contentType,
          size,
        })),
      }
    },

    async requestedEditList({ postId, kind }) {
      const requested = await db.postVideos.findRequestedEditList(postId, kind)
      if (requested === null) {
        throw new BlogVideoError(`VIDEO_NOT_FOUND`, `No changes are requested for this cut`)
      }
      return requested
    },

    async writeDraftText(target, body) {
      const text = parsePostVideoDraftText(body)
      const written = await db.postVideos.writeDraftText(target.postId, target.kind, text)
      if (written === null) {
        throw new BlogVideoError(`VIDEO_NOT_FOUND`, `This post has no cut of this kind yet`)
      }
      if (`notDraft` in written) {
        throw new BlogVideoError(
          `VIDEO_NOT_DRAFT`,
          `This cut is approved or published; send a new cut to change its text`,
        )
      }
      return { video: written }
    },

    async writeReview(target, body) {
      if (target.kind !== PostVideoKind.VIDEO) {
        throw new BlogVideoError(`INVALID_REQUEST`, `Only the video has a review, not the Short`)
      }
      const { cutVersion, review } = parsePostVideoReview(body)
      const written = await db.postVideos.writeReview(
        target.postId,
        target.kind,
        cutVersion,
        review,
      )
      if (written === null) {
        throw new BlogVideoError(`VIDEO_NOT_FOUND`, `This post has no cut of this kind yet`)
      }
      if (`cutChanged` in written) {
        throw new BlogVideoError(
          `VIDEO_CUT_CHANGED`,
          `A new cut arrived since this review was made; send the review of the current cut`,
        )
      }
      return { video: written }
    },

    async writeCaptions(target, cutVersion, file) {
      const written = await storeAsset(
        target,
        file,
        (key) => db.postVideos.writeCaptions(target.postId, target.kind, cutVersion, key),
      )
      if (written === null) throw noCut()
      if (`cutChanged` in written) throw cutChanged()
      if (`notDraft` in written) {
        throw new BlogVideoError(
          `VIDEO_NOT_DRAFT`,
          `This cut is approved or published; send a new cut to change its captions`,
        )
      }
      return { video: written }
    },

    async writeThumbnailCandidate(target, name, cutVersion, file) {
      if (!(POST_VIDEO_THUMBNAIL_CANDIDATES as readonly string[]).includes(name)) {
        throw new BlogVideoError(`INVALID_REQUEST`, `Unknown thumbnail candidate ${name}`)
      }
      if (target.kind !== PostVideoKind.VIDEO) {
        throw new BlogVideoError(`INVALID_REQUEST`, `Only the video has candidates, not the Short`)
      }
      const written = await storeAsset(
        target,
        file,
        (key) =>
          db.postVideos.writeThumbnailCandidate(target.postId, target.kind, cutVersion, name, key),
      )
      if (written === null) throw noCut()
      if (`cutChanged` in written) throw cutChanged()
      return { video: written }
    },
  }

  async function abortQuietly(key: string, uploadId: string): Promise<void> {
    try {
      await files.abortMultipart(key, uploadId)
    } catch (error) {
      logError(`error: cannot abort a replaced blog video upload`, error)
    }
  }
}

/**
 * The parts 1 to the part count that the store holds with the size each must have, and the
 * numbers of the others. A part past the count is ignored: it never joins the object.
 */
function sortParts(
  upload: PostVideoUpload,
  parts: StoredPart[],
): { stored: StoredPart[]; missing: number[] } {
  const byNumber = new Map(parts.map((part) => [part.partNumber, part]))
  const stored: StoredPart[] = []
  const missing: number[] = []
  const count = postVideoPartCount(upload.size, upload.partSize)
  for (let partNumber = 1; partNumber <= count; partNumber++) {
    const part = byNumber.get(partNumber)
    if (part && part.size === postVideoPartBytes(upload.size, upload.partSize, partNumber)) {
      stored.push(part)
    } else {
      missing.push(partNumber)
    }
  }
  return { stored, missing }
}

function uploadNotFound(): BlogVideoError {
  return new BlogVideoError(`UPLOAD_NOT_FOUND`, `This upload is not open`)
}

function noCut(): BlogVideoError {
  return new BlogVideoError(`VIDEO_NOT_FOUND`, `This post has no cut of this kind yet`)
}

function cutChanged(): BlogVideoError {
  return new BlogVideoError(
    `VIDEO_CUT_CHANGED`,
    `A new cut arrived since this file was made; send the file of the current cut`,
  )
}

function postNotFound(): BlogVideoError {
  return new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
}

/** Postgres's `foreign_key_violation`. */
function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === `object` && error !== null &&
    (error as { code?: unknown }).code === `23503`
}
