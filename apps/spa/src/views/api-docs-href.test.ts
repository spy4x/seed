import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { apiDocsHref } from "./api-docs-href.ts"

const SITE = `https://www.example.com`

describe(`apiDocsHref`, () => {
  it(`links the website's API reference while the notes are on`, () => {
    expect(apiDocsHref(SITE, true)).toBe(`${SITE}/docs/api`)
  })

  it(`links nothing with the notes off, since the website answers 404 there`, () => {
    expect(apiDocsHref(SITE, false)).toBeNull()
  })

  it(`links nothing when the product has no website`, () => {
    expect(apiDocsHref(null, true)).toBeNull()
  })
})
