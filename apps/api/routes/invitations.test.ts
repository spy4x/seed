import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import { GroupError, GroupRole, InvitationError } from "@domain/groups"
import { createInvitationCursor } from "@server/groups/invitation-cursor.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import type { APIContext } from "../_types.ts"
import {
  createInvitationRateLimits,
  INVITATIONS_PER_USER,
} from "../features/groups/invitation-rate-limits.ts"
import {
  createGroupInvitationsRoute,
  createInvitationsRoute,
  type InvitationsRouteDependencies,
} from "./invitations.ts"
import { apiError } from "../_testing/api-error.ts"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
const otherGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const invitationId = "9c1e4f5a-2b3c-4d5e-8f90-a1b2c3d4e5f6"
const cursorSecret = "invitation-route-test-secret-0123456789"
const token = "A".repeat(43)
const defaultCursor = await createInvitationCursor(cursorSecret)

function memoryStore(): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

function buildApp(
  overrides: Partial<InvitationsRouteDependencies> = {},
  strictLimit = 1_000,
) {
  const dependencies: InvitationsRouteDependencies = {
    create: () => Promise.reject(new Error("unused")),
    list: () => Promise.resolve({ invitations: [], nextPageKey: null }),
    cursor: defaultCursor,
    revoke: () => Promise.resolve({ revoked: true }),
    preview: () => Promise.reject(new Error("unused")),
    mine: () => Promise.resolve({ invitations: [] }),
    accept: () => Promise.reject(new Error("unused")),
    decline: () => Promise.resolve({ declined: true }),
    rateLimits: createInvitationRateLimits({ windowMs: 60_000, strictLimit, store: memoryStore }),
    ...overrides,
  }
  const app = new Hono<APIContext>()
  app.use("*", async (c, next) => {
    c.set("requestId", "req-invite")
    c.set("auth", buildAuthData({ user: { id: 42 }, session: { userId: 42 } }))
    await next()
  })
  app.route("/groups/:groupId/invitations", createGroupInvitationsRoute(dependencies))
  app.route("/invitations", createInvitationsRoute(dependencies))
  return (path: string, body: unknown, init: { method?: string; crossSite?: boolean } = {}) =>
    app.request(`http://local${path}`, {
      method: init.method ?? "POST",
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin: init.crossSite ? "https://attacker.example" : "http://local",
        "sec-fetch-site": init.crossSite ? "cross-site" : "same-origin",
      },
      body: JSON.stringify(body),
    })
}

describe("invitation routes", () => {
  it("refuses a cross-site accept, create and revoke with 403 before they run", async () => {
    const ran: string[] = []
    const post = buildApp({
      accept: () => Promise.resolve(void ran.push("accept") as never),
      create: () => Promise.resolve(void ran.push("create") as never),
      revoke: () => Promise.resolve(void ran.push("revoke") as never),
    })

    const accept = await post("/invitations/accept", { token }, { crossSite: true })
    const create = await post(`/groups/${groupId}/invitations`, { role: GroupRole.VIEWER }, {
      crossSite: true,
    })
    const revoke = await post(`/groups/${groupId}/invitations/${groupId}`, null, {
      method: "DELETE",
      crossSite: true,
    })

    expect([accept.status, create.status, revoke.status]).toEqual([403, 403, 403])
    expect((await apiError(accept)).reason).toBe("REQUEST_ORIGIN_INVALID")
    expect(ran).toEqual([])
  })

  it("answers a refused address with error.fields.email, and a refused role with no fields", async () => {
    const refuse = (error: GroupError) => buildApp({ create: () => Promise.reject(error) })
    const path = `/groups/${groupId}/invitations`

    const address = await refuse(
      new GroupError("INVALID_REQUEST", "The e-mail address is invalid", {
        email: { code: "email" },
      }),
    )(path, { role: GroupRole.VIEWER })
    const role = await refuse(new GroupError("ROLE_INSUFFICIENT", "You may not invite admins"))(
      path,
      { role: GroupRole.VIEWER },
    )

    expect(address.status).toBe(400)
    expect((await apiError(address)).fields).toEqual({ email: { code: "email" } })
    expect(role.status).toBe(403)
    expect((await apiError(role)).fields).toBeUndefined()
  })

  it("answers an expired invitation with 410 and says it expired", async () => {
    const post = buildApp({
      accept: () =>
        Promise.reject(new InvitationError("INVITATION_EXPIRED", "This invitation has expired")),
    })

    const response = await post("/invitations/accept", { token })

    expect(response.status).toBe(410)
    expect(await apiError(response)).toMatchObject({
      reason: "INVITATION_EXPIRED",
      message: "This invitation has expired",
    })
  })

  it("tells an admin which roles they may invite with", async () => {
    const message = "An admin can invite viewers and editors only; the owner can invite admins"
    const post = buildApp({
      create: () => Promise.reject(new GroupError("ROLE_INSUFFICIENT", message)),
    })

    const response = await post(`/groups/${groupId}/invitations`, { role: GroupRole.ADMIN })

    expect(response.status).toBe(403)
    expect(await apiError(response)).toMatchObject({ reason: "ROLE_INSUFFICIENT", message })
  })

  it("refuses accept attempts past the per-IP budget with 429", async () => {
    let accepted = 0
    const post = buildApp({
      accept: () => {
        accepted++
        return Promise.resolve({ groupId, role: GroupRole.VIEWER, selected: {} as never })
      },
    }, 2)

    const statuses = []
    for (let i = 0; i < 3; i++) statuses.push((await post("/invitations/accept", { token })).status)

    expect(statuses).toEqual([200, 200, 429])
    expect(accepted).toBe(2)
  })

  it("refuses a person's invitations past the hourly budget with 429", async () => {
    let created = 0
    const post = buildApp({
      create: () => {
        created++
        return Promise.resolve({ invitation: {} as never, token, mailSent: false })
      },
    })

    const statuses = []
    for (let i = 0; i <= INVITATIONS_PER_USER; i++) {
      statuses.push((await post(`/groups/${groupId}/invitations`, { role: 1 })).status)
    }

    expect(statuses.filter((status) => status === 201)).toHaveLength(INVITATIONS_PER_USER)
    expect(statuses.at(-1)).toBe(429)
    expect(created).toBe(INVITATIONS_PER_USER)
  })

  it("refuses invalid limit values on GET /groups/:groupId/invitations with 400 INVALID_REQUEST", async () => {
    const request = buildApp()
    for (const limit of ["0", "-1", "101", "abc"]) {
      const response = await request(`/groups/${groupId}/invitations?limit=${limit}`, undefined, {
        method: "GET",
      })
      expect(response.status).toBe(400)
      expect((await apiError(response)).reason).toBe("INVALID_REQUEST")
    }
  })

  it("returns invitations and nextCursor, and passes decoded cursor and limit to list", async () => {
    const createdAt = new Date("2026-10-02T10:00:00.123Z")
    const seen: { limit?: number; after?: { createdAt: Date; id: string } }[] = []
    const request = buildApp({
      list: (query) => {
        seen.push({ limit: query.data.page?.limit, after: query.data.page?.after })
        return Promise.resolve({
          invitations: [],
          nextPageKey: { createdAt, id: invitationId },
        })
      },
    })

    const first = await request(`/groups/${groupId}/invitations?limit=25`, undefined, {
      method: "GET",
    })
    expect(first.status).toBe(200)
    const firstBody = await first.json() as { invitations: unknown[]; nextCursor: string | null }
    expect(firstBody.invitations).toEqual([])
    expect(typeof firstBody.nextCursor).toBe("string")

    const second = await request(
      `/groups/${groupId}/invitations?limit=25&cursor=${encodeURIComponent(firstBody.nextCursor!)}`,
      undefined,
      { method: "GET" },
    )
    expect(second.status).toBe(200)
    expect(seen).toEqual([
      { limit: 25, after: undefined },
      { limit: 25, after: { createdAt, id: invitationId } },
    ])
  })

  it("refuses invalid, tampered, wrong-user and wrong-group cursors with 400 INVALID_CURSOR", async () => {
    const request = buildApp()
    const createdAt = new Date("2026-10-02T10:00:00.123Z")
    const valid = await defaultCursor.encode(42, groupId, { createdAt, id: invitationId })
    const wrongUser = await defaultCursor.encode(99, groupId, { createdAt, id: invitationId })
    const wrongGroup = await defaultCursor.encode(42, otherGroupId, { createdAt, id: invitationId })
    const tampered = `${valid.slice(0, -2)}AA`

    for (const bad of ["not-a-cursor", tampered, wrongUser, wrongGroup]) {
      const response = await request(
        `/groups/${groupId}/invitations?cursor=${encodeURIComponent(bad)}`,
        undefined,
        { method: "GET" },
      )
      expect(response.status).toBe(400)
      expect((await apiError(response)).reason).toBe("INVALID_CURSOR")
    }
  })
})
