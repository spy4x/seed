import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { guestsOffered, siteOriginOf } from "./demo.ts"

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
