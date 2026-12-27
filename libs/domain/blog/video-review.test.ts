import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { editCuts, reviewRows } from "./video-review.ts"

/** One word of `0.2` s each, from `from`, a `0.5` s step apart. */
const spoken = (text: string, from = 0) =>
  text.split(` `).map((word, i) => ({
    text: word,
    start: from + i / 2,
    end: from + i / 2 + 0.2,
  }))
const all = [{ start: 0, end: 100 }]
const rows = (
  words: ReturnType<typeof spoken>,
  keeps = all,
  cuts: Parameters<typeof reviewRows>[0][`cuts`] = [],
) =>
  // Each row's range in the recording has tests of its own below.
  reviewRows({ words, keeps, cuts }).map(({ source: _, ...row }) => {
    if (row.kept) return row
    const { cut: _cut, ...rest } = row
    return rest
  })
const texts = (list: ReturnType<typeof rows>) => list.map((row) => row.text)

describe("reviewRows", () => {
  it("ends a kept row at a sentence end, closing quotes and brackets included", () => {
    const words = spoken(`One. Two? (Three!) "Four…" 五。 «Six»؟ Seven`)
    expect(texts(rows(words))).toEqual([
      `One.`,
      `Two?`,
      `(Three!)`,
      `"Four…"`,
      `五。`,
      `«Six»؟`,
      `Seven`,
    ])
  })

  it("ends a kept row after 40 words with no sentence end", () => {
    const list = rows(spoken(Array(41).fill(`go`).join(` `)))
    expect(list.map((row) => row.text.split(` `).length)).toEqual([40, 1])
  })

  it("starts a new row where kept turns into removed in the middle of a sentence", () => {
    const list = rows(spoken(`we really went home.`), [
      { start: 0, end: 0.4 },
      { start: 1, end: 3 },
    ], [{ start: 0.4, end: 1, reason: `filler` }])
    expect(list).toEqual([
      { kept: true, text: `we`, start: 0 },
      { kept: false, text: `really`, start: 0.4, reason: `filler`, note: null },
      { kept: true, text: `went home.`, start: 0.4 },
    ])
  })

  it("keeps one cut's words in one row, over several sentences", () => {
    const list = rows(spoken(`No. Not this. Yes.`), [{ start: 1.4, end: 3 }], [
      { start: 0, end: 1.4, reason: `retake`, note: `Second try` },
    ])
    expect(list[0]).toEqual({
      kept: false,
      text: `No. Not this.`,
      start: 0,
      reason: `retake`,
      note: `Second try`,
    })
  })

  it("gives each of two cuts its own row, reason and note", () => {
    const list = rows(spoken(`um anyway`), [], [
      { start: 0, end: 0.4, reason: `filler`, note: `a` },
      { start: 0.4, end: 1, reason: `off-topic`, note: `b` },
    ])
    expect(list).toEqual([
      { kept: false, text: `um`, start: 0, reason: `filler`, note: `a` },
      { kept: false, text: `anyway`, start: 0, reason: `off-topic`, note: `b` },
    ])
  })

  it("names the edit list's cut for a word a silence holds too", () => {
    const cuts = [
      { start: 0, end: 2, reason: `silence` as const },
      { start: 0, end: 1, reason: `retake` as const },
    ]
    expect(rows(spoken(`again`), [], cuts)[0]).toMatchObject({ reason: `retake` })
    expect(rows(spoken(`again`, 0.6), [], cuts)[0]).toMatchObject({ reason: `retake` })
    expect(rows(spoken(`again`, 1.2), [], cuts)[0]).toMatchObject({ reason: `silence` })
  })

  it("names the nearest cut for a removed word inside none", () => {
    const cuts = [
      { start: 0, end: 1, reason: `filler` as const },
      { start: 3, end: 4, reason: `retake` as const },
    ]
    expect(rows(spoken(`near`, 1.2), [], cuts)[0]).toMatchObject({ reason: `filler` })
    expect(rows(spoken(`near`, 2.5), [], cuts)[0]).toMatchObject({ reason: `retake` })
    expect(rows(spoken(`before`, 0), [], [cuts[1]])[0]).toMatchObject({ reason: `retake` })
    expect(rows(spoken(`after`, 9), [], [cuts[0]])[0]).toMatchObject({ reason: `filler` })
  })

  it("names the longer cut for a word that a shorter one begun inside it holds too", () => {
    const cuts = [
      { start: 0, end: 4, reason: `retake` as const },
      { start: 1, end: 2, reason: `filler` as const },
    ]
    expect(rows(spoken(`again`, 1.4), [], cuts)[0]).toMatchObject({ reason: `retake` })
  })

  it("names the cut that ended last for a word nearer to it than to the next one", () => {
    const cuts = [
      { start: 0, end: 4, reason: `retake` as const },
      { start: 1, end: 2, reason: `filler` as const },
      { start: 8, end: 9, reason: `off-topic` as const },
    ]
    expect(rows(spoken(`near`, 5.4), [], cuts)[0]).toMatchObject({ reason: `retake` })
  })

  it("times a removed row at the join, where its passage was taken out of the cut", () => {
    const words = spoken(`Um. One. Er. No. Two. Bye.`)
    const list = rows(words, [{ start: 0.5, end: 1 }, { start: 2, end: 2.5 }], [
      { start: 0, end: 0.5, reason: `filler` },
      { start: 1, end: 1.5, reason: `filler` },
      { start: 1.5, end: 2, reason: `retake` },
      { start: 2.5, end: 3, reason: `off-topic` },
    ])
    expect(list.map((row) => [row.text, row.kept, row.start])).toEqual([
      [`Um.`, false, 0],
      [`One.`, true, 0],
      [`Er.`, false, 0.5],
      [`No.`, false, 0.5],
      [`Two.`, true, 0.5],
      [`Bye.`, false, 1],
    ])
  })

  it("gives no reason when the review names no cut", () => {
    expect(rows(spoken(`lost words`), [])).toEqual([
      { kept: false, text: `lost words`, start: 0, reason: null, note: null },
    ])
  })

  it("seeks to the kept range's start for a word that begins just before it", () => {
    const words = [{ text: `Early.`, start: 4.9, end: 5.5 }]
    const list = rows(words, [{ start: 0, end: 2 }, { start: 5, end: 8 }])
    expect(list).toEqual([{ kept: true, text: `Early.`, start: 2 }])
  })

  it("treats a word of no length like any other, the range's start in and its end out", () => {
    const words = [{ text: `in`, start: 1, end: 1 }, { text: `out`, start: 2, end: 2 }]
    expect(rows(words, [{ start: 1, end: 2 }])).toEqual([
      { kept: true, text: `in`, start: 0 },
      { kept: false, text: `out`, start: 1, reason: null, note: null },
    ])
  })

  it("reads lists sent out of order in recording order", () => {
    const words = spoken(`Drop. Keep. Later.`).reverse()
    const list = rows(words, [{ start: 1, end: 2 }, { start: 0.5, end: 1 }], [
      { start: 5, end: 6, reason: `retake` },
      { start: 0, end: 0.5, reason: `filler` },
    ])
    expect(list).toEqual([
      { kept: false, text: `Drop.`, start: 0, reason: `filler`, note: null },
      { kept: true, text: `Keep.`, start: 0 },
      { kept: true, text: `Later.`, start: 0.5 },
    ])
  })

  it("has no rows without words, and no row for a silence without any", () => {
    const silence = [{ start: 1, end: 2, reason: `silence` as const }]
    expect(rows([], all, silence)).toEqual([])
    expect(texts(rows(spoken(`Hi.`), all, silence))).toEqual([`Hi.`])
  })

  it("gives a kept row the pauses up to the next one, across the silences inside it", () => {
    const words = spoken(`One goes on. Two. Three.`, 1)
    const keeps = [{ start: 0.5, end: 1.3 }, { start: 1.4, end: 2.8 }, { start: 3, end: 5 }]
    expect(reviewRows({ words, keeps, cuts: [] }).map((row) => row.source)).toEqual([
      { start: 0.5, end: 2.5 },
      { start: 2.5, end: 2.8 },
      { start: 3, end: 5 },
    ])
  })

  it("gives a removed row its cut's range, and without a cut its words'", () => {
    const cuts = [{ start: 0.1, end: 0.9, reason: `retake` as const }]
    const [row] = reviewRows({ words: spoken(`Um. No.`), keeps: [], cuts })
    expect(row).toMatchObject({ source: { start: 0.1, end: 0.9 }, cut: cuts[0] })
    expect(reviewRows({ words: spoken(`Um. No.`), keeps: [], cuts: [] })[0])
      .toMatchObject({ source: { start: 0, end: 0.7 }, cut: null })
  })
})

describe("editCuts", () => {
  const cut = (start: number, end: number, reason: `retake` | `silence` = `retake`) => ({
    start,
    end,
    reason,
  })

  it("sorts the edit list's cuts and leaves the silences out", () => {
    expect(editCuts([cut(5, 6), cut(1, 2, `silence`), cut(0, 3)])).toEqual([cut(0, 3), cut(5, 6)])
  })

  it("gives what two cuts share to the one that ends later", () => {
    expect(editCuts([cut(0, 4), cut(3, 6), cut(4, 5)])).toEqual([cut(0, 3), cut(3, 6)])
    expect(editCuts([cut(0, 4), cut(0, 6)])).toEqual([cut(0, 6)])
  })
})
