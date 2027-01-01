import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { translatorFor } from "./words.ts"

describe(`telegram translatorFor`, () => {
  it(`returns the same cached instance for repeat calls per language`, () => {
    const enFirst = translatorFor(`en`)
    const enSecond = translatorFor(`en`)
    const deFirst = translatorFor(`de`)
    const deSecond = translatorFor(`de`)

    expect(enSecond).toBe(enFirst)
    expect(deSecond).toBe(deFirst)
    expect(deFirst).not.toBe(enFirst)
  })

  it(`translates known keys in English and German`, () => {
    expect(translatorFor(`en`).t(`AppShell.deleteNote`)).toBe(`Delete this note`)
    expect(translatorFor(`de`).t(`AppShell.deleteNote`)).toBe(`Diese Notiz löschen`)
  })
})
