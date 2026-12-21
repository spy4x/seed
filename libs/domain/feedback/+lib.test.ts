import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  adminFeedbackQuerySchema,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_PAGE_MAX_LENGTH,
  FeedbackError,
  feedbackSendSchema,
  parseFeedback,
} from "./+lib.ts"
import { type } from "arktype"

/** The payload a send with `input` is checked as, or the field the schema refuses. */
function send(input: Record<string, unknown>) {
  const out = feedbackSendSchema(input)
  if (out instanceof type.errors) return { refused: out.map((error) => String(error.path[0])) }
  try {
    return { stored: parseFeedback(out) }
  } catch (error) {
    if (!(error instanceof FeedbackError)) throw error
    return { refused: [error.field], code: error.fields?.[error.field!]?.code }
  }
}

describe(`feedback send`, () => {
  it(`redacts invitation credentials even in a direct API request`, () => {
    for (const page of [`/invite/abc`, `/INVITE/abc/`, `/invite/abc/extra`]) {
      expect(send({ message: `Hi`, page }).stored?.page).toBe(`/invite/:token`)
    }
  })

  it(`stores the trimmed message with no rating and no consent when they are left out`, () => {
    expect(send({ message: `  Love it \n`, page: `/notes` })).toEqual({
      stored: { message: `Love it`, rating: null, mayQuote: false, page: `/notes` },
    })
  })

  it(`stores the rating and the consent the sender gave`, () => {
    expect(send({ message: `Hi`, rating: 4, mayQuote: true, page: `/` }).stored).toEqual({
      message: `Hi`,
      rating: 4,
      mayQuote: true,
      page: `/`,
    })
  })

  it(`refuses an empty or blank message as required on the message`, () => {
    expect(send({ message: ``, page: `/` })).toEqual({ refused: [`message`], code: `required` })
    expect(send({ message: ` \n\t `, page: `/` })).toEqual({
      refused: [`message`],
      code: `required`,
    })
  })

  it(`accepts 2000 characters and refuses 2001 as too long on the message`, () => {
    const max = `a`.repeat(FEEDBACK_MESSAGE_MAX_LENGTH)
    expect(send({ message: max, page: `/` }).stored?.message).toBe(max)
    expect(send({ message: `${max}a`, page: `/` })).toEqual({
      refused: [`message`],
      code: `maxLength`,
    })
  })

  it(`counts characters, not UTF-16 units, so 2000 emoji fit`, () => {
    expect(send({ message: `😀`.repeat(FEEDBACK_MESSAGE_MAX_LENGTH), page: `/` }).stored)
      .toBeDefined()
  })

  it(`refuses a message far over the cap before trimming it`, () => {
    expect(send({ message: `a`.repeat(FEEDBACK_MESSAGE_MAX_LENGTH * 4 + 1), page: `/` }))
      .toEqual({ refused: [`message`] })
  })

  it(`refuses a rating of 0, 6, 2.5 or "x" on the rating`, () => {
    for (const rating of [0, 6, 2.5, `x`]) {
      expect(send({ message: `Hi`, rating, page: `/` })).toEqual({ refused: [`rating`] })
    }
  })

  it(`refuses a page without a leading slash, with a query, or over 300 characters`, () => {
    for (const page of [`notes`, `/notes?q=1`, `/${`a`.repeat(FEEDBACK_PAGE_MAX_LENGTH)}`]) {
      expect(send({ message: `Hi`, page })).toEqual({ refused: [`page`] })
    }
  })

  it(`refuses a NUL character as unstorable on its field`, () => {
    expect(send({ message: `a\u0000b`, page: `/` })).toEqual({
      refused: [`message`],
      code: `unstorableCharacters`,
    })
  })

  it(`drops a user id from the payload, so the sender is always the session's person`, () => {
    const out = feedbackSendSchema({ message: `Hi`, page: `/`, userId: 7, user_id: 7 })
    expect(out).toEqual({ message: `Hi`, page: `/` })
  })
})

describe(`admin feedback query`, () => {
  it(`accepts a status and a page and refuses anything else`, () => {
    expect(adminFeedbackQuerySchema({ status: `done`, page: `2` })).toEqual({
      status: `done`,
      page: `2`,
    })
    expect(adminFeedbackQuerySchema({ status: `all` }) instanceof type.errors).toBe(true)
    expect(adminFeedbackQuerySchema({ page: `0` }) instanceof type.errors).toBe(true)
    expect(adminFeedbackQuerySchema({ sort: `old` }) instanceof type.errors).toBe(true)
  })
})
