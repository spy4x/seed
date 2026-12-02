import { type } from "arktype"
import { hasUnsafeTextCharacters } from "@spy4x/platform/universal/text"
import { type FieldErrors, fieldErrors } from "@spy4x/validation"

/**
 * A blog post's video and Short (docs/blog.md, "Videos"): at most one of each per post, uploaded
 * by a script in parts with an upload token, kept as a draft until an operator approves the cut.
 * The SQL is `libs/server/blog/post-videos.ts`; the routes are `apps/api/routes/admin/blog-videos.ts`.
 *
 * @module
 */

/** Which of a post's two videos. */
export enum PostVideoKind {
  /** The long video. */
  VIDEO = 1,
  /** The vertical Short. */
  SHORT = 2,
}

/** Each kind's name in an upload route's path and in audit rows. */
export const POST_VIDEO_KIND_NAMES: Readonly<Record<PostVideoKind, string>> = {
  [PostVideoKind.VIDEO]: `video`,
  [PostVideoKind.SHORT]: `short`,
}

/** The kind a path names (`video` or `short`), or `null` for anything else. */
export function postVideoKindOf(name: string): PostVideoKind | null {
  if (name === `video`) return PostVideoKind.VIDEO
  if (name === `short`) return PostVideoKind.SHORT
  return null
}

/** Where a cut stands. Only a draft is ever written by an upload. */
export enum PostVideoStatus {
  DRAFT = 1,
  APPROVED = 2,
  PUBLISHED = 3,
}

/** The types a video may be: the ones the file store can confirm by their first bytes. */
export const POST_VIDEO_TYPES = [`video/mp4`, `video/webm`] as const
export type PostVideoType = (typeof POST_VIDEO_TYPES)[number]

const MIB = 1024 * 1024

/** The largest file of each kind: 2 GiB for the video, 512 MiB for the Short. */
export const POST_VIDEO_MAX_BYTES: Readonly<Record<PostVideoKind, number>> = {
  [PostVideoKind.VIDEO]: 2048 * MIB,
  [PostVideoKind.SHORT]: 512 * MIB,
}

/**
 * The smallest part the server hands out: 8 MiB. S3 needs at least 5 MiB for every part but the
 * last, and a lost connection costs at most one part.
 */
export const POST_VIDEO_MIN_PART_BYTES = 8 * MIB

/** The most parts one S3 multipart upload may have. */
const MAX_PARTS = 10_000

/**
 * The part size the server picks for a file of `size` bytes: {@link POST_VIDEO_MIN_PART_BYTES},
 * or a larger whole number of MiB when that would need more than 10,000 parts.
 */
export function postVideoPartSize(size: number): number {
  const needed = Math.ceil(size / MAX_PARTS / MIB) * MIB
  return Math.max(POST_VIDEO_MIN_PART_BYTES, needed)
}

/** How many parts a file of `size` bytes has at `partSize`. */
export function postVideoPartCount(size: number, partSize: number): number {
  return Math.ceil(size / partSize)
}

/** The size part `partNumber` (1-based) must have: `partSize`, the last one what is left. */
export function postVideoPartBytes(size: number, partSize: number, partNumber: number): number {
  return Math.min(partSize, size - (partNumber - 1) * partSize)
}

/** One video of a post, as the admin reads it. */
export interface PostVideo {
  /** A UUID. */
  id: string
  postId: string
  kind: PostVideoKind
  contentType: PostVideoType
  size: number
  status: PostVideoStatus
  /** Grows by one with every finished upload; an approval belongs to one cut. */
  cutVersion: number
  /** ISO 8601, or `null` for a draft. */
  approvedAt: string | null
  approvedByName: string | null
  /** ISO 8601. */
  createdAt: string
  /** ISO 8601. */
  updatedAt: string
}

/** The start of an upload: the file's type and its exact size in bytes. */
export const postVideoUploadStartSchema = type({
  contentType: `string <= 100`,
  size: `number`,
  "+": `reject`,
})

/** The answer to a start: what the client needs to upload the parts. */
export interface PostVideoUploadStarted {
  uploadId: string
  partSize: number
  partCount: number
}

/** One part already stored, as a resume reads it. */
export interface PostVideoStoredPart {
  partNumber: number
  size: number
}

/**
 * The answer of the parts route: the parts stored with the right size, and a signed `PUT` URL for
 * every other one, valid for `expiresIn` seconds.
 */
export interface PostVideoUploadParts extends PostVideoUploadStarted {
  stored: PostVideoStoredPart[]
  missing: { partNumber: number; url: string }[]
  expiresIn: number
}

/** An upload in progress that the asking token started, as `video:send` resumes it. */
export interface PostVideoOpenUpload {
  kind: PostVideoKind
  uploadId: string
  contentType: PostVideoType
  size: number
}

/**
 * The answer of the slug lookup: the post's id, its current cuts, and the uploads in progress that
 * the asking token started.
 */
export interface PostVideoSendState {
  postId: string
  videos: PostVideo[]
  uploads: PostVideoOpenUpload[]
}

/** The most chapters a video's draft holds. */
export const POST_VIDEO_MAX_CHAPTERS = 100

/**
 * `PUT …/videos/:kind/draft`: the cut's title, description and chapters, as `video:cut` drafts
 * them. A chapter starts `start` seconds into the cut. Lengths fit the table's columns.
 */
export const postVideoDraftTextSchema = type({
  title: `0 < string <= 100`,
  description: `string <= 5000`,
  chapters: type({ start: `number >= 0`, title: `0 < string <= 100`, "+": `reject` })
    .array()
    .atMostLength(POST_VIDEO_MAX_CHAPTERS),
  "+": `reject`,
})
export type PostVideoDraftText = typeof postVideoDraftTextSchema.infer

/** Reads a draft text, or throws `INVALID_REQUEST`. */
export function parsePostVideoDraftText(body: unknown): PostVideoDraftText {
  const result = postVideoDraftTextSchema(body)
  if (result instanceof type.errors) {
    throw new BlogVideoError(`INVALID_REQUEST`, result.summary, fieldErrors(result))
  }
  if (hasUnsafeTextCharacters(result.title)) {
    throw new BlogVideoError(`INVALID_REQUEST`, `The title holds a character it must not`, {
      title: { code: `unsafeCharacters` },
    })
  }
  return result
}

/**
 * The start of every upload token, so a secret scanner recognises one and it can never pass as a
 * personal API token (`tpl_`), or the reverse.
 */
export const BLOG_UPLOAD_TOKEN_PREFIX = `tpu_`

/** The lifetimes an operator may choose, in days. Every upload token expires. */
export const BLOG_UPLOAD_TOKEN_EXPIRY_DAYS = [30, 90, 365] as const

/** The longest token name, in characters, after trimming. */
export const BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH = 60

/** `POST /api/admin/blog/upload-tokens`: a name, a lifetime and the operator's password. */
export const blogUploadTokenCreateSchema = type({
  // Counted in characters by `parseBlogUploadTokenCreate`: arktype counts UTF-16 units.
  name: `string`,
  expiresInDays: type.enumerated(...BLOG_UPLOAD_TOKEN_EXPIRY_DAYS),
  password: `1 <= string <= 50`,
  "+": `reject`,
})
export type BlogUploadTokenCreateRequest = typeof blogUploadTokenCreateSchema.infer

/** One upload token as the operator's list shows it. Never the secret or its hash. */
export interface BlogUploadToken {
  /** A UUID. */
  id: string
  name: string
  /** The operator who made it. */
  createdBy: number
  /** ISO 8601. */
  createdAt: string
  /** ISO 8601. */
  expiresAt: string
  /** ISO 8601, to within a few minutes; `null` until first used. */
  lastUsedAt: string | null
}

/** The answer to a create: the token, and the secret that is never shown again. */
export interface BlogUploadTokenCreateResponse {
  token: BlogUploadToken
  secret: string
}

export type BlogVideoErrorCode =
  | `INVALID_REQUEST`
  | `POST_NOT_FOUND`
  | `UPLOAD_NOT_FOUND`
  /** The post has no cut of this kind yet. */
  | `VIDEO_NOT_FOUND`
  /** The cut is approved or published: its text changes only with a new cut. */
  | `VIDEO_NOT_DRAFT`
  /** Over the kind's cap, or not the size the start declared. */
  | `FILE_TOO_LARGE`
  | `FILE_TYPE`
  /** The first bytes are not a video of the declared type. */
  | `FILE_CONTENT`
  /** A part is not stored yet, or not with its size; `details.missing` lists them. */
  | `PARTS_MISSING`
  /** The bearer token is missing, malformed, unknown, revoked or expired: one answer for all. */
  | `TOKEN_INVALID`
  | `TOKEN_NOT_FOUND`
  | `TOKEN_ALREADY_REVOKED`
  | `PASSWORD_INVALID`

/** A refused video or upload-token request; the routes map `code` to a status. */
export class BlogVideoError extends Error {
  constructor(
    public readonly code: BlogVideoErrorCode,
    message: string,
    public readonly fields?: FieldErrors,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = `BlogVideoError`
  }
}

/**
 * Reads a token create with its name trimmed, or throws `INVALID_REQUEST`: an empty or too long
 * name, or one with a character a one-line name must not hold (`hasUnsafeTextCharacters`).
 */
export function parseBlogUploadTokenCreate(body: unknown): BlogUploadTokenCreateRequest {
  const result = blogUploadTokenCreateSchema(body)
  if (result instanceof type.errors) {
    throw new BlogVideoError(`INVALID_REQUEST`, result.summary, fieldErrors(result))
  }
  const name = result.name.trim()
  const length = Array.from(name).length
  const failed = length < 1
    ? { code: `required` }
    : length > BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH
    ? { code: `maxLength`, values: { rule: BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH } }
    : hasUnsafeTextCharacters(name)
    ? { code: `unsafeCharacters` }
    : null
  if (failed) {
    throw new BlogVideoError(
      `INVALID_REQUEST`,
      `Name must be 1 to ${BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH} characters`,
      { name: failed },
    )
  }
  return { ...result, name }
}

/**
 * Reads the start of an upload of `kind`, or throws: `INVALID_REQUEST` for a body of the wrong
 * shape or a size that is not a whole number above 0, `FILE_TYPE` for a type other than
 * {@link POST_VIDEO_TYPES}, `FILE_TOO_LARGE` over the kind's cap.
 */
export function parsePostVideoUploadStart(
  body: unknown,
  kind: PostVideoKind,
): { contentType: PostVideoType; size: number } {
  const result = postVideoUploadStartSchema(body)
  if (result instanceof type.errors) {
    throw new BlogVideoError(`INVALID_REQUEST`, result.summary, fieldErrors(result))
  }
  const { contentType, size } = result
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new BlogVideoError(`INVALID_REQUEST`, `Size must be a whole number of bytes above 0`)
  }
  if (!(POST_VIDEO_TYPES as readonly string[]).includes(contentType)) {
    throw new BlogVideoError(`FILE_TYPE`, `A video must be ${POST_VIDEO_TYPES.join(` or `)}`)
  }
  if (size > POST_VIDEO_MAX_BYTES[kind]) {
    throw new BlogVideoError(
      `FILE_TOO_LARGE`,
      `A ${POST_VIDEO_KIND_NAMES[kind]} may be at most ${POST_VIDEO_MAX_BYTES[kind]} bytes`,
    )
  }
  return { contentType: contentType as PostVideoType, size }
}
