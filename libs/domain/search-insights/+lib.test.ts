import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type } from "arktype"
import {
  foldSearchQuery,
  SEARCH_COUNT_RETENTION_DAYS,
  SEARCH_INSIGHTS_DEFAULT_PERIOD,
  SEARCH_INSIGHTS_PERIODS,
  SEARCH_INSIGHTS_ROW_LIMIT,
  SEARCH_QUERY_MAX_LENGTH,
  searchEventSchema,
  searchInsightsPeriod,
} from "./+lib.ts"

describe("foldSearchQuery", () => {
  const cases: [name: string, input: string, expected: string | null][] = [
    ["empty", ``, null],
    ["whitespace only", `   \t `, null],
    ["two characters", `ab`, null],
    ["two characters between spaces", `  ab  `, null],
    ["three characters", `abc`, `abc`],
    ["mixed case", `Invoice`, `invoice`],
    ["accents", `  Café   Crème `, `cafe creme`],
    ["inner whitespace collapsed", `new \n\t group`, `new group`],
    ["more than 64 characters, cut", `a`.repeat(70), `a`.repeat(SEARCH_QUERY_MAX_LENGTH)],
    ["a cut that ends in a space loses it", `${`a`.repeat(63)} b`, `a`.repeat(63)],
    ["an e-mail address", `a@b.co`, null],
    ["an e-mail address in a longer query", `mail Ann@Example.com now`, null],
    ["an e-mail address past the cut", `${`a `.repeat(40)}ann@example.com`, null],
    ["text that names no address", `name at example.com`, `name at example.com`],
    ["an at sign with nothing after it", `team @ `, `team @`],
    ["a phone number", `+1 (555) 010-2030`, null],
    ["a phone number with dots", `555.010.2030`, null],
    ["six digits", `123456`, null],
    ["a full-width at sign", `ann＠example.com`, null],
    ["a small at sign", `ann﹫example.com`, null],
    ["full-width digits", `０９０１２３４５６７`, null],
    ["Arabic-Indic digits", `٠١٢٣٤٥٦٧`, null],
    ["a null character", `abc\u0000def`, null],
    ["five digits", `12345`, `12345`],
    ["seven digits inside text", `order 1234567`, null],
    ["six digits next to letters", `id123456x`, null],
    ["digits split by a space, all of them a phone-like seven or more", `12345 6789`, null],
    ["short numbers inside text", `chapter 12 page 345`, `chapter 12 page 345`],
  ]
  for (const [name, input, expected] of cases) {
    it(`${name}: ${JSON.stringify(input.slice(0, 20))} gives ${JSON.stringify(expected)}`, () => {
      expect(foldSearchQuery(input)).toBe(expected)
    })
  }
})

describe("searchEventSchema", () => {
  const valid = { query: `invoice`, results: 0 }

  it("takes the shape the palette reports", () => {
    const event = {
      query: `a`,
      results: 3,
      chosenPosition: 2,
      chosenKind: `note`,
      correction: `typo`,
    }
    expect(searchEventSchema(event)).toEqual(event)
  })

  it("deletes a key it does not declare", () => {
    expect(searchEventSchema({ ...valid, userId: 7 })).toEqual(valid)
  })

  it("refuses a body that is not one event", () => {
    const refused = [
      null,
      {},
      { query: 1, results: 0 },
      { ...valid, results: -1 },
      { ...valid, results: 1.5 },
      { ...valid, chosenPosition: 0 },
      { ...valid, chosenKind: `x`.repeat(41) },
      { ...valid, correction: `other` },
      { ...valid, query: `a`.repeat(257) },
    ]
    for (const body of refused) expect(searchEventSchema(body) instanceof type.errors).toBe(true)
  })

  it("keeps rows for 90 days", () => {
    expect(SEARCH_COUNT_RETENTION_DAYS).toBe(90)
  })
})

describe("searchInsightsPeriod", () => {
  it("accepts 7, 30 and 90", () => {
    expect(SEARCH_INSIGHTS_PERIODS).toEqual([7, 30, 90])
    expect(SEARCH_INSIGHTS_DEFAULT_PERIOD).toBe(30)
    expect(SEARCH_INSIGHTS_ROW_LIMIT).toBe(25)
    expect(searchInsightsPeriod(`7`)).toBe(7)
    expect(searchInsightsPeriod(`30`)).toBe(30)
    expect(searchInsightsPeriod(`90`)).toBe(90)
  })

  it("falls back to 30 for missing or invalid values", () => {
    for (const raw of [undefined, null, ``, `0`, `-1`, `14`, `999`, `abc`, `7.5`]) {
      expect(searchInsightsPeriod(raw), String(raw)).toBe(30)
    }
  })
})
