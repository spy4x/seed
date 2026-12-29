import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { seedAutomaticLocale } from "./automatic-locale.ts"

describe(`seedAutomaticLocale`, () => {
  it(`writes English as en-GB, like the public website, when the device has no English`, () => {
    expect(seedAutomaticLocale(`en`, [`ru-RU`, `en`])).toBe(`en-GB`)
    expect(seedAutomaticLocale(`en`, [`en-US`])).toBe(`en-US`)
  })

  it(`writes Automatic Arabic with Latin digits, from a device match or the fallback`, () => {
    expect(seedAutomaticLocale(`ar`, [`en-US`])).toBe(`ar-EG-u-nu-latn`)
    expect(seedAutomaticLocale(`ar`, [`ar-SA`])).toBe(`ar-SA-u-nu-latn`)
    expect(new Intl.NumberFormat(seedAutomaticLocale(`ar`, [])).format(37)).toBe(`37`)
  })

  it(`leaves every other language's locale as the library picks it`, () => {
    expect(seedAutomaticLocale(`de`, [`en-US`, `de-AT`])).toBe(`de-AT`)
    expect(seedAutomaticLocale(`ru`, [])).toBe(`ru-RU`)
  })
})
