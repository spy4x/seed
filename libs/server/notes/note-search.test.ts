import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { noteSnippet, searchWords } from "./note-search.ts"

describe(`searchWords`, () => {
  it(`answers every word, lower-cased`, () => {
    expect(searchWords(`Weekly  Plan`)).toEqual([`weekly`, `plan`])
  })

  it(`drops every character that could add a query operator`, () => {
    expect(searchWords(`a&b | !c <-> 'd':* (e)`)).toEqual([`a`, `b`, `c`, `d`, `e`])
  })

  it(`keeps letters and digits of any script`, () => {
    expect(searchWords(`Привет 2026`)).toEqual([`привет`, `2026`])
  })

  it(`answers nothing when no word is left`, () => {
    expect(searchWords(`!! --`)).toEqual([])
  })

  it(`takes the first eight words only`, () => {
    expect(searchWords(`a b c d e f g h i j`)).toEqual([`a`, `b`, `c`, `d`, `e`, `f`, `g`, `h`])
  })

  it(`counts a repeated word once, in any case`, () => {
    expect(searchWords(`a A a a a a a a plan`)).toEqual([`a`, `plan`])
  })

  it(`drops a word that another word starts with`, () => {
    expect(searchWords(`plan planning pl weekly`)).toEqual([`planning`, `weekly`])
  })
})

describe(`noteSnippet`, () => {
  const filler = `one two three four five six seven eight nine ten`

  it(`starts six words before the match and holds fourteen`, () => {
    expect(noteSnippet(`${filler} Budget ${filler}`, [`budg`])).toBe(
      `…five six seven eight nine ten Budget one two three four five six seven…`,
    )
  })

  it(`shows the first of the searched words, only where a word starts`, () => {
    expect(noteSnippet(`replan ${filler} (weekly) plan`, [`plan`, `weekly`])).toBe(
      `…five six seven eight nine ten (weekly) plan`,
    )
  })

  it(`shows the body's start when only the title matched`, () => {
    expect(noteSnippet(`- ${filler}`, [`budget`])).toBe(`- one two three four five…`)
  })

  it(`cuts at whitespace, so a link and a time stay whole`, () => {
    expect(noteSnippet(`https://example.com/a-b ${filler} plan at 10:30 ${filler}`, [`plan`]))
      .toBe(`…five six seven eight nine ten plan at 10:30 one two three four five…`)
  })

  it(`keeps the match in sight after a very long word`, () => {
    expect(noteSnippet(`${`x`.repeat(5000)} plan ahead`, [`plan`])).toBe(`…plan ahead`)
    expect(noteSnippet(`${`😀`.repeat(3000)}plan ahead`, [`plan`])).toBe(`…plan ahead`)
  })

  it(`never cuts a character in half`, () => {
    const snippet = noteSnippet(`plan${`😀`.repeat(3000)}`, [`plan`])

    expect(snippet).toBe(`plan${`😀`.repeat(114)}…`)
  })

  it(`answers nothing for an empty body`, () => {
    expect(noteSnippet(` \n `, [`plan`])).toBe(``)
  })
})
