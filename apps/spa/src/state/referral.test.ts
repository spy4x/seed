import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import {
  forgetReferral,
  keepReferral,
  REFERRAL_DAYS,
  referralField,
  referralLink,
} from "./referral.ts"

const CODE = `0190a6f2-7c3e-7d1a-9b2c-4e5f6a7b8c9d`
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 7)

/** A `KeyValueStore` in memory, which a test reads back. */
function memoryStore(): KeyValueStore & { items: Map<string, string> } {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  }
}

describe("keepReferral", () => {
  it("keeps a code that the next sign-up sends", () => {
    const store = memoryStore()

    keepReferral(CODE, NOW, store)

    expect(referralField(NOW + DAY, store)).toEqual({ referral: CODE })
  })

  it("keeps nothing from a link whose code is no UUID", () => {
    const store = memoryStore()

    for (const code of [``, `not-a-code`, `x`.repeat(65), `${CODE} `]) {
      keepReferral(code, NOW, store)
    }

    expect(store.items.size).toBe(0)
    expect(referralField(NOW, store)).toEqual({})
  })

  it("replaces an older code with the link opened last", () => {
    const store = memoryStore()
    const later = `0190a6f2-7c3e-7d1a-9b2c-000000000001`

    keepReferral(CODE, NOW, store)
    keepReferral(later, NOW + DAY, store)

    expect(referralField(NOW + DAY, store)).toEqual({ referral: later })
  })
})

describe("referralField", () => {
  it(`sends a code up to ${REFERRAL_DAYS} days old, and drops one older`, () => {
    const store = memoryStore()
    keepReferral(CODE, NOW, store)

    expect(referralField(NOW + REFERRAL_DAYS * DAY, store)).toEqual({ referral: CODE })
    expect(referralField(NOW + REFERRAL_DAYS * DAY + 1, store)).toEqual({})
    expect(store.items.size).toBe(0)
  })

  it("sends nothing for a stored value it cannot read, and drops it", () => {
    const store = memoryStore()
    for (const value of [`{`, `"x"`, `{"code":"x","at":1}`, `{"code":"${CODE}"}`]) {
      store.setItem(`referral`, value)
      expect(referralField(NOW, store), value).toEqual({})
      expect(store.items.size, value).toBe(0)
    }
  })
})

describe("referralLink", () => {
  it("is the app's own address of the code's page", () => {
    expect(referralLink(`https://app.example.com`, CODE)).toBe(`https://app.example.com/r/${CODE}`)
  })
})

describe("forgetReferral", () => {
  it("drops the kept code, so the next sign-up sends none", () => {
    const store = memoryStore()
    keepReferral(CODE, NOW, store)

    forgetReferral(store)

    expect(referralField(NOW, store)).toEqual({})
  })
})
