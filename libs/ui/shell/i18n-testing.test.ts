/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { ZONE_LABEL } from "./i18n-testing.ts"

const whole = (label: string) => label.match(ZONE_LABEL)?.[0]

Deno.test("a zone label counts as data, a dot and a typographic apostrophe included", () => {
  expect(whole(`Berlin, Europe · GMT+1`)).toBe(`Berlin, Europe · GMT+1`)
  expect(whole(`St. John’s, America · GMT-3:30`)).toBe(`St. John’s, America · GMT-3:30`)
  expect(whole(`Port-au-Prince, America · GMT−5`)).toBe(`Port-au-Prince, America · GMT−5`)
  expect(whole(`Berlin, Europe · GMT+1`)).toBe(`Berlin, Europe · GMT+1`)
})
