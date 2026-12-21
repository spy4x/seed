import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { signUpLanguage } from "./sign-up-language.ts"

describe("signUpLanguage", () => {
  it("takes the stored page language over the browser's", () => {
    expect(signUpLanguage(`de`, `fr`)).toBe(`de`)
    expect(signUpLanguage(`en`, `de`)).toBe(`en`)
  })

  it("ignores a stored language the apps do not offer", () => {
    expect(signUpLanguage(`xx`, `de`)).toBe(`de`)
  })

  it("takes the browser's first supported language, by quality", () => {
    expect(signUpLanguage(null, `de-DE,de;q=0.9,en;q=0.8`)).toBe(`de`)
    expect(signUpLanguage(null, `en;q=0.5,fr;q=0.9`)).toBe(`fr`)
    expect(signUpLanguage(null, `xx,ja`)).toBe(`ja`)
  })

  it("answers English with no header, an empty one, unsupported tags or garbage", () => {
    for (const header of [undefined, ``, `xx,zz`, `;;,=*`, `de;q=0`]) {
      expect(signUpLanguage(null, header)).toBe(`en`)
    }
  })

  it("reads only the start of an over-long header", () => {
    expect(signUpLanguage(null, `${`xx,`.repeat(200)}de`)).toBe(`en`)
  })
})
