import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { GUEST_REFUSAL_CODE, type User } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { EMPTY_INVITATION_DRAFT } from "@ui/groups/group-invitations.tsx"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)
import { createInvitationsStore, type InvitationFetch } from "./invitations.ts"
import { sessionState } from "./session.ts"
import { guestRefusal } from "./guest-refusal.ts"

const token = "A".repeat(43)

/** A fake API answering `routes["METHOD url"]` with a status and a JSON body; calls recorded. */
function harness(routes: Record<string, [number, unknown]>) {
  const calls: { method: string; url: string; body: unknown }[] = []
  /** The user each request named in `X-Realtime-User`, in order; `null` when it named nobody. */
  const pageUsers: (string | null)[] = []
  let offline = false
  const fetch: InvitationFetch = (url, init) => {
    const method = init?.method ?? "GET"
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    pageUsers.push(new Headers(init?.headers).get("x-realtime-user"))
    if (offline) return Promise.reject(new TypeError("Failed to fetch"))
    const [status, body] = routes[`${method} ${url}`] ?? [404, { error: { message: "No route" } }]
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  }
  return {
    store: createInvitationsStore({ fetch, origin: () => "https://app.example.com" }),
    calls,
    pageUsers,
    goOffline: () => (offline = true),
  }
}

const row = {
  id: "i-1",
  role: GroupRole.EDITOR,
  email: null,
  maxUses: 1,
  uses: 0,
  expiresAt: "2026-10-09T10:00:00.000Z",
  createdBy: { userId: 1, name: "Ann" },
}

describe("invitations store", () => {
  it("sends nothing while a number field of the draft is empty", async () => {
    const { store, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [] }],
    })
    await store.open("g-1")
    for (const empty of [{ maxUses: null }, { expiresInDays: null }]) {
      store.draft.value = { ...EMPTY_INVITATION_DRAFT, ...empty }
      expect(await store.create()).toBe(false)
    }
    expect(calls.filter((call) => call.method === "POST")).toEqual([])
    expect(store.creating.value).toBe(false)
  })

  it("creates from the draft and the price confirmation, shows the link once, clears both and reads the pending list again", async () => {
    const { store, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row] }],
      "POST /api/groups/g-1/invitations": [201, { invitation: row, token, mailSent: true }],
    })
    await store.open("g-1")
    store.draft.value = {
      ...EMPTY_INVITATION_DRAFT,
      email: " friend@example.com ",
      sendEmail: true,
    }
    store.acceptSeatPrice.value = true

    expect(await store.create()).toBe(true)

    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      role: GroupRole.EDITOR,
      expiresInDays: 7,
      maxUses: 1,
      email: "friend@example.com",
      sendEmail: true,
      acceptSeatPrice: true,
    })
    expect(store.created.value).toEqual({
      link: `https://app.example.com/invite/${token}`,
      mailAsked: true,
      mailSent: true,
    })
    expect(store.draft.value).toEqual(EMPTY_INVITATION_DRAFT)
    expect(store.acceptSeatPrice.value).toBe(false)
    expect(calls.filter((call) => call.method === "GET")).toHaveLength(2)

    store.closeGroup()
    expect(store.created.value).toBeNull()
  })

  it("words a refused create by its reason and keeps the plan's refusal", async () => {
    const plan = {
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxMembers",
      limit: 3,
      canUpgrade: true,
    }
    const { store } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [] }],
      "POST /api/groups/g-1/invitations": [402, {
        error: { code: "forbidden", message: "Full", reason: plan.code, details: plan },
      }],
    })
    await store.open("g-1")

    expect(await store.create()).toBe(false)

    expect(english(store.createError.value?.message)).toBe(
      "The group has reached its plan's limit.",
    )
    expect(store.createError.value?.plan).toEqual(plan)
    expect(store.created.value).toBeNull()
  })

  it("keeps whether a refused create names the email field, and not for a refusal about nothing in the form", async () => {
    const refusal = (fields?: unknown) =>
      [400, {
        error: { code: "bad_request", message: "No", reason: "INVALID_REQUEST", fields },
      }] as [number, unknown]
    const routes: Record<string, [number, unknown]> = {
      "GET /api/groups/g-1/invitations": [200, { invitations: [] }],
      "POST /api/groups/g-1/invitations": refusal({ email: { code: "email" } }),
    }
    const { store, goOffline } = harness(routes)
    await store.open("g-1")

    await store.create()
    expect(store.createError.value?.atEmail).toBe(true)

    routes["POST /api/groups/g-1/invitations"] = refusal()
    await store.create()
    expect(store.createError.value?.atEmail).toBeFalsy()

    goOffline()
    await store.create()
    expect(store.createError.value?.atEmail).toBeFalsy()
  })

  it("hands a guest's refused invite to the frame's refusal dialog", async () => {
    const { store } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [] }],
      "POST /api/groups/g-1/invitations": [
        403,
        {
          error: {
            code: "forbidden",
            message: "Add a sign-in method first.",
            reason: GUEST_REFUSAL_CODE,
          },
        },
      ],
    })
    await store.open("g-1")
    try {
      expect(await store.create()).toBe(false)
      expect(guestRefusal.value).toBe("invite")
    } finally {
      guestRefusal.value = null
    }
  })

  it("posts the creator's price confirmation, words the refusal by its code and forgets it when the page closes", async () => {
    const { store, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [] }],
      "POST /api/groups/g-1/invitations": [400, {
        error: {
          code: "bad_request",
          message: "Confirm the price",
          reason: "SEAT_PRICE_NOT_ACCEPTED",
        },
      }],
    })
    await store.open("g-1")

    expect(await store.create()).toBe(false)
    expect(store.createError.value?.code).toBe("SEAT_PRICE_NOT_ACCEPTED")
    expect(store.createError.value?.plan).toBeNull()
    expect(english(store.createError.value?.message)).toBe(
      "Confirm that each new member adds to the group's bill.",
    )

    store.acceptSeatPrice.value = true
    await store.create()
    expect(calls.filter((call) => call.method === "POST").map((call) => call.body))
      .toMatchObject([{ acceptSeatPrice: false }, { acceptSeatPrice: true }])

    store.closeGroup()
    expect(store.acceptSeatPrice.value).toBe(false)
  })

  it("revokes one invitation and drops it from the list, or shows why under its row", async () => {
    const { store } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row, { ...row, id: "i-2" }] }],
      "DELETE /api/groups/g-1/invitations/i-1": [200, { revoked: true }],
      "DELETE /api/groups/g-1/invitations/i-2": [403, {
        error: { code: "forbidden", message: "Only the owner", reason: "ROLE_INSUFFICIENT" },
      }],
    })
    await store.open("g-1")

    expect(await store.revoke("i-1")).toBe(true)
    expect(await store.revoke("i-2")).toBe(false)

    expect(store.invitations.value?.map((r) => r.id)).toEqual(["i-2"])
    expect([...store.revokeErrors.value.keys()]).toEqual(["i-2"])
    expect(english(store.revokeErrors.value.get("i-2"))).toBe(
      "Your role in this group doesn't allow this.",
    )
  })

  it("words a refusal of the shared guards in its own sentence, not in theirs", async () => {
    const { store } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row] }],
      "DELETE /api/groups/g-1/invitations/i-1": [429, {
        error: { code: "rate_limited", message: "Too many requests" },
      }],
    })
    await store.open("g-1")

    expect(await store.revoke("i-1")).toBe(false)

    expect(english(store.revokeErrors.value.get("i-1"))).toBe(
      "Could not complete the invitation request. Try again.",
    )
  })

  // https://github.com/spy4x/seed/issues/2611
  it("revokes a second invitation while the first revoke runs, and sends a repeat once", async () => {
    const { store, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row, { ...row, id: "i-2" }] }],
      "DELETE /api/groups/g-1/invitations/i-1": [429, {
        error: { code: "rate_limited", message: "Too many requests" },
      }],
      "DELETE /api/groups/g-1/invitations/i-2": [200, { revoked: true }],
    })
    await store.open("g-1")

    const all = Promise.all(["i-1", "i-2", "i-1"].map((id) => store.revoke(id)))
    expect([...store.revokingIds.value]).toEqual(["i-1", "i-2"])
    expect(await all).toEqual([false, true, false])

    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.url)).toEqual([
      "/api/groups/g-1/invitations/i-1",
      "/api/groups/g-1/invitations/i-2",
    ])
    expect(store.invitations.value?.map((one) => one.id)).toEqual(["i-1"])
    expect([...store.revokeErrors.value.keys()]).toEqual(["i-1"])
    expect(store.revokingIds.value.size).toBe(0)
  })

  it("loads the next page, deduplicates overlapping rows and guards duplicate calls", async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const calls: string[] = []
    const fetch: InvitationFetch = async (url) => {
      calls.push(url)
      if (url.includes("cursor=c-1")) {
        await pending
        return new Response(
          JSON.stringify({
            invitations: [{ ...row, id: "i-2" }, { ...row, id: "i-3" }],
            nextCursor: null,
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          invitations: [row, { ...row, id: "i-2" }],
          nextCursor: "c-1",
        }),
        { status: 200 },
      )
    }
    const store = createInvitationsStore({ fetch, origin: () => "https://app.example.com" })
    await store.open("g-1")
    expect(store.nextCursor.value).toBe("c-1")

    const first = store.loadMore()
    const duplicate = store.loadMore()
    expect(store.loadingMore.value).toBe(true)
    release()
    await Promise.all([first, duplicate])

    expect(calls).toEqual([
      "/api/groups/g-1/invitations",
      "/api/groups/g-1/invitations?cursor=c-1",
    ])
    expect(store.invitations.value?.map((one) => one.id)).toEqual(["i-1", "i-2", "i-3"])
    expect(store.nextCursor.value).toBeNull()
    expect(store.loadingMore.value).toBe(false)
  })

  it("drops a late loadMore response after closing the group", async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const fetch: InvitationFetch = async (url) => {
      if (url.includes("cursor=c-1")) {
        await pending
        return new Response(
          JSON.stringify({ invitations: [{ ...row, id: "i-2" }], nextCursor: null }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({ invitations: [row], nextCursor: "c-1" }),
        { status: 200 },
      )
    }
    const store = createInvitationsStore({ fetch, origin: () => "https://app.example.com" })
    await store.open("g-1")

    const loading = store.loadMore()
    store.closeGroup()
    release()
    await loading

    expect(store.invitations.value).toBeNull()
    expect(store.nextCursor.value).toBeNull()
    expect(store.loadingMore.value).toBe(false)
  })

  it("replenishes the 101st invitation after revoking the newest 100 without reloading", async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ ...row, id: `i-${i + 1}` }))
    const oldest = { ...row, id: "i-101" }
    const { store, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: firstPage, nextCursor: "c-1" }],
      "GET /api/groups/g-1/invitations?cursor=c-1": [200, {
        invitations: [oldest],
        nextCursor: null,
      }],
      ...Object.fromEntries(
        [...firstPage, oldest].map((item) => [
          `DELETE /api/groups/g-1/invitations/${item.id}`,
          [200, { revoked: true }],
        ]),
      ),
    })

    await store.open("g-1")
    for (const item of firstPage) {
      expect(await store.revoke(item.id)).toBe(true)
    }

    expect(store.invitations.value?.map((one) => one.id)).toEqual(["i-101"])
    expect(store.nextCursor.value).toBeNull()
    expect(calls.filter((call) => call.method === "GET").map((call) => call.url)).toEqual([
      "/api/groups/g-1/invitations",
      "/api/groups/g-1/invitations?cursor=c-1",
    ])

    expect(await store.revoke("i-101")).toBe(true)
    expect(store.invitations.value).toEqual([])
    expect(store.nextCursor.value).toBeNull()
  })

  it("keeps nextCursor and records loadMoreError when replenishing fails", async () => {
    const { store } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row], nextCursor: "c-1" }],
      "GET /api/groups/g-1/invitations?cursor=c-1": [500, { error: { message: "boom" } }],
      "DELETE /api/groups/g-1/invitations/i-1": [200, { revoked: true }],
    })

    await store.open("g-1")
    expect(await store.revoke("i-1")).toBe(true)

    expect(store.invitations.value).toEqual([])
    expect(store.nextCursor.value).toBe("c-1")
    expect(english(store.loadMoreError.value)).toBe("Could not load more invitations")
  })

  it("previews a link and says why it no longer works, worded by its reason", async () => {
    const { store, calls } = harness({
      "POST /api/invitations/preview": [410, {
        error: {
          code: "not_found",
          message: "This invitation has expired",
          reason: "INVITATION_EXPIRED",
        },
      }],
    })

    await store.loadPreview(token)

    expect(calls[0]).toEqual({ method: "POST", url: "/api/invitations/preview", body: { token } })
    expect(english(store.previewError.value)).toBe(
      "This invitation has expired. Ask for a new one.",
    )
    expect(store.preview.value).toBeNull()
  })

  it("forgets a failed incoming read and ignores a late reply after reset", async () => {
    const { store, goOffline } = harness({})
    goOffline()
    await store.loadMine()
    expect(english(store.mineError.value)).toMatch(/reach/)
    const retry = store.loadMine()
    expect(store.mineLoading.value).toBe(true)
    store.reset()
    expect(store.mineLoading.value).toBe(false)
    expect(store.mineError.value).toBeNull()
    await retry
    expect(store.mineError.value).toBeNull()
  })

  it("accepts an invitation sent to the person by its id and drops it from their list", async () => {
    const mine = { id: "i-9", groupId: "g-2", groupName: "Team", inviterName: "Ann" }
    const { store, calls } = harness({
      "GET /api/invitations/mine": [200, { invitations: [mine] }],
      "POST /api/invitations/accept": [200, { groupId: "g-2", role: GroupRole.VIEWER }],
    })
    await store.loadMine()

    expect(await store.accept({ invitationId: "i-9" })).toEqual({
      groupId: "g-2",
      role: GroupRole.VIEWER,
    })

    expect(calls.at(-1)?.body).toEqual({ invitationId: "i-9" })
    expect(store.mine.value).toEqual([])
  })

  it("says the server is out of reach when an answer cannot be sent", async () => {
    const { store, goOffline } = harness({})
    goOffline()

    expect(await store.accept({ token })).toBeNull()

    expect(store.answerError.value?.ref).toBe(token)
    expect(english(store.answerError.value?.message)).toMatch(/reach/)
    expect(store.answering.value).toBeNull()
  })
})

describe("invitations store on a signed-in page", () => {
  afterEach(() => {
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  })

  it("reads as the page's user, and is signed out when the read is refused with 401", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 7 } as User, isMfaRequired: false }
    const { store, pageUsers } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row] }],
      "GET /api/groups/g-2/invitations": [401, { error: { code: "unauthorized", message: "No" } }],
    })

    await store.open("g-1")
    const stillSignedIn = sessionState.value.user?.id
    await store.open("g-2")

    expect(pageUsers).toEqual(["7", "7"])
    expect([stillSignedIn, sessionState.value.user]).toEqual([7, null])
  })

  it("creates and revokes as the page's user, and is signed out when a write is refused with 401", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 7 } as User, isMfaRequired: false }
    const { store, pageUsers, calls } = harness({
      "GET /api/groups/g-1/invitations": [200, { invitations: [row] }],
      "POST /api/groups/g-1/invitations": [201, { invitation: row, token, mailSent: false }],
      "DELETE /api/groups/g-1/invitations/i-1": [
        401,
        { error: { code: "unauthorized", message: "No" } },
      ],
    })
    await store.open("g-1")
    store.draft.value = { ...EMPTY_INVITATION_DRAFT }

    await store.create()
    const signedInAfterCreate = sessionState.value.user?.id
    await store.revoke("i-1")

    expect(calls.map((call) => call.method)).toContain("DELETE")
    expect(pageUsers).toEqual(calls.map(() => "7"))
    expect([signedInAfterCreate, sessionState.value.user]).toEqual([7, null])
  })
})
