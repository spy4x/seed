import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import type { User } from "@domain/identity"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { REALTIME_USER_HEADER } from "@spy4x/realtime/operations"
import {
  bootstrapSession,
  checkTotp,
  deleteAccount,
  leaveSupportView,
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

  for (const missing of ["user", "operator"]) {
    it(`does not leave without a confirmed ${missing}`, async () => {
      sessionState.value = missing === "user" ? { ...initial, viewAs } : { ...initial, user }
      const before = sessionState.value
      let calls = 0
      globalThis.fetch = () => {
        calls++
        return Promise.resolve(Response.json({ success: true }))
      }
      const left = await leaveSupportView()
      expect(calls).toBe(0)
      expect(left).toBe(false)
      expect(sessionState.value).toBe(before)
      expect(signOutChosen.value).toBe(false)
    })
  }

  for (const status of [200, 401]) {
    it(`ends the bound view on ${status} without touching push`, async () => {
      const requests: unknown[] = []
      globalThis.fetch = (path, init) => {
        requests.push([path, init?.method, new Headers(init?.headers).get(REALTIME_USER_HEADER)])
        return Promise.resolve(Response.json({ success: status === 200 }, { status }))
      }
      let touched = false
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        get: () => touched = true,
      })
      try {
        const left = await leaveSupportView()
        expect(touched).toBe(false)
        expect(requests).toEqual([["/api/auth/sign-out", "POST", "1"]])
        expect(left).toBe(true)
        expect(sessionState.value.user).toBeNull()
        expect(sessionState.value.viewAs).toBeUndefined()
        expect(signOutChosen.value).toBe(true)
        expect(flags.getItem("auth:sign-out-owed")).toBeNull()
      } finally {
        Reflect.deleteProperty(navigator, "serviceWorker")
      }
    })
  }

  for (
    const [failure, answer] of [
      ["offline", () => Promise.reject(new TypeError("offline"))],
      ["server error", () => Response.json({}, { status: 503 })],
      ["unconfirmed response", () => Response.json({ success: false })],
    ] as const
  ) {
    it(`keeps Leave retryable after ${failure} without owing sign-out`, async () => {
      globalThis.fetch = () => Promise.resolve(answer())
      const left = await leaveSupportView()
      expect(sessionState.value.user).toEqual(user)
      expect(sessionState.value.viewAs).toEqual(viewAs)
      expect(signOutChosen.value).toBe(false)
      expect(flags.getItem("auth:sign-out-owed")).toBeNull()
      expect(left).toBe(false)
      globalThis.fetch = () => Promise.resolve(Response.json({ success: true }))
      expect(await leaveSupportView()).toBe(true)
      expect(sessionState.value.user).toBeNull()
    })
  }

  it("sends only one Leave while the request is pending", async () => {
    const response = Promise.withResolvers<Response>()
    let calls = 0
    globalThis.fetch = () => {
      calls++
      return response.promise
    }
    const first = leaveSupportView()
    const second = leaveSupportView()
    response.resolve(Response.json({ success: true }))
    const results = await Promise.all([first, second])
    expect(calls).toBe(1)
    expect(results).toEqual([true, false])
  })

  for (
    const [replacement, next, status] of [
      ["user", { ...initial, user: { ...user, id: 2 }, viewAs }, 200],
      ["operator", { ...initial, user, viewAs: { operatorId: 8, operatorName: null } }, 200],
      ["operator", { ...initial, user, viewAs: { operatorId: 8, operatorName: null } }, 401],
    ] as const
  ) {
    it(`preserves a replacement ${replacement} after a late ${status}`, async () => {
      const response = Promise.withResolvers<Response>()
      globalThis.fetch = () => response.promise
      const leaving = leaveSupportView()
      sessionState.value = next
      response.resolve(Response.json({ success: status === 200 }, { status }))
      const left = await leaving
      expect(sessionState.value).toBe(next)
      expect(signOutChosen.value).toBe(false)
      expect(left).toBe(false)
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
