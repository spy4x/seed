import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import type { AppAuthState } from "../services/sign-in.ts"
import { refuseViewWrites } from "./view-only.ts"

const viewing: AppAuthState = { ...buildAuthData(), viewAs: { operatorId: 7 } }

/** The API's base path with the refusal in front of every route, as `index.ts` mounts it. */
function appAs(auth: AppAuthState | null) {
  const reached: string[] = []
  const app = new Hono<APIContext>().basePath("/api")
  app.use("*", (c, next) => {
    c.set("auth", auth)
    return next()
  })
  app.use("*", refuseViewWrites)
  app.all("*", (c) => {
    reached.push(`${c.req.method} ${c.req.path}`)
    return c.json({ ok: true })
  })
  return { app, reached }
}

describe("refuseViewWrites", () => {
  it("refuses every writing method of a view-as session with 403 VIEW_ONLY, before the route", async () => {
    const { app, reached } = appAs(viewing)

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = await app.request(`/api/api-tokens`, { method })
      expect([method, response.status]).toEqual([method, 403])
      expect((await response.json()).error).toMatchObject({
        code: "forbidden",
        reason: "VIEW_ONLY",
      })
    }
    expect(reached).toEqual([])
  })

  it("lets a view-as session read", async () => {
    const { app, reached } = appAs(viewing)

    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      await app.request(`/api/groups`, { method })
    }

    expect(reached).toEqual(["GET /api/groups", "HEAD /api/groups", "OPTIONS /api/groups"])
  })

  it("lets a view-as session sign out, and leaves /api/call to the command bus", async () => {
    const { app, reached } = appAs(viewing)

    await app.request(`/api/auth/sign-out`, { method: "POST" })
    await app.request(`/api/call/note.list`, { method: "POST" })

    expect(reached).toEqual(["POST /api/auth/sign-out", "POST /api/call/note.list"])
  })

  it("refuses a view's password change under /api/auth while it lets its sign-out through", async () => {
    const { app, reached } = appAs(viewing)

    const change = await app.request(`/api/auth/password/change`, { method: "POST" })
    await app.request(`/api/auth/sign-out`, { method: "POST" })

    expect(change.status).toBe(403)
    expect((await change.json()).error.reason).toBe("VIEW_ONLY")
    expect(reached).toEqual(["POST /api/auth/sign-out"])
  })

  it("lets an ordinary session and a request without one write", async () => {
    for (const auth of [buildAuthData(), null]) {
      const { app, reached } = appAs(auth)
      expect((await app.request(`/api/api-tokens`, { method: "POST" })).status).toBe(200)
      expect(reached).toEqual(["POST /api/api-tokens"])
    }
  })
})
