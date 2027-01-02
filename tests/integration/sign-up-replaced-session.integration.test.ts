/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import { AppDbBase } from "@server/db/db-base.ts"
import { issueSignUpCode } from "@server/auth/sign-up-requests.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { SignUpOutcome } from "../../apps/api/services/sign-up.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { withSchema } from "./group-team.ts"
import { notified, sessionsOfRows, subscribeNewest } from "./push-rows.ts"

/**
 * A password sign-up finished in a browser where someone else is still signed in, against a real
 * Postgres. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it
 * fails when they are missing.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"

Deno.test("a finished sign-up on a shared browser ends the first person's session and notifications there (#1748)", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    const signIn = createSignIn({
      db,
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
    })
    const app = new Hono<APIContext>()
    app.use(signIn.auth.parseAuth)
    app.post("/account", async (c) => {
      const signedIn = await signIn.signUp(c, "ada@example.com", PASSWORD)
      return c.json(signedIn!.session)
    })
    app.post("/sign-in", async (c) => {
      const signedIn = await signIn.signIn(c, "ada@example.com", PASSWORD)
      return c.json(signedIn!.session)
    })
    app.post("/request", async (c) => {
      return c.json(await signIn.requestSignUp(c, "bob@example.com", PASSWORD))
    })
    app.post("/verify", async (c) => {
      const result = await signIn.completeSignUp(c, await c.req.text())
      if (result.outcome !== SignUpOutcome.Created) throw new Error(`outcome ${result.outcome}`)
      return c.json(result.signedIn.session)
    })
    /** Posts to `path` with the browser's `cookies`, and keeps in them the ones the answer sets. */
    const post = async (cookies: Map<string, string>, path: string, body?: string) => {
      const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ")
      const response = await app.request(path, { method: "POST", body, headers: { cookie } })
      expect(response.status).toBe(200)
      for (const line of response.headers.getSetCookie()) {
        const [, name, value] = line.match(/^([^=]+)=([^;]*)/)!
        cookies.set(name, value)
      }
      return await response.json()
    }
    const shared = new Map<string, string>()
    const { userId: ada } = await post(shared, "/account")
    const onShared = await subscribeNewest(sql, ada)
    await post(new Map(), "/sign-in")
    const onPhone = await subscribeNewest(sql, ada)
    expect(await notified(sql, ada)).toEqual([onShared.deviceId, onPhone.deviceId].sort())

    // Bob signs up in the shared browser without Ada signing out first.
    await post(shared, "/request")
    const [request] = await sql<{ id: string; email: string }[]>`
      SELECT id, email FROM sign_up_requests`
    const code = await issueSignUpCode(db.authStore, request)
    const bob = await post(shared, "/verify", code)

    expect(await notified(sql, ada)).toEqual([onPhone.deviceId])
    // `notified` skips the rows of an ended session, so this checks that the row itself is removed.
    expect(await sessionsOfRows(sql, ada)).toEqual({ [onPhone.deviceId]: onPhone.sessionId })
    const sessions = await sql<{ id: number }[]>`SELECT id FROM auth_sessions ORDER BY id`
    expect(sessions.map((row) => row.id)).toEqual([onPhone.sessionId, bob.id])
  })
})
