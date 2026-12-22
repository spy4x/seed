import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type } from "arktype"
import {
  BLOG_COMMENT_MAX_LENGTH,
  blogCommentCreateSchema,
  blogCommentStatusSchema,
} from "./comments.ts"

const parse = (input: unknown) => blogCommentCreateSchema(input)

describe(`blogCommentCreateSchema`, () => {
  it(`trims the body`, () => {
    expect(parse({ body: `  Nice post.\n` })).toEqual({ body: `Nice post.` })
  })

  it(`refuses an empty or whitespace-only body`, () => {
    expect(parse({ body: `` })).toBeInstanceOf(type.errors)
    expect(parse({ body: ` \n\t ` })).toBeInstanceOf(type.errors)
  })

  it(`accepts a body of exactly the cap and refuses one character more`, () => {
    expect(parse({ body: `a`.repeat(BLOG_COMMENT_MAX_LENGTH) })).not.toBeInstanceOf(type.errors)
    expect(parse({ body: `a`.repeat(BLOG_COMMENT_MAX_LENGTH + 1) })).toBeInstanceOf(type.errors)
  })

  it(`counts a character outside the basic plane once, not as two`, () => {
    expect(parse({ body: `😀`.repeat(BLOG_COMMENT_MAX_LENGTH) })).not.toBeInstanceOf(type.errors)
    expect(parse({ body: `😀`.repeat(BLOG_COMMENT_MAX_LENGTH + 1) })).toBeInstanceOf(type.errors)
  })

  it(`refuses a body that is no string, a missing body and any other key`, () => {
    expect(parse({ body: 5 })).toBeInstanceOf(type.errors)
    expect(parse({})).toBeInstanceOf(type.errors)
    expect(parse({ body: `Hi`, status: `approved` })).toBeInstanceOf(type.errors)
    expect(parse(`Hi`)).toBeInstanceOf(type.errors)
  })
})

describe(`blogCommentStatusSchema`, () => {
  it(`accepts the three states and nothing else`, () => {
    for (const status of [`pending`, `approved`, `removed`]) {
      expect(blogCommentStatusSchema(status)).toBe(status)
    }
    expect(blogCommentStatusSchema(`spam`)).toBeInstanceOf(type.errors)
    expect(blogCommentStatusSchema(``)).toBeInstanceOf(type.errors)
  })
})
