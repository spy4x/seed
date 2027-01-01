import {
  BLOG_VIDEO_CHANNEL_KINDS,
  type BlogChannelKind,
  BlogVideoError,
  parsePostVideoApprove,
  parsePostVideoChanges,
  parsePostVideoDraftEdit,
  parsePostVideoThumbnailChoice,
  POST_VIDEO_THUMBNAIL_CANDIDATES,
  type PostVideoAsset,
  type PostVideoDetail,
  PostVideoKind,
  type PostVideoThumbnailCandidate,
} from "@domain/blog"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { ByteRange } from "@spy4x/server/http/range"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import type { Refused, VideoRefusal } from "@server/blog/post-video-sends.ts"
import { deleteOrQueue, type ServerFiles } from "@server/files/files.ts"
import { queueFileDeletion } from "@server/files/upload-ledger.ts"
import type postgres from "postgres"
import type { AppDbBase } from "@server/db/db-base.ts"

/** A cut's captions or thumbnail as the route read and checked it. */
export interface PostVideoAssetFile {
  bytes: Uint8Array
  /** The bare type the bytes were confirmed as, one of `POST_VIDEO_ASSETS[asset].types`. */
  contentType: string
}

/** A slice of a cut's file as {@link BlogVideoApproval.readFile} read it. */
export interface PostVideoSlice {
  contentType: string
  /** The file's whole size. */
  size: number
  /** The bytes read, `null` when `pick` chose none. */
  range: ByteRange | null
  bytes: Uint8Array
}

/** The file name ending of each asset type. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  "text/vtt": `vtt`,
  "image/jpeg": `jpg`,
  "image/png": `png`,
}

/** Options for {@link createBlogVideoApproval}. */
export interface BlogVideoApprovalOptions {
  db: Pick<AppDbBase, `postVideos` | `postVideoSends` | `begin`>
  /** The raw client, for the deletion queue of an object no row kept (`file_deletions`). */
  sql: postgres.Sql
  /** Where a cut's captions and thumbnail are stored. */
  files: Pick<ServerFiles, `put` | `delete` | `readRange`>
  /** Which channel kinds take each kind of video; {@link BLOG_VIDEO_CHANNEL_KINDS} when left out. */
  channelKinds?: Readonly<Record<PostVideoKind, ReadonlySet<BlogChannelKind>>>
}

/**
 * The operator's side of a post's video (docs/blog.md, "Approval"): read the cuts and their sends,
 * edit a draft, request changes to it, approve the cut the operator watched, and withdraw an
 * approval before any channel sent it. Each write runs in one transaction with its audit row.
 */
export interface BlogVideoApproval {
  /** The post's cuts with their text and sends. Throws `POST_NOT_FOUND`. */
  list(postId: string): Promise<{ videos: PostVideoDetail[] }>
  /**
   * A slice of the cut's file for the operator's player: `pick(size)` chooses the bytes once the
   * store has told the file's size (see {@link ServerFiles.readRange}). The file's key never
   * leaves the service. Throws `POST_NOT_FOUND`, `VIDEO_NOT_FOUND` (also for a file the store has
   * lost) or `FilesOffError`.
   */
  readFile(
    postId: string,
    kind: PostVideoKind,
    pick: (size: number) => ByteRange | null,
  ): Promise<PostVideoSlice>
  /**
   * The whole image of the long cut's thumbnail candidate `name`, for the operator's screen. Throws
   * `INVALID_REQUEST` (an unknown name, or the Short), `POST_NOT_FOUND`, `VIDEO_NOT_FOUND` (no cut,
   * no such candidate, or a file the store lost) or `FilesOffError`.
   */
  readThumbnailCandidate(
    postId: string,
    kind: PostVideoKind,
    name: string,
  ): Promise<{ contentType: string; bytes: Uint8Array }>
  /**
   * Makes candidate `name` of the cut at `{ cutVersion }` its thumbnail; an approved cut becomes a
   * draft and its queued sends are withdrawn, and choosing the chosen one changes nothing. Throws
   * what {@link readThumbnailCandidate} throws, `VIDEO_CUT_CHANGED` or `VIDEO_ALREADY_SENT`.
   */
  chooseThumbnail(
    postId: string,
    kind: PostVideoKind,
    name: string,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Writes a draft's `{ title, description, chapters, publishAt? }`. Throws `INVALID_REQUEST`,
   * `VIDEO_NOT_FOUND` or `VIDEO_NOT_DRAFT`.
   */
  editDraft(
    postId: string,
    kind: PostVideoKind,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Approves the draft at `{ cutVersion, publishAt? }` and queues its sends. Throws
   * `INVALID_REQUEST`, `VIDEO_NOT_FOUND`, `VIDEO_NOT_DRAFT`, `VIDEO_CUT_CHANGED` or
   * `VIDEO_CHANGES_REQUESTED`.
   */
  approve(
    postId: string,
    kind: PostVideoKind,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Keeps `{ cutVersion, cuts, short }` on the draft as the edit list its next cut is made from.
   * Throws `INVALID_REQUEST` (also for a list `video:cut` would refuse), `VIDEO_NOT_FOUND`,
   * `VIDEO_NOT_DRAFT`, `VIDEO_CUT_CHANGED` or `VIDEO_NO_REVIEW`.
   */
  requestChanges(
    postId: string,
    kind: PostVideoKind,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /** Drops the requested change, when there is one. Throws `VIDEO_NOT_FOUND`. */
  cancelChanges(
    postId: string,
    kind: PostVideoKind,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Makes the approved cut a draft again and stops its queued sends. Throws `VIDEO_NOT_FOUND`,
   * `VIDEO_NOT_APPROVED` or `VIDEO_ALREADY_SENT`.
   */
  withdraw(
    postId: string,
    kind: PostVideoKind,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Stores `file` under a new key and points the cut's captions or thumbnail at it; an approved
   * cut no channel sent yet becomes a draft and its queued sends are withdrawn. Throws
   * `POST_NOT_FOUND` before storing anything, `VIDEO_NOT_FOUND` or `VIDEO_ALREADY_SENT` after
   * deleting the stored object, or `FilesOffError`.
   */
  replaceAsset(
    postId: string,
    kind: PostVideoKind,
    asset: PostVideoAsset,
    file: PostVideoAssetFile,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
}

const MESSAGES: Record<VideoRefusal, string> = {
  VIDEO_NOT_FOUND: `This post has no video of that kind`,
  VIDEO_NOT_DRAFT: `The video is approved or published: withdraw it first`,
  VIDEO_CUT_CHANGED: `A new cut arrived since this one was watched`,
  VIDEO_CHANGES_REQUESTED: `Changes are requested: send a new cut or cancel the request first`,
  VIDEO_NOT_APPROVED: `The video is a draft: there is no approval to withdraw`,
  VIDEO_ALREADY_SENT: `A channel already sent this video`,
}

/** Builds the approval operations over `options.db`. */
export function createBlogVideoApproval(
  { db, sql, files, channelKinds = BLOG_VIDEO_CHANNEL_KINDS }: BlogVideoApprovalOptions,
): BlogVideoApproval {
  const requirePost = async (postId: string) => {
    if (!(await db.postVideos.postExists(postId))) {
      throw new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
    }
  }
  const noCandidate = () => new BlogVideoError(`VIDEO_NOT_FOUND`, `This cut has no such image`)
  /** `name` as a candidate of `kind`, which only the long video has, or `INVALID_REQUEST`. */
  const candidateOf = (kind: PostVideoKind, name: string): PostVideoThumbnailCandidate => {
    const known = POST_VIDEO_THUMBNAIL_CANDIDATES.find((one) => one === name)
    if (kind !== PostVideoKind.VIDEO || known === undefined) {
      throw new BlogVideoError(`INVALID_REQUEST`, `The long video has no image of that name`)
    }
    return known
  }
  return {
    async list(postId) {
      await requirePost(postId)
      return { videos: await db.postVideoSends.list(postId) }
    },

    async readFile(postId, kind, pick) {
      await requirePost(postId)
      const notFound = () => new BlogVideoError(`VIDEO_NOT_FOUND`, MESSAGES.VIDEO_NOT_FOUND)
      const file = await db.postVideos.findFile(postId, kind)
      if (file === null) throw notFound()
      const slice = await files.readRange(file.fileKey, pick)
      if (slice === null) throw notFound()
      return { contentType: file.contentType, ...slice }
    },

    async readThumbnailCandidate(postId, kind, name) {
      const candidate = candidateOf(kind, name)
      await requirePost(postId)
      const key = await db.postVideos.findThumbnailCandidate(postId, kind, candidate)
      if (key === null) throw noCandidate()
      const slice = await files.readRange(key, (size) => ({ start: 0, end: size - 1 }))
      if (slice === null) throw noCandidate()
      return {
        contentType: key.endsWith(`.png`) ? `image/png` : `image/jpeg`,
        bytes: slice.bytes,
      }
    },

    async chooseThumbnail(postId, kind, name, body, actor) {
      const candidate = candidateOf(kind, name)
      const { cutVersion } = parsePostVideoThumbnailChoice(body)
      await requirePost(postId)
      const stored = async (key: string) => await files.readRange(key, () => null) !== null
      const result = await db.begin((tx) =>
        tx.postVideoSends.chooseThumbnail(postId, kind, candidate, cutVersion, stored, actor)
      )
      if (result === null) throw noCandidate()
      return answer(result)
    },

    async replaceAsset(postId, kind, asset, file, actor) {
      await requirePost(postId)
      // Every upload gets a key of its own, so a retried or parallel one never overwrites the
      // bytes the kept row points at.
      const key = `blog/videos/${postId}/${uuidV7()}.${EXTENSIONS[file.contentType]}`
      await files.put(key, file.bytes)
      // Nothing points at the new object unless the transaction kept it.
      const forget = () =>
        deleteOrQueue(files, key, (objectKey) => queueFileDeletion(sql, objectKey))
      let result: PostVideoDetail | Refused
      try {
        result = await db.begin((tx) =>
          tx.postVideoSends.replaceAsset(postId, kind, asset, key, actor)
        )
      } catch (error) {
        await forget()
        throw error
      }
      if (`refused` in result) await forget()
      return answer(result)
    },

    async editDraft(postId, kind, body, actor) {
      const edit = parsePostVideoDraftEdit(body)
      return answer(await db.begin((tx) => tx.postVideoSends.editDraft(postId, kind, edit, actor)))
    },

    async approve(postId, kind, body, actor) {
      const approval = parsePostVideoApprove(body)
      return answer(
        await db.begin((tx) =>
          tx.postVideoSends.approve(postId, kind, approval, channelKinds[kind], actor)
        ),
      )
    },

    async requestChanges(postId, kind, body, actor) {
      const changes = parsePostVideoChanges(body)
      return answer(
        await db.begin((tx) => tx.postVideoSends.requestChanges(postId, kind, changes, actor)),
      )
    },

    async cancelChanges(postId, kind, actor) {
      return answer(await db.begin((tx) => tx.postVideoSends.cancelChanges(postId, kind, actor)))
    },

    async withdraw(postId, kind, actor) {
      return answer(await db.begin((tx) => tx.postVideoSends.withdraw(postId, kind, actor)))
    },
  }
}

function answer(result: PostVideoDetail | Refused): { video: PostVideoDetail } {
  if (`refused` in result) {
    throw new BlogVideoError(result.refused, MESSAGES[result.refused])
  }
  return { video: result }
}
