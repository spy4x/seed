import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { EMAIL_INPUT_MAX_LENGTH, SIGN_IN_CODE_MINUTES } from "@domain/identity"
import { SIGN_UP_OFFLINE } from "@ui/auth/sign-up-code-screen.tsx"
import {
  MAILED_CODE_COOLDOWN_SECONDS,
  SIGN_IN_CODE_MESSAGES,
} from "@ui/auth/sign-in-code-screen.tsx"
import { codeFailure, isProofReturn, readyAtOf } from "./SignInCodeView.tsx"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import {
  forgetSentCode,
  readSentCode,
  rememberSentCode,
  sentCodeFor,
} from "../state/sign-in-code.ts"

/** A translator with no catalog: every message is its key, so the test sees which one was said. */
const KEYS = createTranslator({ language: "en", catalogs: [] })

describe("the sign-in code page (#391, #752)", () => {
  afterEach(() => {
    forgetSentCode()
    forgetSentCode("sign-up")
  })

  it("says offline, the API's message, or the general failure", () => {
    expect(codeFailure(KEYS, { ok: false, offline: true })).toBe(SIGN_UP_OFFLINE)
    expect(codeFailure(KEYS, { ok: false, error: "Too many codes" })).toBe("Too many codes")
    expect(codeFailure(KEYS, { ok: false })).toBe(SIGN_IN_CODE_MESSAGES.sendFailed)
    expect(codeFailure(KEYS, { ok: false }, SIGN_IN_CODE_MESSAGES.checkFailed))
      .toBe(SIGN_IN_CODE_MESSAGES.checkFailed)
  })

  it("waits a minute after a code before offering a new one, and not at all with none sent", () => {
    expect(readyAtOf({ email: "ada@example.com", sentAt: 1_000 }))
      .toBe(1_000 + MAILED_CODE_COOLDOWN_SECONDS * 1000)
    expect(readyAtOf(null)).toBe(undefined)
  })

  describe(`the sign-in address in this tab (#2096)`, () => {
    const key = `sign-in-code:sent`
    const lifetime = SIGN_IN_CODE_MINUTES * 60_000
    const email = `ada@example.com`.padEnd(EMAIL_INPUT_MAX_LENGTH)
    let time: FakeTime

    beforeEach(() => {
      time = new FakeTime()
    })
    afterEach(() => time.restore())

    it(`drops even a full-length address at expiry while idle, leaving sign-up alone`, () => {
      const sent = { email, sentAt: Date.now() }
      rememberSentCode(sent)
      rememberSentCode(sent, `sign-up`)
      time.tick(lifetime - 1)
      expect(sessionStorage.getItem(key)).toBe(JSON.stringify(sent))
      time.tick(1)
      expect(sessionStorage.getItem(key)).toBeNull()
      expect(readSentCode(`sign-up`)).toEqual(sent)
    })

    it(`discards an expired address on the first read after a reload`, () => {
      sessionStorage.setItem(key, JSON.stringify({ email, sentAt: Date.now() - lifetime }))
      expect(readSentCode()).toBeNull()
      expect(sessionStorage.getItem(key)).toBeNull()
    })

    it(`restores the wait on reload and expires at the original deadline`, () => {
      const sent = { email, sentAt: Date.now() - 30_000 }
      sessionStorage.setItem(key, JSON.stringify(sent))
      expect(readyAtOf(readSentCode())).toBe(sent.sentAt + MAILED_CODE_COOLDOWN_SECONDS * 1000)
      time.tick(lifetime - 30_001)
      expect(sessionStorage.getItem(key)).toBe(JSON.stringify(sent))
      time.tick(1)
      expect(sessionStorage.getItem(key)).toBeNull()
    })

    it(`keeps a resend past the old deadline until its own expiry`, () => {
      rememberSentCode({ email, sentAt: Date.now() })
      time.tick(60_000)
      const resend = { email, sentAt: Date.now() }
      rememberSentCode(resend)
      time.tick(lifetime - 1)
      expect(sessionStorage.getItem(key)).toBe(JSON.stringify(resend))
      time.tick(1)
      expect(sessionStorage.getItem(key)).toBeNull()
    })

    it(`forgets a live code and tolerates another removal`, () => {
      const sent = { email, sentAt: Date.now() }
      rememberSentCode(sent)
      expect(readSentCode()).toEqual(sent)
      forgetSentCode()
      expect(readSentCode()).toBeNull()
      forgetSentCode()
      expect(sessionStorage.getItem(key)).toBeNull()
    })

    const invalid = [
      [`invalid JSON`, `{`],
      [`missing fields`, `{}`],
      [`a future timestamp`, JSON.stringify({ email, sentAt: Number.MAX_SAFE_INTEGER })],
    ]
    for (const [reason, bad] of invalid) {
      it(`clears stored data with ${reason}`, () => {
        sessionStorage.setItem(key, bad)
        expect(readSentCode()).toBeNull()
        expect(sessionStorage.getItem(key)).toBeNull()
      })
    }

    it(`tolerates blocked tab storage`, () => {
      const storage = Object.getOwnPropertyDescriptor(globalThis, `sessionStorage`)!
      Object.defineProperty(globalThis, `sessionStorage`, {
        configurable: true,
        get() {
          throw new Error(`blocked`)
        },
      })
      try {
        rememberSentCode({ email, sentAt: Date.now() })
        expect(readSentCode()).toBeNull()
        forgetSentCode()
      } finally {
        Object.defineProperty(globalThis, `sessionStorage`, storage)
      }
    })
  })

  it("keeps a sign-up code apart from a sign-in code", () => {
    rememberSentCode({ email: "ada@example.com", sentAt: 7 }, "sign-up")
    expect(readSentCode("sign-up")).toEqual({ email: "ada@example.com", sentAt: 7 })
    expect(readSentCode()).toBe(null)

    forgetSentCode("sign-up")
    expect(readSentCode("sign-up")).toBe(null)
  })

  it("keeps the wait of a code sent to the waiting address, however it was typed", () => {
    const kept = { email: " Ada@Example.com ", sentAt: 42 }
    expect(sentCodeFor(kept, "ada@example.com")).toEqual({ email: "ada@example.com", sentAt: 42 })
    expect(sentCodeFor(kept, "bob@example.com")).toEqual({ email: "bob@example.com", sentAt: 0 })
    expect(sentCodeFor(null, "ada@example.com")).toEqual({ email: "ada@example.com", sentAt: 0 })
  })

  it("treats only a return to the profile as the danger zone's proof flow", () => {
    expect(isProofReturn("/profile")).toBe(true)
    expect(isProofReturn("/profile/danger-zone?tab=1")).toBe(true)
    expect(isProofReturn("/notes")).toBe(false)
    expect(isProofReturn("/profiles")).toBe(false)
  })
})
