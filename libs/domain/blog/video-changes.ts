/**
 * The changes an operator makes to a cut on its transcript, before asking for them: which rows go
 * and which come back, and the Short's passage. Every time is in recording seconds. What comes out
 * is what `buildPostVideoEditList` checks, so a list it would refuse for its shape cannot be made.
 */
import {
  hasChaptersAndShort,
  keepRanges,
  mergeRanges,
  POST_VIDEO_CUT_EPSILON,
  POST_VIDEO_SHORT_MAX_SECONDS,
  POST_VIDEO_SHORT_MIN_SECONDS,
  type PostVideoChanges,
  type PostVideoEditList,
  totalSeconds,
} from "./video-edit-list.ts"
import { editCuts, ms, type ReviewRow, reviewRows, type TimeRange } from "./video-review.ts"
import type { PostVideoReviewRequest } from "./videos.ts"

/** The cuts besides the silences, sorted and apart, and the Short's passage. */
export type PostVideoEdits = Pick<PostVideoChanges, `cuts` | `short`>

/** A cut's transcript and the two states its edits are compared with. */
export interface PostVideoTranscript {
  rows: ReviewRow[]
  /** What was removed from the cut on screen. */
  current: PostVideoEdits
  /** What was last saved: the open request, else `current`. */
  saved: PostVideoEdits
  silences: TimeRange[]
  recordingSeconds: number
}

/** The transcript to edit, or `null` when no request can be made from the review. */
export function videoTranscript(
  review: PostVideoReviewRequest[`review`] | null,
  requested: PostVideoEditList | null,
): PostVideoTranscript | null {
  if (!review || !hasChaptersAndShort(review)) return null
  const passage = ({ start, end }: TimeRange) => ({ start, end })
  const current = { cuts: editCuts(review.cuts), short: passage(review.shorts[0]) }
  return {
    rows: reviewRows(review),
    current,
    saved: requested ? { cuts: requested.cuts, short: passage(requested.shorts[0]) } : current,
    silences: review.cuts.filter((cut) => cut.reason === `silence`),
    recordingSeconds: review.recordingSeconds,
  }
}

const close = (a: number, b: number) => Math.abs(a - b) <= POST_VIDEO_CUT_EPSILON
const sameRange = (a: TimeRange, b: TimeRange) => close(a.start, b.start) && close(a.end, b.end)

/** Whether `a` and `b` remove the same seconds and have the same Short. */
export function sameEdits(a: PostVideoEdits, b: PostVideoEdits): boolean {
  const [one, other] = [mergeRanges(a.cuts), mergeRanges(b.cuts)]
  return sameRange(a.short, b.short) && one.length === other.length &&
    one.every((range, i) => sameRange(range, other[i]))
}

/** Whether the operator can remove and restore `row`: `video:cut` always removes a silence. */
export const canToggle = (row: ReviewRow): boolean =>
  row.kept || (row.cut !== null && row.reason !== `silence`)

/** Says of a row whether `edits` leave it out: a cut covers its whole range. */
function removedIn({ cuts }: PostVideoEdits): (row: ReviewRow) => boolean {
  const merged = mergeRanges(cuts)
  return (row) => {
    if (!canToggle(row)) return true
    // The last cut begun by the row's start, by halves: there can be thousands of both.
    let [low, high] = [0, merged.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (merged[middle].start <= row.source.start + POST_VIDEO_CUT_EPSILON) low = middle + 1
      else high = middle
    }
    return low > 0 && merged[low - 1].end >= row.source.end - POST_VIDEO_CUT_EPSILON
  }
}

/** Which rows `edits` leave out, in the rows' order. */
export const removedRows = (rows: ReviewRow[], edits: PostVideoEdits): boolean[] =>
  rows.map(removedIn(edits))

/** The parts of `cuts` in `range`, with their reasons and notes. */
const inside = (cuts: PostVideoEdits[`cuts`], range: TimeRange) =>
  cuts.map((cut) => ({
    ...cut,
    start: Math.max(cut.start, range.start),
    end: Math.min(cut.end, range.end),
  })).filter((cut) => cut.end - cut.start > POST_VIDEO_CUT_EPSILON)

/**
 * Removes the row `index`, or puts it back. A row that returns to how it was saved, or to how it is
 * in the cut on screen, takes its cuts from there, so undoing a change leaves nothing behind.
 */
export function toggleRow(
  { rows, current, saved }: PostVideoTranscript,
  edits: PostVideoEdits,
  index: number,
): PostVideoEdits {
  const row = rows[index]
  const { source } = row
  const remove = !removedIn(edits)(row)
  const from = [saved, current].find((one) => removedIn(one)(row) === remove)
  const now = from ? inside(from.cuts, source) : remove
    ? [
      ...inside(edits.cuts, source),
      ...keepRanges(edits.cuts, source.start, source.end)
        .map((range) => ({ ...range, reason: `off-topic` as const })),
    ]
    : []
  const cuts = [
    ...inside(edits.cuts, { start: 0, end: source.start }),
    ...now.sort((a, b) => a.start - b.start),
    ...inside(edits.cuts, { start: source.end, end: Infinity }),
  ]
  return { ...edits, cuts }
}

/** Whether the row is part of the Short: the middle of its range is. */
export const inShort = ({ source }: ReviewRow, { short }: PostVideoEdits): boolean => {
  const middle = (source.start + source.end) / 2
  return short.start <= middle && middle < short.end
}

/**
 * Starts or ends the Short at the row `index`. When that leaves no passage, the other end moves to
 * the nearest row that leaves the shortest Short allowed, else as far as the rows go.
 */
export function moveShort(
  { rows, silences }: PostVideoTranscript,
  edits: PostVideoEdits,
  index: number,
  edge: `start` | `end`,
): PostVideoEdits {
  const removed = [...silences, ...edits.cuts]
  let { start, end } = edits.short
  if (edge === `start`) {
    start = rows[index].source.start
    if (start >= end) {
      const last = rows[rows.length - 1].source.end
      const enough = secondsIn(keepRanges(removed, start, last))
      end = rows.slice(index).find((row) => row.source.end >= enough)?.source.end ?? last
    }
  } else {
    end = rows[index].source.end
    if (end <= start) {
      const first = rows[0].source.start
      const kept = keepRanges(removed, first, end)
        .map((range) => ({ start: -range.end, end: -range.start })).reverse()
      const enough = -secondsIn(kept)
      start = rows.slice(0, index + 1).findLast((row) => row.source.start <= enough)
        ?.source.start ?? first
    }
  }
  return { ...edits, short: { start, end } }
}

/** When the shortest Short allowed has played, from the start of `keeps`; `Infinity` for never. */
function secondsIn(keeps: TimeRange[]): number {
  let left = POST_VIDEO_SHORT_MIN_SECONDS
  for (const { start, end } of keeps) {
    if (ms(end - start) >= ms(left)) return ms(start + left)
    left -= end - start
  }
  return Infinity
}

/**
 * How long the Short is after the silences and the cuts, in whole seconds. A length outside the
 * limits is rounded away from them, so it never reads as one that is allowed.
 */
export function shortSeconds({ silences }: PostVideoTranscript, edits: PostVideoEdits): number {
  const { start, end } = edits.short
  const seconds = totalSeconds(keepRanges([...silences, ...edits.cuts], start, end))
  if (seconds < POST_VIDEO_SHORT_MIN_SECONDS) return Math.floor(seconds)
  return seconds > POST_VIDEO_SHORT_MAX_SECONDS ? Math.ceil(seconds) : Math.round(seconds)
}

/** Whether `edits` remove the whole video. */
export const nothingLeft = (
  { silences, recordingSeconds }: PostVideoTranscript,
  { cuts }: PostVideoEdits,
): boolean => keepRanges([...silences, ...cuts], 0, recordingSeconds).length === 0

/** How many rows differ between `a` and `b`, plus one when the Short does. */
export function countChanges(rows: ReviewRow[], a: PostVideoEdits, b: PostVideoEdits): number {
  const other = removedRows(rows, b)
  return removedRows(rows, a).filter((removed, i) => removed !== other[i]).length +
    Number(!sameRange(a.short, b.short))
}
