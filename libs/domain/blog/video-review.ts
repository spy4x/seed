/**
 * A cut's review as the operator reads it, and the time mapping between a recording and its cut,
 * which `deno task video:cut` uses too.
 */
import type { PostVideoCutReason, PostVideoReviewRequest } from "./videos.ts"

/** A time range in seconds. */
export interface TimeRange {
  start: number
  end: number
}

/** Rounds seconds to whole milliseconds. */
export const ms = (seconds: number): number => Math.round(seconds * 1000) / 1000

/** A word is in the cut when this moment of it is inside a kept range, start in, end out. */
export const wordMiddle = (word: TimeRange): number => (word.start + word.end) / 2

/** Maps a source time to the cut timeline, or the next kept moment when it was cut. */
export function toCutTime(t: number, keeps: TimeRange[]): number {
  let out = 0
  for (const k of keeps) {
    if (t < k.start) return ms(out)
    if (t <= k.end) return ms(out + (t - k.start))
    out += k.end - k.start
  }
  return ms(out)
}

/**
 * One row of the transcript: a kept sentence, or a removed passage and why it went. `source` is its
 * range in the recording, in seconds: a kept one's holds the pauses up to the next row, a removed
 * one's is its cut's.
 */
export type ReviewRow =
  | {
    kept: true
    text: string
    /** Where the sentence starts in the cut, in seconds. */
    start: number
    source: TimeRange
  }
  | {
    kept: false
    text: string
    /** The join: the time in the cut where the passage was taken out, in seconds. */
    start: number
    reason: PostVideoCutReason | null
    note: string | null
    source: TimeRange
    /** The cut that took it, or `null` when the review names none. */
    cut: Cut | null
  }

type Review = NonNullable<PostVideoReviewRequest[`review`]>
type Cut = Review[`cuts`][number]

const SENTENCE_END = /[.?!…。！？؟][\p{Pe}\p{Pf}"'“]*\s*$/u
/** A kept row ends here when its words have no sentence end. */
const MAX_ROW_WORDS = 40

/**
 * The review as rows in recording order. A kept row is one sentence; a removed row is the words one
 * cut took. The server checks the order of no list, so this sorts its own copies, then walks each
 * once: the cost stays linear at the limits.
 */
export function reviewRows(review: Pick<Review, `words` | `keeps` | `cuts`>): ReviewRow[] {
  const words = [...review.words].sort((a, b) => wordMiddle(a) - wordMiddle(b))
  const keeps = [...review.keeps].sort((a, b) => a.start - b.start)
  const cutAt = cutFinder([...editCuts(review.cuts), ...review.cuts.filter(isSilence)])
  const rows: ReviewRow[] = []
  let k = 0
  /** How long the keeps before `keeps[k]` are: where it starts in the cut. */
  let before = 0
  let open: { cut: Cut | null | undefined; words: number } | null = null
  /** The kept row read last, and the keep its last word is in. */
  let kept: { row: ReviewRow; k: number } | null = null
  for (const word of words) {
    const middle = wordMiddle(word)
    for (; k < keeps.length && keeps[k].end <= middle; k++) before += keeps[k].end - keeps[k].start
    // `undefined` for a kept word; `null` for a removed one when the review names no cut.
    const cut = k < keeps.length && keeps[k].start <= middle ? undefined : cutAt(middle)
    const row = rows.at(-1)
    if (
      row && open && open.cut === cut &&
      !(row.kept && (open.words === MAX_ROW_WORDS || SENTENCE_END.test(row.text)))
    ) {
      row.text += ` ${word.text}`
      open.words++
      if (row.kept) {
        row.source.end = ms(keeps[k].end)
        kept = { row, k }
      } else if (!cut) row.source.end = ms(word.end)
      continue
    }
    open = { cut, words: 1 }
    if (cut === undefined) {
      const source = { start: ms(keeps[k].start), end: ms(keeps[k].end) }
      // The keep's rows share it: one ends where the next one's first word starts.
      if (kept?.k === k) source.start = kept.row.source.end = ms(word.start)
      // The keeps before this one are summed already, so a long review is not walked per row.
      const start = ms(before + toCutTime(word.start, [keeps[k]]))
      kept = { row: { kept: true, text: word.text, start, source }, k }
      rows.push(kept.row)
    } else {
      const { start, end } = cut ?? word
      rows.push({
        kept: false,
        text: word.text,
        start: ms(before),
        reason: cut?.reason ?? null,
        note: cut?.note ?? null,
        source: { start: ms(start), end: ms(end) },
        cut,
      })
    }
  }
  return rows
}

const isSilence = (cut: Cut) => cut.reason === `silence`

/**
 * The cuts of the edit list among `cuts`, in order. A review's may overlap, and an edit list's may
 * not: the one that ends later takes what two share.
 */
export function editCuts(cuts: Cut[]): Cut[] {
  const list: Cut[] = []
  for (const cut of cuts.filter((one) => !isSilence(one)).sort((a, b) => a.start - b.start)) {
    const last = list.at(-1)
    if (last && cut.end <= last.end) continue
    if (last && cut.start <= last.start) list.pop()
    else if (last && cut.start < last.end) last.end = cut.start
    list.push({ ...cut })
  }
  return list
}

/**
 * The cut that took the moment `at`: one that holds it, an edit-list cut before a silence, else the
 * nearest one. `at` must never go back between calls.
 */
function cutFinder(cuts: Cut[]): (at: number) => Cut | null {
  const silence = (cut: Cut) => Number(isSilence(cut))
  const sorted = [...cuts].sort((a, b) => a.start - b.start || silence(a) - silence(b))
  /** Of the cuts begun so far, the edit-list one and the one of any reason that end last. */
  let edit: Cut | null = null
  let last: Cut | null = null
  let next = 0
  return (at) => {
    for (; next < sorted.length && sorted[next].start <= at; next++) {
      const cut = sorted[next]
      if (!silence(cut) && (!edit || cut.end > edit.end)) edit = cut
      if (!last || cut.end > last.end || (cut.end === last.end && silence(cut) < silence(last))) {
        last = cut
      }
    }
    if (edit && edit.end >= at) return edit
    const ahead: Cut | null = sorted[next] ?? null
    if (!last || !ahead) return last ?? ahead
    const gap = Math.max(at - last.end, 0) - (ahead.start - at)
    return gap < 0 || (gap === 0 && silence(last) <= silence(ahead)) ? last : ahead
  }
}
