/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type Context } from "hono"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { COOKIE_SECRET, PASSWORD, PEPPER, signUpVisitor, withSchema } from "./demo.ts"

/** A session made with the SPA on, sent after the switch to `SPA=false` (docs/apps.md). */

Deno.test("without the SPA a session from before the switch gets 401 and can still sign out", async () => {
  await withSchema(async (sql) => {
    await signUpVisitor(sql, "visitor@example.net")
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
    })
    /** The API's own app and session parsing, with the routes this test needs. */
    const appWith = async (spa: boolean) => {
      const app = await createApiApp({
        write: () => {},
        parseAuth: signIn.auth.parseAuth,
        adminHost: "admin.example.com",
        spa,
        isProxyPeer: () => Promise.resolve(false),
      })
      app.post("/auth/password/check", async (c) => {
        const { login, password } = await c.req.json()
        await signIn.signIn(c, login, password)
        return c.json({})
      })
      app.post("/auth/sign-out", async (c) => {
        await signIn.signOut(c)
        return c.json({ success: true })
      })
      app.get(
        "/groups",
        signIn.auth.isAuthenticated2FA,
        (c: Context) => c.json({ userId: c.get("auth")?.user.id }),
      )
      return app
    }
    const before = await appWith(true)
    const after = await appWith(false)
    const signedIn = await before.request("http://app.example.com/api/auth/password/check", {
      method: "POST",
      body: JSON.stringify({ login: "visitor@example.net", password: PASSWORD }),
    })
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0]
    const send = (app: typeof before, path: string, method = "GET") =>
      app.request(`http://app.example.com/api${path}`, { method, headers: { cookie } })
    expect((await send(before, "/groups")).status).toBe(200)

    expect((await send(after, "/groups")).status).toBe(401)
    expect((await send(after, "/auth/sign-out", "POST")).status).toBe(200)
    // The session ended: the same cookie is no session with the SPA back on.
    expect((await send(before, "/groups")).status).toBe(401)
  })
})
