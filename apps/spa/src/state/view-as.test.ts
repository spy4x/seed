import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import type { User } from "@domain/identity"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import {
  bootstrapSession,
  checkTotp,
  deleteAccount,
  settleOwedSignOut,
  signIn,
  signOut,
  useFlagStorage,
} from "./auth.ts"
import { sessionState, signOutChosen } from "./session.ts"

const realFetch = globalThis.fetch
const user = { id: 1, firstName: "Test", lastName: "User" } as User

describe("viewing another person's session", () => {
  const initial = sessionState.value
  const viewAs = { operatorId: 7, operatorName: "Ada" }
  const stored = { ...user, viewAs }
  const flags = memoryStorage()
  beforeEach(() => {
    useFlagStorage(flags)
    sessionState.value = { ...initial, user, viewAs }
  })
  afterEach(() => {
    flags.removeItem("auth:sign-out-owed")
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    sessionState.value = initial
    signOutChosen.value = false
  })

  for (const operatorName of ["Lee", null]) {
    it(`keeps the confirmed operator (${operatorName}) separate from the person`, async () => {
      const operator = { operatorId: 8, operatorName }
      globalThis.fetch = () => Promise.resolve(Response.json({ ...user, viewAs: operator }))
      await bootstrapSession()
      expect(sessionState.value.viewAs).toEqual(operator)
      expect(sessionState.value.user).toEqual(user)
    })
  }

  for (
    const [name, answer, expected] of [
      ["the same person", () => Response.json(user), user],
      ["another person", () => Response.json({ id: 2 }), { id: 2 }],
      ["pending MFA", () => Response.json({ secondFactor: "Pending" }, { status: 202 }), null],
      ["an expired session", () => Response.json({ error: "Unauthorized" }, { status: 401 }), null],
      ["a network failure", () => Promise.reject(new TypeError("offline")), user],
      ["a server error", () => Response.json({}, { status: 503 }), user],
      ["a missing profile", () => Response.json({ viewAs }), user],
    ] as const
  ) {
    it(`drops the old and stored operator on bootstrap with ${name}`, async () => {
      globalThis.fetch = () => Promise.resolve(answer())
      await bootstrapSession(() => stored)
      expect(sessionState.value.user).toEqual(expected)
      expect(sessionState.value.viewAs).toBeUndefined()
    })
  }

  for (
    const [name, action] of [
      ["password sign-in", () => signIn("ada", "long-enough")],
      ["second-factor verification", () => checkTotp("123456")],
      ["sign-out", signOut],
      ["account deletion", () => deleteAccount("long-enough", "123456")],
    ] as const
  ) {
    it(`clears the operator on successful ${name}`, async () => {
      globalThis.fetch = () => Promise.resolve(Response.json(user))
      await action()
      expect(sessionState.value.viewAs).toBeUndefined()
    })
  }

  it("keeps the operator on a failed retry but clears it on a start owing sign-out", async () => {
    flags.setItem("auth:sign-out-owed", "1")
    globalThis.fetch = () => Promise.reject(new TypeError("offline"))
    expect(await settleOwedSignOut()).toBe("kept")
    expect(sessionState.value.viewAs).toEqual(viewAs)
    await bootstrapSession(() => stored)
    expect(sessionState.value.viewAs).toBeUndefined()
  })
})
