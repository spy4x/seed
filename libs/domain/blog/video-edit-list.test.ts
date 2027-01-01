import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  buildPostVideoEditList,
  parsePostVideoChanges,
  type PostVideoChanges,
} from "./video-edit-list.ts"
import { BlogVideoError, type PostVideoReviewRequest } from "./videos.ts"

type Review = PostVideoReviewRequest[`review`]

/** A 100 s recording: a silence of 2 s inside the Short, one filler cut, two chapters. */
const REVIEW: Review = {
  recordingSeconds: 100,
  words: [{ start: 0, end: 1, text: `Hello` }],
  keeps: [{ start: 0, end: 5 }, { start: 6, end: 30 }, { start: 32, end: 100 }],
  cuts: [
    { start: 5, end: 6, reason: `filler`, note: `um` },
    { start: 30, end: 32, reason: `silence` },
  ],
  chapters: [{ start: 0, title: `Start` }, { start: 50, title: `Middle` }],
  shorts: [{ start: 20, end: 60, title: `The short` }],
  titles: [`One`, `Two`, `Three`],
}
const cut = (start: number, end: number, reason: `filler` | `silence` = `filler`) => ({
  start,
  end,
  reason,
})
const CHANGES: PostVideoChanges = {
  cutVersion: 1,
  cuts: [cut(5, 6)],
  short: { start: 20, end: 60 },
}

/** What a body gives: the edit list, or the refusal's code with its field errors. */
function outcome(review: Partial<Review>, body: Record<string, unknown>) {
  try {
    return buildPostVideoEditList(
      { ...REVIEW, ...review },
      parsePostVideoChanges({ ...CHANGES, ...body }),
    )
  } catch (error) {
    if (!(error instanceof BlogVideoError)) throw error
    return error.code === `INVALID_REQUEST` ? { invalid: error.fields } : { refused: error.code }
  }
}

const LIST = {
  cuts: [cut(5, 6)],
  chapters: REVIEW.chapters,
  shorts: [{ start: 20, end: 60, title: `The short` }],
  titles: REVIEW.titles,
}
const invalid = (field: string, code: string, rule?: number) => ({
  invalid: { [field]: rule === undefined ? { code } : { code, values: { rule } } },
})
const short = (start: number, end: number) => ({ short: { start, end } })
const shorts = (start: number, end: number) => ({
  ...LIST,
  shorts: [{ start, end, title: `The short` }],
})
/** `count` cuts of 10 ms, 20 ms apart, all before the Short's start at 60 s. */
const many = (count: number) => ({
  cuts: Array.from({ length: count }, (_, i) => cut(i * 0.02, i * 0.02 + 0.01)),
  ...short(60, 100),
})
const noReview = { refused: `VIDEO_NO_REVIEW` }

describe(`the edit list of a requested change`, () => {
  const rows: [string, Partial<Review>, Record<string, unknown>, unknown][] = [
    [`the review's own cuts give the whole list`, {}, {}, LIST],
    [`a restored passage leaves the list`, {}, { cuts: [] }, { ...LIST, cuts: [] }],
    [
      `an added cut keeps its note`,
      {},
      { cuts: [cut(5, 6), { ...cut(70, 71), note: `Said twice` }] },
      { ...LIST, cuts: [cut(5, 6), { ...cut(70, 71), note: `Said twice` }] },
    ],
    [`cuts out of order`, {}, { cuts: [cut(8, 9), cut(5, 6)] }, invalid(`cuts[1]`, `overlaps`)],
    [`overlapping cuts`, {}, { cuts: [cut(5, 7), cut(6.5, 8)] }, invalid(`cuts[1]`, `overlaps`)],
    [`cuts 2 ms over each other`, {}, {
      cuts: [cut(5, 7), cut(6.998, 8)],
    }, invalid(`cuts[1]`, `overlaps`)],
    [`cuts that touch`, {}, { cuts: [cut(5, 7), cut(7, 8)] }, {
      ...LIST,
      cuts: [cut(5, 7), cut(7, 8)],
    }],
    [`cuts half a millisecond over each other`, {}, { cuts: [cut(5, 7), cut(6.9995, 8)] }, {
      ...LIST,
      cuts: [cut(5, 7), cut(6.9995, 8)],
    }],
    [`a cut to the end`, {}, { cuts: [cut(90, 100)] }, { ...LIST, cuts: [cut(90, 100)] }],
    [`a cut past the end`, {}, { cuts: [cut(90, 100.1)] }, invalid(`cuts[0]`, `outOfRange`)],
    [`a cut of no length`, {}, { cuts: [cut(5, 5)] }, invalid(`cuts[0]`, `outOfRange`)],
    [`a Short past the end`, {}, short(60, 100.1), invalid(`short`, `outOfRange`)],
    [`a Short that ends before it starts`, {}, short(60, 20), invalid(`short`, `outOfRange`)],
    [`a Short of 29.9 s`, {}, short(60, 89.9), invalid(`short`, `min`, 30)],
    [`a Short of 30 s`, {}, short(60, 90), shorts(60, 90)],
    [`a Short of 55 s`, {}, short(40, 95), shorts(40, 95)],
    [`a Short of 55.1 s`, {}, short(40, 95.1), invalid(`short`, `max`, 55)],
    [`a Short of 57 s with a silence of 2 s in it`, {}, short(20, 77), shorts(20, 77)],
    [`a Short of 31 s with a silence of 2 s in it`, {}, short(20, 51), invalid(`short`, `min`, 30)],
    [`a Short the requested cuts make too short`, {}, {
      cuts: [cut(40, 49)],
    }, invalid(`short`, `min`, 30)],
    [`everything cut with the silences`, {}, {
      cuts: [cut(0, 30), cut(32, 100)],
    }, invalid(`cuts`, `nothingLeft`)],
    [`a review without a Short`, { shorts: [] }, {}, noReview],
    [`a review with two Shorts`, { shorts: [REVIEW.shorts[0], REVIEW.shorts[0]] }, {}, noReview],
    [
      `a review whose Short has a blank title`,
      {
        shorts: [{ start: 20, end: 60, title: ` ` }],
      },
      {},
      noReview,
    ],
    [`a review without chapters`, { chapters: [] }, {}, noReview],
    [`a first chapter after 0`, { chapters: [{ start: 1, title: `Late` }] }, {}, noReview],
    [
      `chapters out of order`,
      {
        chapters: [...REVIEW.chapters, { start: 40, title: `Back` }],
      },
      {},
      noReview,
    ],
    [
      `a chapter at the recording's end`,
      {
        chapters: [...REVIEW.chapters, { start: 100, title: `End` }],
      },
      {},
      noReview,
    ],
    [`a chapter with a blank title`, { chapters: [{ start: 0, title: ` ` }] }, {}, noReview],
    [`two title options are left out`, { titles: [`One`, `Two`] }, {}, {
      cuts: LIST.cuts,
      chapters: LIST.chapters,
      shorts: LIST.shorts,
    }],
    [`three title options with a blank one are left out`, { titles: [`One`, ` `, `Three`] }, {}, {
      cuts: LIST.cuts,
      chapters: LIST.chapters,
      shorts: LIST.shorts,
    }],
    [`2000 cuts`, {}, many(2000), { ...shorts(60, 100), cuts: many(2000).cuts }],
    [`2001 cuts`, {}, many(2001), invalid(`cuts`, `maxLength`, 2000)],
    [`a note with an unsafe character`, {}, {
      cuts: [{ ...cut(5, 6), note: `a\u202eb` }],
    }, invalid(`cuts[0].note`, `unsafeCharacters`)],
  ]
  for (const [name, review, body, expected] of rows) {
    it(name, () => expect(outcome(review, body)).toEqual(expected))
  }

  it(`refuses a cut without a review with VIDEO_NO_REVIEW`, () => {
    expect(() => buildPostVideoEditList(null, CHANGES)).toThrow(`no review`)
  })
})

describe(`the body of a requested change`, () => {
  const bodies: [string, Record<string, unknown>][] = [
    [`an unknown key`, { extra: 1 }],
    [`an unknown key on a cut`, { cuts: [{ ...cut(5, 6), extra: 1 }] }],
    [`a title on the Short`, { short: { start: 20, end: 60, title: `Mine` } }],
    [`a reason not in the list`, { cuts: [{ start: 5, end: 6, reason: `boring` }] }],
    [`a note over 500 characters`, { cuts: [{ ...cut(5, 6), note: `a`.repeat(501) }] }],
    [`a negative start`, { cuts: [cut(-1, 6)] }],
    [`a cut number over INT4`, { cutVersion: 2147483648 }],
  ]
  for (const [name, body] of bodies) {
    it(`refuses ${name}`, () => {
      expect(outcome({}, body)).toEqual({ invalid: expect.anything() })
    })
  }
})
