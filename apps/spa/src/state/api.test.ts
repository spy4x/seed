import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { REALTIME_USER_HEADER } from "@spy4x/realtime/operations"
import { GUEST_REFUSAL_CODE, type User } from "@domain/identity"
import { apiFetch } from "./api.ts"
import { guestRefusal } from "./guest-refusal.ts"
import { sessionState } from "./session.ts"

const realFetch = globalThis.fetch

/** A `fetch` that records each request's headers and answers every one with `status` and `body`. */
function answerAll(status: number, body: unknown): Headers[] {
  const sent: Headers[] = []
  globalThis.fetch = ((_url: string, init: RequestInit = {}) => {
    sent.push(new Headers(init.headers))
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    )
  }) as unknown as typeof fetch
  return sent
}

describe("the SPA's REST function names the page's user", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
    guestRefusal.value = null
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  })

  it("on a read and on a write", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 7 } as User, isMfaRequired: false }
    const sent = answerAll(200, {})

    await apiFetch("/api/notifications")
    await apiFetch("/api/tokens", { method: "POST", body: "{}" })

    expect(sent.map((headers) => headers.get(REALTIME_USER_HEADER))).toEqual(["7", "7"])
  })

  it("and tells the frame which action a guest was refused", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 7 } as User, isMfaRequired: false }
    answerAll(403, {
      error: { code: "forbidden", message: "Add a sign-in method", reason: GUEST_REFUSAL_CODE },
    })

    const result = await apiFetch("/api/groups/g-1/invitations", { method: "POST", body: "{}" })

    expect(result.ok).toBe(false)
    expect(guestRefusal.value).toBe("invite")
  })
})
