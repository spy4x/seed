import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { benchmarkOpen, demoMode, devBuild, guestsOffered, siteOriginOf } from "./demo.ts"

describe("benchmarkOpen", () => {
  afterEach(() => {
    devBuild.value = false
    demoMode.value = false
  })
  const rows: [boolean, boolean, boolean, string][] = [
    [false, false, false, `a production build outside the demo`],
    [true, false, true, `a development build`],
    [false, true, true, `the public demo`],
    [true, true, true, `a development build on the demo`],
  ]
  for (const [dev, demo, open, what] of rows) {
    it(`is ${open ? `open` : `closed`} for ${what}`, () => {
      devBuild.value = dev
      demoMode.value = demo
      expect(benchmarkOpen()).toBe(open)
    })
  }
})

describe("guestsOffered", () => {
  it("offers guests unless the switch is off, and never on an invite-only server", () => {
    expect(guestsOffered({})).toBe(true)
    expect(guestsOffered({ guest: true, signUp: `open` })).toBe(true)
    expect(guestsOffered({ guest: false, signUp: `open` })).toBe(false)
    expect(guestsOffered({ guest: true, signUp: `invite` })).toBe(false)
    expect(guestsOffered({ signUp: `invite` })).toBe(false)
  })
})

describe("siteOriginOf", () => {
  it("is the website's HTTPS origin, plain HTTP only in development, and nothing without a host", () => {
    expect(siteOriginOf("www.example.com", "prod")).toBe("https://www.example.com")
    expect(siteOriginOf("seed.localhost", "dev")).toBe("http://seed.localhost")
    expect(siteOriginOf("", "prod")).toBe(null)
    expect(siteOriginOf(undefined, "prod")).toBe(null)
    expect(siteOriginOf("https://www.example.com", "prod")).toBe(null)
  })
})
