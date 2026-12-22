import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { createAppHandOffStore } from "./oauth-app-hand-off.ts"

const COOKIES = ["sid=abc; Path=/; HttpOnly", "uid=1; Path=/"]

/** A store over a memory `set`/`take`, a clock to move, and a verifier with its challenge. */
async function setUp() {
  const values = new Map<string, { value: string; ttlSec: number }>()
  let now = 1_000_000
  const store = createAppHandOffStore(
    {
      set: (key, value, ttlSec) => Promise.resolve(void values.set(key, { value, ttlSec })),
      take(key) {
        const held = values.get(key)
        values.delete(key)
        return Promise.resolve(held?.value ?? null)
      },
    },
    { now: () => now },
  )
  const verifier = randomBase64Url(32)
  const challenge = await pkceChallenge(verifier)
  return { store, values, verifier, challenge, advance: (ms: number) => now += ms }
}

describe("the app sign-in hand-off", () => {
  it("gives the cookies and the page back once, for the verifier of the challenge", async () => {
    const { store, verifier, challenge } = await setUp()
    const code = await store.hold({ challenge, cookies: COOKIES, next: "/totp?next=%2Fnotes" })

    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await store.redeem(code, verifier)).toEqual({
      cookies: COOKIES,
      next: "/totp?next=%2Fnotes",
    })
    expect(await store.redeem(code, verifier)).toBe(null)
  })

  it("spends the code on a wrong verifier, so the right one comes too late", async () => {
    const { store, verifier, challenge } = await setUp()
    const code = await store.hold({ challenge, cookies: COOKIES, next: "/" })

    expect(await store.redeem(code, randomBase64Url(32))).toBe(null)
    expect(await store.redeem(code, verifier)).toBe(null)
  })

  it("refuses a code 60 seconds after it was held", async () => {
    const { store, verifier, challenge, advance } = await setUp()
    const late = await store.hold({ challenge, cookies: COOKIES, next: "/" })
    const inTime = await store.hold({ challenge, cookies: COOKIES, next: "/" })

    advance(59_999)
    expect(await store.redeem(inTime, verifier)).not.toBe(null)
    advance(1)
    expect(await store.redeem(late, verifier)).toBe(null)
  })

  it("refuses a code it never gave", async () => {
    const { store, verifier } = await setUp()

    expect(await store.redeem(randomBase64Url(32), verifier)).toBe(null)
  })

  it("keeps the hand-off for 60 seconds under a key that is not the code", async () => {
    const { store, values, challenge } = await setUp()
    const code = await store.hold({ challenge, cookies: COOKIES, next: "/" })

    const [[key, { value, ttlSec }]] = [...values]
    expect(ttlSec).toBe(60)
    expect(key).not.toContain(code)
    expect(value).not.toContain(code)
  })

  it("refuses a held value that is not a hand-off", async () => {
    const { store, values, verifier, challenge } = await setUp()
    const code = await store.hold({ challenge, cookies: COOKIES, next: "/" })
    for (const [key, held] of values) values.set(key, { ...held, value: `{"challenge":1}` })

    expect(await store.redeem(code, verifier)).toBe(null)
  })
})
