import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  adminFeedbackQuerySchema,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_PAGE_MAX_LENGTH,
  FEEDBACK_QUOTE_NAME_MAX_LENGTH,
  FeedbackError,
  feedbackReplySchema,
  feedbackSendSchema,
  parseFeedback,
  parseFeedbackReply,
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
      stored: {
        message: `Love it`,
        rating: null,
        mayQuote: false,
        quoteName: null,
        quotePictureId: null,
        page: `/notes`,
      },
    })
  })

  it(`stores the rating and the consent the sender gave`, () => {
    expect(send({ message: `Hi`, rating: 4, mayQuote: true, page: `/` }).stored).toEqual({
      message: `Hi`,
      rating: 4,
      mayQuote: true,
      quoteName: null,
      quotePictureId: null,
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

  /** What a consenting send with `more` stores, or the refusal. */
  const quoted = (more: Record<string, unknown>) =>
    send({ message: `Hi`, page: `/`, mayQuote: true, ...more })

  it(`stores the trimmed name to show and the picture id in lower case`, () => {
    const id = `019A2F6C-0C00-7000-8000-00000000F0A1`
    const { stored } = quoted({ quoteName: `  Maria Lopez \n`, quotePictureId: id })
    expect([stored?.quoteName, stored?.quotePictureId]).toEqual([`Maria Lopez`, id.toLowerCase()])
  })

  it(`stores a blank name as no name`, () => {
    expect(quoted({ quoteName: `   ` }).stored?.quoteName).toBeNull()
  })

  it(`stores neither a name nor a picture without the consent, and checks neither`, () => {
    const { stored } = send({
      message: `Hi`,
      page: `/`,
      mayQuote: false,
      quoteName: `\u202E${`a`.repeat(102)}`,
      quotePictureId: `01A2B0EE-EB5D-738A-8852-6F50EC202ABD`,
    })
    expect([stored?.quoteName, stored?.quotePictureId]).toEqual([null, null])
  })

  it(`accepts a name of 101 characters and refuses 102 as too long on the name`, () => {
    const max = `😀`.repeat(FEEDBACK_QUOTE_NAME_MAX_LENGTH)
    expect(FEEDBACK_QUOTE_NAME_MAX_LENGTH).toBe(101)
    expect(quoted({ quoteName: max }).stored?.quoteName).toBe(max)
    expect(quoted({ quoteName: `${max}a` })).toEqual({ refused: [`quoteName`], code: `maxLength` })
  })

  it(`refuses a name with a hidden or unstorable character on the name`, () => {
    expect(quoted({ quoteName: `Ann\u202Elee` })).toEqual({
      refused: [`quoteName`],
      code: `unsafeCharacters`,
    })
    expect(quoted({ quoteName: `Ann\uD800` }).refused).toEqual([`quoteName`])
  })

  it(`stores no picture for an id that is no UUID, without refusing the feedback`, () => {
    expect(quoted({ quotePictureId: `nonsense` }).stored?.quotePictureId).toBeNull()
  })

  it(`drops a user id from the payload, so the sender is always the session's person`, () => {
    const out = feedbackSendSchema({ message: `Hi`, page: `/`, userId: 7, user_id: 7 })
    expect(out).toEqual({ message: `Hi`, page: `/` })
  })
})

describe(`feedback reply`, () => {
  const ID = `019a2f6c-0c00-7000-8000-00000000f0a1`
  /** The reply `input` is stored as, or the field it is refused on and why. */
  const reply = (input: Record<string, unknown>) => {
    const out = feedbackReplySchema(input)
    if (out instanceof type.errors) return { refused: out.map((error) => String(error.path[0])) }
    try {
      return { stored: parseFeedbackReply(out) }
    } catch (error) {
      if (!(error instanceof FeedbackError)) throw error
      return { refused: [error.field], code: error.fields?.[error.field!]?.code }
    }
  }

  it(`trims the message and writes an upper-case id in lower case`, () => {
    expect(reply({ id: ID.toUpperCase(), message: `  Fixed.\n\nThanks! \n` })).toEqual({
      stored: { id: ID, message: `Fixed.\n\nThanks!` },
    })
  })

  it(`accepts 2000 emoji and refuses 2001 as too long on the message`, () => {
    const max = `😀`.repeat(FEEDBACK_MESSAGE_MAX_LENGTH)
    expect(reply({ id: ID, message: max })).toEqual({ stored: { id: ID, message: max } })
    expect(reply({ id: ID, message: `${max}😀` })).toEqual({
      refused: [`message`],
      code: `maxLength`,
    })
  })

  it(`refuses a blank message and one with a NUL character, each with its reason`, () => {
    expect(reply({ id: ID, message: ` \n ` })).toEqual({ refused: [`message`], code: `required` })
    expect(reply({ id: ID, message: `a\u0000b` })).toEqual({
      refused: [`message`],
      code: `unstorableCharacters`,
    })
  })

  it(`refuses an id that is no UUID`, () => {
    expect(reply({ id: `reply-1`, message: `Hi` })).toEqual({ refused: [`id`] })
  })
})

describe(`admin feedback query`, () => {
  it(`accepts a status and a page and refuses anything else`, () => {
    expect(adminFeedbackQuerySchema({ status: `done`, page: `2` })).toEqual({
      status: `done`,
      page: `2`,
    })
    expect(adminFeedbackQuerySchema({ status: `approved` })).toEqual({ status: `approved` })
    expect(adminFeedbackQuerySchema({ status: `all` }) instanceof type.errors).toBe(true)
    expect(adminFeedbackQuerySchema({ page: `0` }) instanceof type.errors).toBe(true)
    expect(adminFeedbackQuerySchema({ sort: `old` }) instanceof type.errors).toBe(true)
  })
})
