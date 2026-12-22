/**
 * Shared types, limits and range helpers for `deno task video:cut` (docs/video.md).
 */
import { POST_VIDEO_CUT_REASONS, type PostVideoCutReason } from "@domain/blog"

/** A time range in seconds. */
export interface Range {
  start: number
  end: number
}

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

export const SHORT_MIN_SECONDS = 30
export const SHORT_MAX_SECONDS = 55
export const SHORT_COUNT = 1
export const TITLE_COUNT = 3
export const DEFAULT_MIN_SILENCE_SECONDS = 0.8
/** More cuts than this would make an ffmpeg graph of thousands of branches; no edit needs it. */
export const MAX_CUTS = 2000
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
export const EPSILON = 0.001

export const ms = (seconds: number): number => Math.round(seconds * 1000) / 1000

/** Sorted union of ranges; touching or overlapping ranges become one. */
export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.map((r) => ({ start: r.start, end: r.end })).sort((a, b) =>
    a.start - b.start
  )
  const merged: Range[] = []
  for (const r of sorted) {
    const last = merged[merged.length - 1]
    if (last && r.start <= last.end + EPSILON) last.end = Math.max(last.end, r.end)
    else merged.push(r)
  }
  return merged
}

/** The parts of `[from, to]` that no cut removes, in order. */
export function keepRanges(cuts: Range[], from: number, to: number): Range[] {
  const keeps: Range[] = []
  let at = from
  for (const c of mergeRanges(cuts)) {
    if (c.end <= from || c.start >= to) continue
    if (c.start - at > EPSILON) keeps.push({ start: ms(at), end: ms(Math.min(c.start, to)) })
    at = Math.max(at, c.end)
  }
  if (to - at > EPSILON) keeps.push({ start: ms(at), end: ms(to) })
  return keeps
}

export function totalSeconds(ranges: Range[]): number {
  return ms(ranges.reduce((sum, r) => sum + (r.end - r.start), 0))
}

/** Maps a source time to the cut timeline, or the next kept moment when it was cut. */
export function toCutTime(t: number, keeps: Range[]): number {
  let out = 0
  for (const k of keeps) {
    if (t < k.start) return ms(out)
    if (t <= k.end) return ms(out + (t - k.start))
    out += k.end - k.start
  }
  return ms(out)
}
