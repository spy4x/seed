/**
 * Shared types, limits and range helpers for `deno task video:cut` (docs/video.md).
 */
import {
  POST_VIDEO_CUT_REASONS,
  type PostVideoCutReason,
  type TimeRange as Range,
} from "@domain/blog"

/** The rules the server checks a requested change with, so it never keeps a list this refuses. */
export {
  keepRanges,
  mergeRanges,
  ms,
  POST_VIDEO_CUT_EPSILON as EPSILON,
  POST_VIDEO_MAX_CUTS as MAX_CUTS,
  POST_VIDEO_SHORT_MAX_SECONDS as SHORT_MAX_SECONDS,
  POST_VIDEO_SHORT_MIN_SECONDS as SHORT_MIN_SECONDS,
  toCutTime,
  totalSeconds,
} from "@domain/blog"
export type { Range }

export interface Word extends Range {
  text: string
}

export interface Segment extends Range {
  n: number
  text: string
}

/** The server's list (`libs/domain/blog/videos.ts`), so a reason the script writes is accepted. */
export type CutReason = PostVideoCutReason

export const CUT_REASONS: readonly CutReason[] = POST_VIDEO_CUT_REASONS

export interface Cut extends Range {
  reason: CutReason
  note?: string
}

export interface Chapter {
  start: number
  title: string
}

export interface Short extends Range {
  title: string
}

/**
 * What Claude returns: ranges to remove, chapter marks, the one Short, and optionally three title
 * options and a description for the packaging drafts.
 */
export interface EditList {
  cuts: Cut[]
  chapters: Chapter[]
  shorts: Short[]
  titles?: string[]
  description?: string
}

/** A rectangle of the recording, in source pixels. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Where the screen and the face are in the recording; the stacked Short is cut from them. */
export interface Layout {
  screen: Rect
  face: Rect
}

/** Neighbouring segments whose words mostly match: probably a sentence said again. */
export interface RetakeCandidate {
  first: Segment
  second: Segment
  /** Words in common, in order, as a share of the shorter segment's words. */
  similarity: number
}

export const SHORT_COUNT = 1
export const TITLE_COUNT = 3
export const DEFAULT_MIN_SILENCE_SECONDS = 0.8
/** A whisper.cpp file above this is not a recording's transcript; parsing it would take GBs. */
export const MAX_WHISPER_CHARS = 64 * 1024 * 1024
/** An edit list for hours of video is a few hundred KB; anything larger is not one. */
export const MAX_REPLY_CHARS = 1024 * 1024
/**
 * The brief goes to `claude -p` as one argument, and Linux caps one argument at 128 KiB. About an
 * hour of talk fits.
 */
export const MAX_BRIEF_CHARS = 120_000
/** Each side of every kept range fades in and out over this long, so a joint never clicks. */
export const FADE_SECONDS = 0.02
