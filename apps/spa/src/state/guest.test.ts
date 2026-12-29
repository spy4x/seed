import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { refusedAction } from "./guest-refusal.ts"
import {
  deleteGuestAccount,
  hideGuestBanner,
  isGuestBannerHidden,
  isGuestTaskDone,
  markGuestTaskDone,
  nextPacificMidnight,
  startGuest,
} from "./guest.ts"
import { sessionState, type SessionUser, signOutChosen } from "./session.ts"

/** A `Storage` in memory, or one whose every call throws, as a blocked one does. */
function memoryStorage(blocked = false): Storage {
  const items = new Map<string, string>()
  const guard = () => {
    if (blocked) throw new DOMException("blocked", "SecurityError")
  }
  return {
    getItem: (key: string) => (guard(), items.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), void items.set(key, value)),
  } as Storage
}

describe("refusedAction", () => {
  it("names the limited action from the refused request's path", () => {
    expect(refusedAction("/api/groups/0190/invitations")).toBe("invite")
    expect(refusedAction("/api/groups/0190/billing/checkout")).toBe("billing")
    expect(refusedAction("/api/groups/0190/billing/purchase")).toBe("billing")
    expect(refusedAction("/api/groups/import/check")).toBe("upload")
    expect(refusedAction("/api/groups/0190/imports?kind=notes&name=a.csv")).toBe("upload")
    expect(refusedAction("/api/tokens")).toBe("api-token")
    expect(refusedAction("/api/app-credentials")).toBe("api-token")
    expect(refusedAction("/api/push?device=1")).toBe("push")
    expect(refusedAction("/api/notes")).toBeNull()
  })
})

describe("the demo's nightly wipe", () => {
  it("is the next midnight in Los Angeles, in winter and in summer time", () => {
    // 20:00 UTC on 15 January is 12:00 in Los Angeles (UTC-8): midnight is 08:00 UTC next day.
    expect(nextPacificMidnight(new Date("2026-01-15T20:00:00Z")).toISOString())
      .toBe("2026-01-16T08:00:00.000Z")
    // In July Los Angeles is UTC-7.
    expect(nextPacificMidnight(new Date("2026-07-15T20:00:00Z")).toISOString())
      .toBe("2026-07-16T07:00:00.000Z")
  })
})

describe("the guest banner's hide", () => {
  it("is remembered per account, and a blocked storage never hides it", () => {
    const storage = memoryStorage()
    expect(isGuestBannerHidden(7, storage)).toBe(false)
    hideGuestBanner(7, storage)
    expect(isGuestBannerHidden(7, storage)).toBe(true)
    expect(isGuestBannerHidden(8, storage)).toBe(false)

    const blocked = memoryStorage(true)
    hideGuestBanner(7, blocked)
    expect(isGuestBannerHidden(7, blocked)).toBe(false)
  })
})

describe("the guest banner's task", () => {
  it("stays done per account, and a blocked storage never marks it done", () => {
    const storage = memoryStorage()
    expect(isGuestTaskDone(7, storage)).toBe(false)
    markGuestTaskDone(7, storage)
    expect(isGuestTaskDone(7, storage)).toBe(true)
    expect(isGuestTaskDone(8, storage)).toBe(false)
    expect(isGuestBannerHidden(7, storage)).toBe(false)

    const blocked = memoryStorage(true)
    markGuestTaskDone(7, blocked)
    expect(isGuestTaskDone(7, blocked)).toBe(false)
  })
})

describe("starting a guest when the device remembers a user", () => {
  const person = (id: number, guestSince: Date | null = new Date(0)) =>
    ({ id, guestSince, firstName: "Old" }) as SessionUser
  const guest = person(7)
  const fresh = { id: 7, guestSince: "1970-01-01T00:00:00.000Z", firstName: "Fresh" }
  const already = { guest: "already-guest", userId: 7 }
  const failed = { kind: "failed", user: null }
  const kept = { kind: "already-guest", user: guest }

  interface Case {
    name: string
    /** What `POST /api/auth/guest` answers. */
    post: unknown
    /** The status `/api/auth/me` answers with; 0 is a network failure. */
    me: number
    remembered: SessionUser | null
    /** Whom the device remembers once `/api/auth/me` is in flight, when that changed. */
    later?: SessionUser | null
    expected: { kind: string; user: unknown }
  }
  const cases: Case[] = [
    {
      name: "keeps the same guest offline",
      post: already,
      me: 0,
      remembered: guest,
      expected: kept,
    },
    {
      name: "keeps the same guest on a 500",
      post: already,
      me: 500,
      remembered: guest,
      expected: kept,
    },
    {
      name: "keeps the same guest on a 502",
      post: already,
      me: 502,
      remembered: guest,
      expected: kept,
    },
    {
      name: "refuses another guest",
      post: already,
      me: 0,
      remembered: person(8),
      expected: failed,
    },
    {
      name: "refuses a full account",
      post: already,
      me: 0,
      remembered: person(7, null),
      expected: failed,
    },
    {
      name: "fails with nobody remembered",
      post: already,
      me: 0,
      remembered: null,
      expected: failed,
    },
    {
      name: "fails when an older server names no user",
      post: { guest: "already-guest" },
      me: 0,
      remembered: guest,
      expected: failed,
    },
    {
      name: "respects an account change during the read",
      post: already,
      me: 0,
      remembered: guest,
      later: person(8),
      expected: failed,
    },
    {
      name: "respects a sign-out during the read",
      post: already,
      me: 0,
      remembered: guest,
      later: null,
      expected: failed,
    },
    {
      name: "never recalls for a new guest",
      post: { guest: "started" },
      me: 0,
      remembered: guest,
      expected: failed,
    },
    { name: "refuses on a 401", post: already, me: 401, remembered: guest, expected: failed },
    {
      name: "refuses while the second factor is pending",
      post: already,
      me: 202,
      remembered: guest,
      expected: failed,
    },
    {
      name: "prefers the server's profile",
      post: already,
      me: 200,
      remembered: guest,
      expected: { kind: "already-guest", user: fresh },
    },
  ]
  /** Runs `startGuest` against a faked API; `reads` counts the calls to `/api/auth/me`. */
  async function start({ post, me, remembered, later }: Omit<Case, "name" | "expected">) {
    const realFetch = globalThis.fetch
    let reads = 0
    globalThis.fetch = (input) => {
      if (String(input).endsWith("/auth/guest")) return Promise.resolve(Response.json(post))
      reads++
      if (later !== undefined) remembered = later
      if (me === 0) return Promise.reject(new TypeError("offline"))
      const body = me === 200 ? fresh : me === 202 ? { secondFactor: "Pending" } : {}
      return Promise.resolve(Response.json(body, { status: me }))
    }
    try {
      const { kind } = await startGuest(() => remembered)
      return { kind, user: sessionState.value.user, reads }
    } finally {
      globalThis.fetch = realFetch
    }
  }

  for (const { name, expected, ...answers } of cases) {
    it(name, async () => {
      const initial = sessionState.value
      try {
        expect(await start(answers)).toEqual({ ...expected, reads: 1 })
      } finally {
        sessionState.value = initial
      }
    })
  }

  it("leaves a full account's session as it is, without reading it", async () => {
    const initial = sessionState.value
    const user = person(3, null)
    sessionState.value = { ...initial, user }
    try {
      expect(await start({ post: { guest: "signed-in" }, me: 0, remembered: guest }))
        .toEqual({ kind: "signed-in", user, reads: 0 })
    } finally {
      sessionState.value = initial
    }
  })
})

describe("deleting a guest account", () => {
  it("signs the page out as the person's own choice", async () => {
    const realFetch = globalThis.fetch
    const signedIn = sessionState.value
    globalThis.fetch = () => Promise.resolve(Response.json({ success: true }))
    sessionState.value = {
      ...signedIn,
      viewAs: { operatorId: 7, operatorName: "Ada" },
      user: { id: 3 } as typeof signedIn.user,
    }
    try {
      expect(await deleteGuestAccount("DELETE")).toEqual({ ok: true })
      expect(sessionState.value.user).toBeNull()
      expect(sessionState.value.viewAs).toBeUndefined()
      expect(signOutChosen.value).toBe(true)
    } finally {
      globalThis.fetch = realFetch
      sessionState.value = signedIn
      signOutChosen.value = false
    }
  })
})
