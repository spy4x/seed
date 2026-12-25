import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { reviewRows } from "./video-review.ts"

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
) => reviewRows({ words, keeps, cuts })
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
      { kept: false, text: `really`, reason: `filler`, note: null },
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
      { kept: false, text: `um`, reason: `filler`, note: `a` },
      { kept: false, text: `anyway`, reason: `off-topic`, note: `b` },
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

  it("gives no reason when the review names no cut", () => {
    expect(rows(spoken(`lost words`), [])).toEqual([
      { kept: false, text: `lost words`, reason: null, note: null },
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
      { kept: false, text: `out`, reason: null, note: null },
    ])
  })

  it("reads lists sent out of order in recording order", () => {
    const words = spoken(`Drop. Keep. Later.`).reverse()
    const list = rows(words, [{ start: 1, end: 2 }, { start: 0.5, end: 1 }], [
      { start: 5, end: 6, reason: `retake` },
      { start: 0, end: 0.5, reason: `filler` },
    ])
    expect(list).toEqual([
      { kept: false, text: `Drop.`, reason: `filler`, note: null },
      { kept: true, text: `Keep.`, start: 0 },
      { kept: true, text: `Later.`, start: 0.5 },
    ])
  })

  it("has no rows without words, and no row for a silence without any", () => {
    const silence = [{ start: 1, end: 2, reason: `silence` as const }]
    expect(rows([], all, silence)).toEqual([])
    expect(texts(rows(spoken(`Hi.`), all, silence))).toEqual([`Hi.`])
  })
})
