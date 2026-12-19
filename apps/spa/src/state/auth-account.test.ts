import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { UserMFAStatus } from "@domain/identity"
import {
  changePassword,
  deleteAccount,
  endOtherSessions,
  endSession,
  readAccountDeletionBlockers,
  setPassword,
  totpConnectFinish,
  totpConnectStart,
  totpDisconnect,
} from "./auth-account.ts"
import { sessionState } from "./session.ts"

const realFetch = globalThis.fetch
const UNREACHABLE = "Can't reach the server. Try again."
const signedIn = sessionState.value
const user = { id: 1, firstName: "Ada", lastName: "Lovelace", mfa: UserMFAStatus.CONFIGURED }

describe("account settings with the server out of reach", () => {
  beforeEach(() => {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    sessionState.value = { ...signedIn, user: user as never }
  })
  afterEach(() => {
    globalThis.fetch = realFetch
    sessionState.value = signedIn
  })

  it("changePassword resolves with the unreachable text instead of rejecting", async () => {
    expect(await changePassword("old", "new password")).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("setPassword resolves with the unreachable text instead of rejecting", async () => {
    expect(await setPassword("new password")).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("endSession resolves with the unreachable text instead of rejecting", async () => {
    expect(await endSession(2)).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("endOtherSessions resolves with the unreachable text instead of rejecting", async () => {
    expect(await endOtherSessions()).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("totpConnectStart resolves with the unreachable text instead of rejecting", async () => {
    expect(await totpConnectStart("password")).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("totpConnectFinish resolves with the unreachable text and keeps two-factor as it was", async () => {
    sessionState.value = {
      ...signedIn,
      user: { ...user, mfa: UserMFAStatus.NOT_CONFIGURED } as never,
    }
    expect(await totpConnectFinish("123456")).toEqual({ ok: false, error: UNREACHABLE })
    expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.NOT_CONFIGURED)
  })

  it("totpDisconnect resolves with the unreachable text and keeps two-factor as it was", async () => {
    expect(await totpDisconnect({ password: "password" })).toEqual({
      ok: false,
      error: UNREACHABLE,
    })
    expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.CONFIGURED)
  })

  it("readAccountDeletionBlockers resolves with the unreachable text instead of rejecting", async () => {
    expect(await readAccountDeletionBlockers()).toEqual({ ok: false, error: UNREACHABLE })
  })

  it("deleteAccount resolves unblocked, leaves the page and keeps the person signed in", async () => {
    let left = false
    const result = await deleteAccount("password", undefined, () => left = true)
    expect(result).toEqual({ ok: false, blocked: false, error: UNREACHABLE })
    expect(left).toBe(false)
    expect(sessionState.value.user).not.toBe(null)
  })
})
