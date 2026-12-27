import { type } from "arktype"
import { hasUnsafeTextCharacters } from "@spy4x/platform/universal/text"
import { type FieldErrors, fieldErrors } from "@spy4x/validation"
import type { BlogChannelKind } from "./sharing.ts"
import type { PostVideoEditList } from "./video-edit-list.ts"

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

/** A file that goes out with a cut: its captions or its thumbnail. */
export type PostVideoAsset = `captions` | `thumbnail`

/** What each asset may be: the types the store can confirm by their first bytes, and a cap. */
export interface PostVideoAssetRule {
  types: readonly string[]
  maxBytes: number
}

/**
 * Captions are one WebVTT file of at most 1 MiB; a thumbnail is a JPEG or PNG image of at most
 * 2,000,000 bytes, YouTube's "2 MB".
 */
export const POST_VIDEO_ASSETS: Readonly<Record<PostVideoAsset, PostVideoAssetRule>> = {
  captions: { types: [`text/vtt`], maxBytes: MIB },
  thumbnail: { types: [`image/jpeg`, `image/png`], maxBytes: 2_000_000 },
}

/** The names of a long cut's thumbnail candidates: `video:cut`'s three images, plain and with text. */
export const POST_VIDEO_THUMBNAIL_CANDIDATES = [
  `thumb-1`,
  `thumb-2`,
  `thumb-3`,
  `thumb-1-text`,
  `thumb-2-text`,
  `thumb-3-text`,
] as const

/** One of {@link POST_VIDEO_THUMBNAIL_CANDIDATES}. */
export type PostVideoThumbnailCandidate = (typeof POST_VIDEO_THUMBNAIL_CANDIDATES)[number]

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

/** The fields of a draft's text, shared by the upload token's and the operator's edit. */
const draftTextFields = {
  title: `0 < string <= 100`,
  description: `string <= 5000`,
  chapters: type({ start: `number >= 0`, title: `0 < string <= 100`, "+": `reject` })
    .array()
    .atMostLength(POST_VIDEO_MAX_CHAPTERS),
} as const

/**
 * `PUT …/videos/:kind/draft`: the cut's title, description and chapters, as `video:cut` drafts
 * them. A chapter starts `start` seconds into the cut. Lengths fit the table's columns.
 */
export const postVideoDraftTextSchema = type({ ...draftTextFields, "+": `reject` })
export type PostVideoDraftText = typeof postVideoDraftTextSchema.infer

/** Reads a draft text, or throws `INVALID_REQUEST`. */
export function parsePostVideoDraftText(body: unknown): PostVideoDraftText {
  return checkedTitle(checked(postVideoDraftTextSchema(body)))
}

/**
 * The operator's `PUT /blog/posts/:id/videos/:kind`: a draft's text, as {@link
 * postVideoDraftTextSchema}, and when it goes out. `publishAt` left out keeps the time the draft
 * has; `null` clears it.
 */
export const postVideoDraftEditSchema = type({
  ...draftTextFields,
  "publishAt?": `string.date.iso | null`,
  "+": `reject`,
})

/** A draft edit as the rows take it, its publish time a date. */
export interface PostVideoDraftEdit extends PostVideoDraftText {
  /** Left out keeps the draft's time; `null` clears it. */
  publishAt?: Date | null
}

/** Reads an operator's draft edit, or throws `INVALID_REQUEST`. */
export function parsePostVideoDraftEdit(body: unknown): PostVideoDraftEdit {
  const { publishAt, ...text } = checkedTitle(checked(postVideoDraftEditSchema(body)))
  if (publishAt === undefined) return text
  return { ...text, publishAt: publishAt === null ? null : new Date(publishAt) }
}

/**
 * `POST /blog/posts/:id/videos/:kind/approve`: the cut the operator watched, so a cut that
 * arrived since is never approved unseen, and when it goes out.
 */
export const postVideoApproveSchema = type({
  cutVersion: `number.integer >= 1`,
  "publishAt?": `string.date.iso`,
  "+": `reject`,
})

/** An approval as the rows take it: `publishAt` `null` lets the post's time decide. */
export interface PostVideoApproval {
  cutVersion: number
  publishAt: Date | null
}

/** Reads an approval, or throws `INVALID_REQUEST`. */
export function parsePostVideoApprove(body: unknown): PostVideoApproval {
  const { cutVersion, publishAt } = checked(postVideoApproveSchema(body))
  return { cutVersion, publishAt: publishAt === undefined ? null : new Date(publishAt) }
}

/** `POST …/:kind/thumbnail-candidates/:name/choose`: the cut whose images the operator saw. */
export const postVideoThumbnailChoiceSchema = type({
  cutVersion: `1 <= number.integer <= 2147483647`,
  "+": `reject`,
})

/** Reads a thumbnail choice, or throws `INVALID_REQUEST`. */
export function parsePostVideoThumbnailChoice(body: unknown): { cutVersion: number } {
  return checked(postVideoThumbnailChoiceSchema(body))
}

/** The body arktype read, or `INVALID_REQUEST` with its field errors. */
export function checked<T>(result: T | type.errors): T {
  if (result instanceof type.errors) {
    throw new BlogVideoError(`INVALID_REQUEST`, result.summary, fieldErrors(result))
  }
  return result
}

/**
 * Throws `INVALID_REQUEST` naming `field` when `value` holds a character it must not. A
 * `multiline` value may hold line breaks and tabs.
 */
export function refuseUnsafe(field: string, value: string, multiline = false): void {
  if (hasUnsafeTextCharacters(value, { multiline })) {
    throw new BlogVideoError(`INVALID_REQUEST`, `${field} holds a character it must not`, {
      [field]: { code: `unsafeCharacters` },
    })
  }
}

/** `text`, or `INVALID_REQUEST` when its title, description or a chapter title is unsafe. */
function checkedTitle<T extends PostVideoDraftText>(text: T): T {
  refuseUnsafe(`title`, text.title)
  refuseUnsafe(`description`, text.description, true)
  text.chapters.forEach((chapter, i) => refuseUnsafe(`chapters[${i}].title`, chapter.title))
  return text
}

/** The longest recording a review describes: 6 hours. */
export const POST_VIDEO_REVIEW_MAX_RECORDING_SECONDS = 6 * 60 * 60
/** The most words a review holds: 6 hours of speech at 160 words a minute is about 58,000. */
export const POST_VIDEO_REVIEW_MAX_WORDS = 60_000
/** The most kept ranges: one more than the 2000 cuts `video:cut` allows. */
export const POST_VIDEO_REVIEW_MAX_KEEPS = 2001
/** The most cuts a review holds: the silences and the edit list's, unmerged. */
export const POST_VIDEO_REVIEW_MAX_CUTS = 4000
/** The most chapters a review holds, as many as a draft. */
export const POST_VIDEO_REVIEW_MAX_CHAPTERS = POST_VIDEO_MAX_CHAPTERS
/** The most Shorts a review holds. */
export const POST_VIDEO_REVIEW_MAX_SHORTS = 3
/** The most title options a review holds. */
export const POST_VIDEO_REVIEW_MAX_TITLES = 3
/** The longest word, chapter title, Short title or title option, in characters. */
export const POST_VIDEO_REVIEW_MAX_TEXT = 100
/** The longest note on a cut, in characters. */
export const POST_VIDEO_REVIEW_MAX_NOTE = 500

/** Why a range was cut out of a recording; the one list `video:cut` and the review share. */
export const POST_VIDEO_CUT_REASONS = [`silence`, `filler`, `retake`, `off-topic`] as const
export type PostVideoCutReason = (typeof POST_VIDEO_CUT_REASONS)[number]

const reviewText = `0 < string <= ${POST_VIDEO_REVIEW_MAX_TEXT}`
/** The fields of a time range in a review or a requested change. */
export const reviewRange = { start: `number >= 0`, end: `number >= 0`, "+": `reject` } as const
/** One cut of a review or a requested change. */
export const reviewCutSchema = type({
  ...reviewRange,
  reason: type.enumerated(...POST_VIDEO_CUT_REASONS),
  "note?": `string <= ${POST_VIDEO_REVIEW_MAX_NOTE}`,
})

/**
 * `PUT …/videos/:kind/review`: what `video:cut` knows about the cut `cutVersion` of the long video,
 * in recording seconds: the transcript's words, the ranges the cut keeps and removes, and the
 * chapters, Shorts and title options it drafted. Shape only: {@link parsePostVideoReview} also
 * checks every range against `recordingSeconds`.
 */
export const postVideoReviewSchema = type({
  // An INT4 column: a larger number would reach Postgres and answer 500.
  cutVersion: `1 <= number.integer <= 2147483647`,
  review: {
    recordingSeconds: `0 < number <= ${POST_VIDEO_REVIEW_MAX_RECORDING_SECONDS}`,
    words: type({ ...reviewRange, text: reviewText }).array()
      .atMostLength(POST_VIDEO_REVIEW_MAX_WORDS),
    keeps: type(reviewRange).array().atLeastLength(1).atMostLength(POST_VIDEO_REVIEW_MAX_KEEPS),
    cuts: reviewCutSchema.array().atMostLength(POST_VIDEO_REVIEW_MAX_CUTS),
    chapters: type({ start: `number >= 0`, title: reviewText, "+": `reject` }).array()
      .atMostLength(POST_VIDEO_REVIEW_MAX_CHAPTERS),
    shorts: type({ ...reviewRange, title: reviewText }).array()
      .atMostLength(POST_VIDEO_REVIEW_MAX_SHORTS),
    titles: type(reviewText).array().atMostLength(POST_VIDEO_REVIEW_MAX_TITLES),
    "+": `reject`,
  },
  "+": `reject`,
})
export type PostVideoReviewRequest = typeof postVideoReviewSchema.infer

/**
 * Reads a review, or throws `INVALID_REQUEST` with the field that failed: the shape, a range
 * outside `0 <= start < end <= recordingSeconds` (a word may be of no length), a chapter past the
 * recording, or a character no text column holds.
 */
export function parsePostVideoReview(body: unknown): PostVideoReviewRequest {
  const request = checked(postVideoReviewSchema(body))
  const { review } = request
  const refuse = (field: string): never => {
    throw new BlogVideoError(`INVALID_REQUEST`, `${field} is outside the recording`, {
      [field]: { code: `outOfRange` },
    })
  }
  const total = review.recordingSeconds
  const lists = {
    words: review.words,
    keeps: review.keeps,
    cuts: review.cuts,
    shorts: review.shorts,
  }
  for (const [name, list] of Object.entries(lists)) {
    list.forEach(({ start, end }, i) => {
      if (!(end <= total && (name === `words` ? start <= end : start < end))) {
        refuse(`review.${name}[${i}]`)
      }
    })
  }
  review.chapters.forEach(({ start }, i) => {
    if (start > total) refuse(`review.chapters[${i}].start`)
  })
  review.words.forEach(({ text }, i) => refuseUnsafe(`review.words[${i}].text`, text))
  review.cuts.forEach(({ note }, i) => {
    if (note !== undefined) refuseUnsafe(`review.cuts[${i}].note`, note)
  })
  review.chapters.forEach(({ title }, i) => refuseUnsafe(`review.chapters[${i}].title`, title))
  review.shorts.forEach(({ title }, i) => refuseUnsafe(`review.shorts[${i}].title`, title))
  review.titles.forEach((title, i) => refuseUnsafe(`review.titles[${i}]`, title))
  return request
}

/** Where one send of an approved cut to one channel stands. */
export enum PostVideoSendStatus {
  /** Waits for its `blog.video-send` job at the video's publish time. */
  QUEUED = 1,
  SENT = 2,
  /** Stopped before it went out: withdrawn, a new cut, or an archived channel. */
  WITHDRAWN = 3,
  FAILED = 4,
}

/** The job that sends one approved cut to one channel, about one `post_video_sends` row. */
export const BLOG_VIDEO_SEND_JOB = `blog.video-send`

/**
 * Which channel kinds take each kind of video: an approval queues one send for each channel of
 * these kinds that lists the post. The video's is empty until the YouTube upload
 * (spy4x/seed#1778) lands; the Short goes to Telegram, and the other social networks
 * (spy4x/seed#1134) add their kinds here.
 */
export const BLOG_VIDEO_CHANNEL_KINDS: Readonly<
  Record<PostVideoKind, ReadonlySet<BlogChannelKind>>
> = {
  [PostVideoKind.VIDEO]: new Set(),
  [PostVideoKind.SHORT]: new Set([`telegram`]),
}

/** One send of a video to a channel, as the operator's list shows it. */
export interface PostVideoSend {
  /** A UUID. */
  id: string
  channelId: string
  channelName: string
  channelKind: BlogChannelKind
  /** The cut this send was approved for. */
  cutVersion: number
  status: PostVideoSendStatus
  /** Where the channel shows it, once sent. */
  url: string | null
  /** Why it failed. */
  error: string | null
  /** ISO 8601. */
  updatedAt: string
}

/** One chapter of a cut: its title, `start` seconds in. */
export interface PostVideoChapter {
  start: number
  title: string
}

/** A post's video as the operator's approval screen reads it. */
export interface PostVideoDetail extends PostVideo {
  /** The current cut's review, null for a Short or a cut without review material. */
  review: PostVideoReviewRequest[`review`] | null
  /** The edit list an operator asked for; nothing of the post is approved while set. Null on a Short. */
  changesRequested: PostVideoEditList | null
  title: string | null
  description: string | null
  chapters: PostVideoChapter[]
  /** ISO 8601: when the approved cut goes out; `null` until set. */
  publishAt: string | null
  /** Whether the cut has captions; never the key. */
  captions: boolean
  /** Whether the cut has a thumbnail; never the key. */
  thumbnail: boolean
  /**
   * The candidates the cut has, in {@link POST_VIDEO_THUMBNAIL_CANDIDATES}' order, and whether
   * each is the thumbnail; empty on a Short. Never a key.
   */
  thumbnailCandidates: { name: PostVideoThumbnailCandidate; chosen: boolean }[]
  /** Every send of every cut, newest first. */
  sends: PostVideoSend[]
}

/** The `audit_events.event_kind` of each operator action on a post's video; the entity is the post. */
export const BLOG_VIDEO_AUDIT_KINDS = {
  draftEdited: `blog.video_draft_edited`,
  approved: `blog.video_approved`,
  withdrawn: `blog.video_withdrawn`,
  changesRequested: `blog.video_changes_requested`,
  changesCancelled: `blog.video_changes_cancelled`,
  captionsReplaced: `blog.video_captions_replaced`,
  thumbnailReplaced: `blog.video_thumbnail_replaced`,
} as const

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
  /** The cut is approved or published: its text changes only with a new cut, or after a withdraw. */
  | `VIDEO_NOT_DRAFT`
  /** The cut the operator approved is no longer the current one. */
  | `VIDEO_CUT_CHANGED`
  /** An operator asked for changes to the post's video: neither it nor its Short is approved. */
  | `VIDEO_CHANGES_REQUESTED`
  /** The cut has no review to make a changed edit list from; a Short never has one. */
  | `VIDEO_NO_REVIEW`
  /** A channel already sent the cut, so it cannot be withdrawn. */
  | `VIDEO_ALREADY_SENT`
  /** A withdraw of a draft: there is no approval to take back. */
  | `VIDEO_NOT_APPROVED`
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
