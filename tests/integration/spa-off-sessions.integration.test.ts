/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { type Context } from "hono"
import { AppDbBase } from "@server/db/db-base.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import type { UserSignedOutEvent } from "../../apps/api/cqrs/events.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import {
  fakeTotpFailures,
  generousLimits,
  testSignInDevice,
} from "../../apps/api/_testing/auth-routes.ts"
import { COOKIE_SECRET, PASSWORD, PEPPER, signUpVisitor, withSchema } from "./demo.ts"

/** Sessions made with the SPA on, sent after the switch to `SPA=false` (docs/apps.md). */

const WEB_APP = "http://app.example.com"
/** The headers of a request from the web app's own page, which the mutation guards require. */
const SAME_ORIGIN = { origin: WEB_APP, "sec-fetch-site": "same-origin" }

/**
 * The API's own app and session parsing, with the real auth routes as `index.ts` mounts them, and
 * `/groups`, which needs a session. `events` collects what sign-out emits.
 */
async function buildApps(sql: postgres.Sql) {
  const signIn = createSignIn({
    db: new AppDbBase({ sql }),
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  const events: UserSignedOutEvent[] = []
  const appWith = async (spa: boolean) => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: signIn.auth.parseAuth,
      adminHost: "admin.example.com",
      spa,
      isProxyPeer: () => Promise.resolve(false),
    })
    app.route(
      "/auth",
      createAuthRoute({
        signIn,
        emit: (event) => events.push(event),
        mutationGuards: createMutationGuards(WEB_APP),
        rateLimits: createAuthRateLimits(generousLimits),
        totpFailures: fakeTotpFailures([]),
        passwordFailures: fakeTotpFailures([]),
        signInDevice: testSignInDevice,
        emailCodeFailures: fakeTotpFailures([]),
        requestEmailCode: () => Promise.resolve(),
        botCheck: BOT_CHECK_OFF,
        mail: { transport: MailTransport.Console },
      }),
    )
    app.get(
      "/groups",
      signIn.auth.isAuthenticated2FA,
      (c: Context) => c.json({ userId: c.get("auth")?.user.id }),
    )
    return app
  }
  const before = await appWith(true)
  const after = await appWith(false)
  /** Signs in and answers the cookies as the browser sends them back. */
  const signInAs = async (login: string) => {
    const signedIn = await before.request(`${WEB_APP}/api/auth/password/check`, {
      method: "POST",
      headers: { ...SAME_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ login, password: PASSWORD }),
    })
    expect(signedIn.status).toBe(200)
    // The session cookie and the device cookie.
    return signedIn.headers.getSetCookie().map((set) => set.split(";")[0]).join("; ")
  }
  const cookie = await signInAs("visitor@example.net")
  /** A request with the browser's cookies, from the web app's page when `sameOrigin`. */
  const send = (app: typeof before, path: string, method = "GET", sameOrigin = false) =>
    app.request(`${WEB_APP}/api${path}`, {
      method,
      headers: { cookie, ...(sameOrigin ? SAME_ORIGIN : {}) },
    })
  return { before, after, send, signInAs, events }
}

Deno.test("without the SPA a session from before the switch gets 401 and can still sign out", async () => {
  await withSchema(async (sql) => {
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const { before, after, send, events } = await buildApps(sql)
    expect((await send(before, "/groups")).status).toBe(200)

    expect((await send(after, "/groups")).status).toBe(401)
    // Sign-out keeps its same-origin guard without the SPA.
    expect((await send(after, "/auth/sign-out", "POST")).status).toBe(403)
    expect((await send(after, "/auth/sign-out", "POST", true)).status).toBe(200)
    expect(events.map((event) => event.data.userId)).toEqual([userId])
    // The session ended: the same cookie is no session with the SPA back on.
    expect((await send(before, "/groups")).status).toBe(401)
  })
})

Deno.test("without the SPA a guest's session due for renewal is neither renewed nor marked as used", async () => {
  await withSchema(async (sql) => {
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const { before, after, send, signInAs } = await buildApps(sql)
    const otherId = await signUpVisitor(sql, "other@example.net")
    const otherCookie = await signInAs("other@example.net")
    await sql`
      UPDATE auth_sessions SET last_used_at = now() - interval '1 hour'
      WHERE user_id = ${otherId}
    `
    // A guest whose session was last renewed a month ago, and last used an hour ago.
    await sql`UPDATE users SET guest_since = now() WHERE id = ${userId}`
    await sql`
      UPDATE auth_sessions
      SET expires_at = now() + interval '30 days', last_used_at = now() - interval '1 hour'
      WHERE user_id = ${userId}
    `
    // The browser's session: the last one made, after the one of the sign-up.
    const session = async () =>
      (await sql<{ expiresAt: Date; lastUsedAt: Date }[]>`
        SELECT expires_at, last_used_at FROM auth_sessions
        WHERE user_id = ${userId} ORDER BY id DESC LIMIT 1
      `)[0]
    const old = await session()

    expect((await send(after, "/groups")).status).toBe(401)
    // The renewal is awaited; the time of use is not. Another person's request goes after it:
    // once that write lands, this one's would have.
    await before.request(`${WEB_APP}/api/groups`, { headers: { cookie: otherCookie } })
    const otherUsedLately = async () =>
      (await sql`
        SELECT 1 FROM auth_sessions
        WHERE user_id = ${otherId} AND last_used_at > now() - interval '10 minutes'
      `).length > 0
    for (let attempt = 0; attempt < 200 && !await otherUsedLately(); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    expect(await otherUsedLately()).toBe(true)
    expect(await session()).toEqual(old)

    // With the SPA on, the same request renews it to a year.
    expect((await send(before, "/groups")).status).toBe(200)
    expect((await session()).expiresAt.getTime())
      .toBeGreaterThan(old.expiresAt.getTime() + 300 * 24 * 60 * 60_000)
  })
})
