/**
 * The change an operator asks for to a post's cut: the edit list `deno task video:cut` renders
 * next. The limits and range helpers are the ones `video:cut` checks its `edit-list.json` with
 * (`infra/scripts/video-cut-edit.ts`), so the server never keeps a list the command would refuse.
 */
import { type } from "arktype"
import type { TimeRange } from "./video-review.ts"
import { ms } from "./video-review.ts"
import {
  BlogVideoError,
  checked,
  POST_VIDEO_REVIEW_MAX_TITLES,
  type PostVideoChapter,
  type PostVideoReviewRequest,
  refuseUnsafe,
  reviewCutSchema,
  reviewRange,
} from "./videos.ts"

/** The shortest and the longest Short, in seconds left after the cuts. */
export const POST_VIDEO_SHORT_MIN_SECONDS = 30
export const POST_VIDEO_SHORT_MAX_SECONDS = 55
/** More cuts than this would make an ffmpeg graph of thousands of branches; no edit needs it. */
export const POST_VIDEO_MAX_CUTS = 2000
/** Ranges closer than this, in seconds, touch: the times are rounded to milliseconds. */
export const POST_VIDEO_CUT_EPSILON = 0.001

/** Sorted union of ranges; touching or overlapping ranges become one. */
export function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = ranges.map((r) => ({ start: r.start, end: r.end })).sort((a, b) =>
    a.start - b.start
  )
  const merged: TimeRange[] = []
  for (const r of sorted) {
    const last = merged[merged.length - 1]
    if (last && r.start <= last.end + POST_VIDEO_CUT_EPSILON) last.end = Math.max(last.end, r.end)
    else merged.push(r)
  }
  return merged
}

/** The parts of `[from, to]` that no cut removes, in order. */
export function keepRanges(cuts: TimeRange[], from: number, to: number): TimeRange[] {
  const keeps: TimeRange[] = []
  let at = from
  for (const c of mergeRanges(cuts)) {
    if (c.end <= from || c.start >= to) continue
    if (c.start - at > POST_VIDEO_CUT_EPSILON) {
      keeps.push({ start: ms(at), end: ms(Math.min(c.start, to)) })
    }
    at = Math.max(at, c.end)
  }
  if (to - at > POST_VIDEO_CUT_EPSILON) keeps.push({ start: ms(at), end: ms(to) })
  return keeps
}

/** How long `ranges` are together, in seconds. */
export function totalSeconds(ranges: TimeRange[]): number {
  return ms(ranges.reduce((sum, r) => sum + (r.end - r.start), 0))
}

/**
 * `PUT …/videos/:kind/changes`: the cut the operator watched, the ranges to remove instead of its
 * edit-list cuts, and the Short's passage, in recording seconds. The silences are not in it:
 * `video:cut` adds them itself.
 */
export const postVideoChangesSchema = type({
  cutVersion: `1 <= number.integer <= 2147483647`,
  cuts: reviewCutSchema.array().atMostLength(POST_VIDEO_MAX_CUTS),
  short: reviewRange,
  "+": `reject`,
})
export type PostVideoChanges = typeof postVideoChangesSchema.infer

/** Reads a requested change's shape, or throws `INVALID_REQUEST`; the times are checked against the review. */
export function parsePostVideoChanges(body: unknown): PostVideoChanges {
  const request = checked(postVideoChangesSchema(body))
  request.cuts.forEach(({ note }, i) => {
    if (note !== undefined) refuseUnsafe(`cuts[${i}].note`, note)
  })
  return request
}

/** A whole edit list, in the shape of `video:cut`'s `edit-list.json`, in recording seconds. */
export interface PostVideoEditList {
  cuts: PostVideoChanges[`cuts`]
  chapters: PostVideoChapter[]
  /** Always one. */
  shorts: (TimeRange & { title: string })[]
  /** Exactly three, or left out. */
  titles?: string[]
}

/** The change waiting on a post's long video, as `video:cut` fetches it with an upload token. */
export interface PostVideoRequestedEditList {
  /** The cut the operator watched. */
  cutVersion: number
  /** That cut's recording, in seconds: the list's times fit no other one. */
  recordingSeconds: number
  editList: PostVideoEditList
}

/**
 * The edit list `changes` asks for, with the chapters, the Short's title and the title options of
 * the cut's `review`. Throws `INVALID_REQUEST` naming the field `video:cut` would refuse, or
 * `VIDEO_NO_REVIEW` when the cut has no review, or one no valid list can be made from.
 */
export function buildPostVideoEditList(
  review: PostVideoReviewRequest[`review`] | null,
  changes: PostVideoChanges,
): PostVideoEditList {
  if (review === null || !hasChaptersAndShort(review)) {
    throw new BlogVideoError(`VIDEO_NO_REVIEW`, `This cut has no review to change`)
  }
  const { cuts, short } = changes
  const total = review.recordingSeconds
  const refuse = (field: string, problem: string, code: string, rule?: number): never => {
    throw new BlogVideoError(`INVALID_REQUEST`, `${field} ${problem}`, {
      [field]: rule === undefined ? { code } : { code, values: { rule } },
    })
  }
  const checkRange = (field: string, { start, end }: TimeRange) => {
    if (!(start < end && end <= total)) refuse(field, `is outside the recording`, `outOfRange`)
  }

  cuts.forEach((cut, i) => {
    checkRange(`cuts[${i}]`, cut)
    if (i > 0 && cut.start < cuts[i - 1].end - POST_VIDEO_CUT_EPSILON) {
      refuse(`cuts[${i}]`, `starts before the cut before it ends`, `overlaps`)
    }
  })
  checkRange(`short`, short)
  const removed = [...review.cuts.filter((cut) => cut.reason === `silence`), ...cuts]
  if (keepRanges(removed, 0, total).length === 0) {
    refuse(`cuts`, `remove the whole video`, `nothingLeft`)
  }
  const seconds = totalSeconds(keepRanges(removed, short.start, short.end))
  if (seconds < POST_VIDEO_SHORT_MIN_SECONDS) {
    refuse(`short`, `is ${seconds} s after the cuts`, `min`, POST_VIDEO_SHORT_MIN_SECONDS)
  }
  if (seconds > POST_VIDEO_SHORT_MAX_SECONDS) {
    refuse(`short`, `is ${seconds} s after the cuts`, `max`, POST_VIDEO_SHORT_MAX_SECONDS)
  }

  const { chapters, titles } = review
  return {
    cuts,
    chapters,
    shorts: [{ start: short.start, end: short.end, title: review.shorts[0].title }],
    ...titles.length === POST_VIDEO_REVIEW_MAX_TITLES && titles.every(notBlank) ? { titles } : {},
  }
}

const notBlank = (text: string) => text.trim() !== ``

/** Whether `video:cut` takes the review's chapters and its one Short's title in an edit list. */
export function hasChaptersAndShort(
  { chapters, shorts, recordingSeconds }: PostVideoReviewRequest[`review`],
): boolean {
  return shorts.length === 1 && notBlank(shorts[0].title) && chapters[0]?.start === 0 &&
    chapters.every(({ start, title }, i) =>
      notBlank(title) && start < recordingSeconds && (i === 0 || start > chapters[i - 1].start)
    )
}
