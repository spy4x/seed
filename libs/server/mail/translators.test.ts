import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { Language } from "@domain/identity"
import { translatorFor } from "./translators.ts"

describe(`mail translatorFor`, () => {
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
    expect(translatorFor(`en`).t(`Mail.signIn`)).toBe(`Sign in`)
    expect(translatorFor(`de`).t(`Mail.signIn`)).toBe(`Anmelden`)
  })

  it(`falls back to English for an unknown language`, () => {
    const unknown = translatorFor(`xx` as Language)
    expect(unknown.t(`Mail.signIn`)).toBe(`Sign in`)
    expect(translatorFor(`xx` as Language)).toBe(unknown)
  })
})
