import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  canToggle,
  countChanges,
  inShort,
  moveShort,
  nothingLeft,
  type PostVideoEdits,
  type PostVideoTranscript,
  removedRows,
  sameEdits,
  shortSeconds,
  toggleRow,
  videoTranscript,
} from "./video-changes.ts"
import { buildPostVideoEditList } from "./video-edit-list.ts"
import { BlogVideoError, type PostVideoReviewRequest } from "./videos.ts"

type Review = PostVideoReviewRequest[`review`]
type Reason = Review[`cuts`][number][`reason`]

const cut = (start: number, end: number, reason: Reason, note?: string) => ({
  start,
  end,
  reason,
  ...note && { note },
})

/**
 * 100 s in ten passages of 10 s. The editor took the retake at 20, a silence with a word at 50, a
 * filler without words at 34 and a silence at 65; the Short is 0 to 50, 38 s after them.
 */
const REVIEW: Review = {
  recordingSeconds: 100,
  words: Array.from({ length: 10 }, (_, i) => [
    { text: `Row`, start: i * 10, end: i * 10 + 1 },
    { text: `${i}.`, start: i * 10 + 8, end: i * 10 + 9 },
  ]).flat(),
  keeps: [
    { start: 0, end: 20 },
    { start: 30, end: 34 },
    { start: 36, end: 50 },
    { start: 60, end: 65 },
    { start: 66, end: 100 },
  ],
  cuts: [
    cut(20, 30, `retake`, `Again below.`),
    cut(34, 36, `filler`),
    cut(50, 60, `silence`),
    cut(65, 66, `silence`),
  ],
  chapters: [{ start: 0, title: `Start` }],
  shorts: [{ start: 0, end: 50, title: `The short` }],
  titles: [],
}
const EDITOR = REVIEW.cuts.slice(0, 2)
const open = (review: Partial<Review> = {}, request?: Partial<PostVideoEdits>) =>
  videoTranscript(
    { ...REVIEW, ...review },
    request
      ? {
        cuts: request.cuts ?? EDITOR,
        chapters: [],
        shorts: [{ ...(request.short ?? { start: 0, end: 50 }), title: `The short` }],
      }
      : null,
  )!
const gone = (of: PostVideoTranscript, edits: PostVideoEdits) =>
  removedRows(of.rows, edits).flatMap((removed, i) => removed ? [i] : [])
const toggle = (of: PostVideoTranscript, ...rows: number[]) =>
  rows.reduce((edits, row) => toggleRow(of, edits, row), of.saved)

describe("videoTranscript", () => {
  it("starts from the cut on screen, or from the open request", () => {
    const fresh = open()
    expect(fresh.saved).toEqual({ cuts: EDITOR, short: { start: 0, end: 50 } })
    expect(gone(fresh, fresh.saved)).toEqual([2, 5])
    const asked = open({}, { cuts: [cut(0, 10, `off-topic`)], short: { start: 10, end: 60 } })
    expect(asked.saved).toEqual({
      cuts: [cut(0, 10, `off-topic`)],
      short: { start: 10, end: 60 },
    })
    expect(asked.current).toEqual(fresh.current)
    expect(gone(asked, asked.saved)).toEqual([0, 5])
  })

  it("has none when the review could make no request", () => {
    expect(videoTranscript(null, null)).toBe(null)
    expect(videoTranscript({ ...REVIEW, shorts: [] }, null)).toBe(null)
    expect(videoTranscript({ ...REVIEW, chapters: [] }, null)).toBe(null)
  })
})

describe("toggleRow", () => {
  it("removes a kept row whole, around a cut already in it, and undoes it", () => {
    const of = open()
    const removed = toggle(of, 3)
    expect(removed.cuts).toEqual([
      EDITOR[0],
      cut(30, 34, `off-topic`),
      cut(34, 36, `filler`),
      cut(36, 40, `off-topic`),
    ])
    expect(toggleRow(of, removed, 3)).toEqual(of.saved)
  })

  it("restores a removed row, and undoing it puts back the reason and the note", () => {
    const of = open()
    const restored = toggle(of, 2)
    expect(restored.cuts).toEqual([EDITOR[1]])
    expect(gone(of, restored)).toEqual([5])
    expect(toggleRow(of, restored, 2)).toEqual(of.saved)
  })

  it("restores a row the request removed as it is in the cut on screen", () => {
    const first = open()
    const asked = open({}, toggle(first, 3))
    const restored = toggle(asked, 3)
    expect(sameEdits(restored, asked.current)).toBe(true)
    expect(toggleRow(asked, restored, 3)).toEqual(asked.saved)
  })

  it("leaves a requested cut that matches no row alone when another row changes", () => {
    const odd = cut(41.5, 43, `filler`, `By hand`)
    const asked = open({}, { cuts: [...EDITOR, odd] })
    expect(toggle(asked, 0).cuts).toEqual([cut(0, 10, `off-topic`), ...EDITOR, odd])
    // Removing the row the cut is in, and undoing that, keeps it too.
    expect(toggle(asked, 4, 4)).toEqual(asked.saved)
  })

  it("splits a requested cut over several rows when one of them comes back", () => {
    const asked = open({}, { cuts: [cut(0, 20, `retake`, `Both`)] })
    expect(toggle(asked, 1).cuts).toEqual([cut(0, 10, `retake`, `Both`)])
    expect(sameEdits(toggle(asked, 1, 1), asked.saved)).toBe(true)
  })

  it("restores the rows that share one cut together", () => {
    const words = [`One.`, `Kept.`, `Two.`].map((text, i) => ({
      text,
      start: 20 + i * 3,
      end: 21 + i * 3,
    }))
    const of = open({ words, keeps: [{ start: 22, end: 25 }, { start: 30, end: 100 }] })
    expect(of.rows.map((row) => row.kept)).toEqual([false, true, false])
    expect(gone(of, of.saved)).toEqual([0, 1, 2])
    expect(gone(of, toggle(of, 0))).toEqual([])
  })

  it("restores one of two cuts that overlap, each up to where the other takes over", () => {
    const of = open({
      cuts: [cut(20, 34, `retake`), cut(30, 40, `off-topic`)],
      keeps: [{ start: 0, end: 20 }, { start: 40, end: 100 }],
    })
    expect(gone(of, of.saved)).toEqual([2, 3])
    expect(toggle(of, 2).cuts).toEqual([cut(30, 40, `off-topic`)])
    expect(toggle(of, 3).cuts).toEqual([cut(20, 30, `retake`)])
  })

  it("does not offer a silence, or a passage no cut names", () => {
    expect(open().rows.map(canToggle).indexOf(false)).toBe(5)
    const lost = open({ cuts: [] }).rows.find((row) => !row.kept)!
    expect(canToggle(lost)).toBe(false)
  })
})

describe("moveShort", () => {
  it("starts at the row's start and ends at the row's end", () => {
    const of = open()
    expect(moveShort(of, of.saved, 1, `start`).short).toEqual({ start: 10, end: 50 })
    expect(moveShort(of, of.saved, 8, `end`).short).toEqual({ start: 0, end: 90 })
  })

  it("moves the end to the first row that leaves 30 s when it starts after the end", () => {
    const of = open({ shorts: [{ start: 0, end: 30, title: `Short` }] })
    // 30 to 60 has 18 s after the filler and the silence, to 80 it has 37.
    const moved = moveShort(of, of.saved, 3, `start`)
    expect(moved.short).toEqual({ start: 30, end: 80 })
    expect(shortSeconds(of, moved)).toBe(37)
    expect(moveShort(of, of.saved, 7, `start`).short).toEqual({ start: 70, end: 100 })
    expect(moveShort(of, of.saved, 9, `start`).short).toEqual({ start: 90, end: 100 })
  })

  it("moves the start back to the first row that leaves 30 s when it ends before the start", () => {
    const of = open({ shorts: [{ start: 60, end: 100, title: `Short` }] })
    expect(moveShort(of, of.saved, 4, `end`).short).toEqual({ start: 0, end: 50 })
    expect(moveShort(of, of.saved, 1, `end`).short).toEqual({ start: 0, end: 20 })
    const long = open({ cuts: [], shorts: [{ start: 60, end: 100, title: `Short` }] })
    expect(moveShort(long, long.saved, 4, `end`).short).toEqual({ start: 20, end: 50 })
  })

  it("counts a row as in the Short by the middle of its range", () => {
    const of = open({ shorts: [{ start: 4, end: 44, title: `Short` }] })
    expect(of.rows.flatMap((row, i) => inShort(row, of.saved) ? [i] : [])).toEqual([0, 1, 2, 3])
  })
})

describe("shortSeconds", () => {
  it("rounds away from a limit it breaks, else to the nearest second", () => {
    const of = open({ cuts: [] })
    const seconds = (end: number) => shortSeconds(of, { cuts: [], short: { start: 0, end } })
    expect([29.7, 30, 41.4, 55, 55.2].map(seconds)).toEqual([29, 30, 41, 55, 56])
  })
})

it("counts the rows that differ and the Short", () => {
  const of = open()
  const edits = moveShort(of, toggle(of, 0, 2), 1, `start`)
  expect(countChanges(of.rows, edits, of.saved)).toBe(3)
  expect(countChanges(of.rows, of.saved, of.saved)).toBe(0)
})

it("says when nothing is left", () => {
  const of = open()
  expect(nothingLeft(of, toggle(of, 0, 1, 3, 4, 6, 7, 8))).toBe(false)
  expect(nothingLeft(of, toggle(of, 0, 1, 3, 4, 6, 7, 8, 9))).toBe(true)
})

it("makes only lists the server takes, and undoing every change gives the saved one back", () => {
  // A fixed sequence of numbers, so a failure repeats.
  let seed = 7
  const next = (below: number) => (seed = seed * 48271 % 2147483647) % below
  const overlapping = {
    cuts: [cut(18, 27, `retake`), cut(25, 30, `filler`), ...REVIEW.cuts.slice(1)],
    keeps: [{ start: 0, end: 18 }, ...REVIEW.keeps.slice(1)],
  }
  const requests = [
    undefined,
    { cuts: [cut(3, 24, `retake`), cut(41.5, 43, `filler`), cut(88, 100, `off-topic`)] },
  ]
  for (const review of [{}, overlapping]) {
    for (const request of requests) {
      const of = open(review, request)
      for (let round = 0; round < 50; round++) {
        const odd = new Set<number>()
        let edits = of.saved
        for (let step = 0; step < 12; step++) {
          const row = next(of.rows.length)
          if (!canToggle(of.rows[row])) continue
          edits = toggleRow(of, edits, row)
          if (!odd.delete(row)) odd.add(row)
          try {
            buildPostVideoEditList({ ...REVIEW, ...review }, { cutVersion: 1, ...edits })
          } catch (error) {
            if (!(error instanceof BlogVideoError)) throw error
            const [[field, { code }]] = Object.entries(error.fields!) as [
              string,
              { code: string },
            ][]
            expect([`short min`, `short max`, `cuts nothingLeft`]).toContain(`${field} ${code}`)
          }
        }
        for (const row of odd) edits = toggleRow(of, edits, row)
        expect(sameEdits(edits, of.saved)).toBe(true)
      }
    }
  }
})

it("answers for thousands of rows and cuts at once", () => {
  const words = Array.from({ length: 4000 }, (_, i) => ({ text: `Hi.`, start: i, end: i + 0.5 }))
  const cuts = words.filter((_, i) => i % 2).map(({ start }) => cut(start, start + 1, `filler`))
  const keeps = words.filter((_, i) => i % 2 === 0).map(({ start }) => ({ start, end: start + 1 }))
  const of = open({ recordingSeconds: 4000, words, cuts, keeps })
  const before = performance.now()
  for (let i = 0; i < 10; i++) removedRows(of.rows, toggleRow(of, of.saved, i))
  // A scan per row would take 80 million steps, seconds of work.
  expect(performance.now() - before).toBeLessThan(1000)
})
