/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type Context } from "hono"
import { UserRole } from "@domain/identity"
import { DEV_ADMIN_EMAIL, PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { type AppAuthState, createSignIn } from "../../apps/api/services/sign-in.ts"
import { EmailChangeOutcome } from "../../apps/api/services/email-change.ts"
import {
  createAdmin,
  populationMarker,
  seedDemo,
  SeedRefusedError,
} from "../../apps/worker/demo/seed.ts"
import { wipeDatabase } from "../../apps/worker/demo/wipe.ts"
import { isDemoSeeded, resetDemo } from "../../apps/worker/demo/run.ts"
import { demoDataSeed } from "../../apps/worker/demo/reset.ts"
import { sendEmailCode } from "@server/auth/email-verification.ts"
import { AuthAuditEventType } from "@domain/identity"
import { readLastBackup } from "@server/jobs/admin-system.ts"
import {
  accountOf,
  canSignIn,
  COOKIE_SECRET,
  DAY,
  inRequest,
  OPTIONS,
  PASSWORD,
  PEPPER,
  signUpVisitor,
  SUBSCRIBERS,
  withSchema,
} from "./demo.ts"

/** The public demo's administrators (docs/demo.md), against a real Postgres. */

/** The demo's administrators as the worker reads them from the env, the owner's included. */
const DEMO_ADMINS = { pepper: PEPPER, privatePassword: PASSWORD }
/** Both administrators, as the worker asks for them with the private password set. */
const BOTH = { privateAdmin: true, publicAdmin: true }

Deno.test("the reset seeds the private administrator, who signs in with the API's pepper", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)

    expect(await canSignIn(sql, DEV_ADMIN_EMAIL, PASSWORD)).toBe(true)
    const account = await accountOf(sql, DEV_ADMIN_EMAIL)
    expect(account.role).toBe(UserRole.ADMIN)
    expect(account.provenAt).not.toBeNull()
    // The two administrators are the only operators, so the worker keeps the demo; without the
    // setting the private one is a leaked one.
    expect(await sql`SELECT 1 FROM users WHERE role >= ${UserRole.OPERATOR}`).toHaveLength(2)
    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(true)
    expect(await isDemoSeeded(sql, DAY, { ...BOTH, privateAdmin: false })).toBe(false)
    // No operator history or fake backup: the admin panel shows the demo as it is.
    expect(
      await sql`SELECT 1 FROM auth_audits WHERE event_type = ${AuthAuditEventType.USER_BLOCKED}`,
    ).toHaveLength(0)
    expect(await readLastBackup(sql)).toBeNull()

    // The next reset wipes it and makes it again, with the same password.
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    expect(await canSignIn(sql, DEV_ADMIN_EMAIL, PASSWORD)).toBe(true)
  })
})

Deno.test("the reset seeds the visitors' administrator with its published password", async () => {
  await withSchema(async (sql) => {
    const admins = { pepper: PEPPER, privatePassword: null }
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins }, DAY)

    expect(await canSignIn(sql, PUBLIC_DEMO_ADMIN.email, PUBLIC_DEMO_ADMIN.password)).toBe(true)
    const account = await accountOf(sql, PUBLIC_DEMO_ADMIN.email)
    expect(account.role).toBe(UserRole.ADMIN)
    expect(account.provenAt).not.toBeNull()
    expect(await sql`SELECT 1 FROM auth_keys WHERE email = ${DEV_ADMIN_EMAIL}`).toHaveLength(0)
    const wanted = { privateAdmin: false, publicAdmin: true }
    expect(await isDemoSeeded(sql, DAY, wanted)).toBe(true)
    // Without it the worker counts it as a leaked operator.
    expect(await isDemoSeeded(sql, DAY)).toBe(false)

    // A visitor who demotes it makes the worker seed again.
    await new AppDbBase({ sql }).admin.setRoleByAddress(
      PUBLIC_DEMO_ADMIN.email,
      UserRole.SUPERVISOR,
      "test",
    )
    expect(await isDemoSeeded(sql, DAY, wanted)).toBe(false)
  })
})

Deno.test("a reset that stopped before its last step leaves the demo to be seeded again", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(true)

    // The population exists, but the marker, written last, does not: the reset died part-way.
    await sql`DELETE FROM demo_seeds`
    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(false)

    // A marker of another day's seed is no marker for this day.
    await sql`INSERT INTO demo_seeds (data_seed) VALUES (${demoDataSeed(DAY) + 1})`
    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(false)

    // A reset writes its day's marker twice without error, and the demo counts as seeded.
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(true)
    expect(await sql`SELECT 1 FROM demo_seeds`).toHaveLength(1)
  })
})

Deno.test("the visitors' administrator's session cookie works on the admin host only", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    await signUpVisitor(sql, "visitor@example.net")
    const store = createPostgresAuthStore(sql)
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
    })
    // The API's own app and session parsing, as `index.ts` builds them on the demo, with the
    // account routes a visitor would take the shared account over by.
    const app = await createApiApp({
      write: () => {},
      parseAuth: signIn.auth.parseAuth,
      adminHost: "admin.example.com",
      isPublicDemoAdmin: async (userId) =>
        (await store.findKey(PASSWORD_METHOD, PUBLIC_DEMO_ADMIN.email))?.userId === userId,
      isProxyPeer: () => Promise.resolve(false),
    })
    const signedIn = (c: Context) => c.json({ userId: c.get("auth")?.user.id ?? null })
    app.post("/auth/password/check", async (c) => {
      const { login, password } = await c.req.json()
      await signIn.signIn(c, login, password)
      return c.json({})
    })
    app.get("/auth/me", signedIn)
    for (
      const path of ["/auth/password/change", "/auth/totp/connect/start", "/auth/account/delete"]
    ) {
      app.post(path, signedIn)
    }
    const cookieOf = async (host: string, login: string) => {
      const response = await app.request(`http://${host}/api/auth/password/check`, {
        method: "POST",
        body: JSON.stringify({
          login,
          password: login === PUBLIC_DEMO_ADMIN.email ? PUBLIC_DEMO_ADMIN.password : PASSWORD,
        }),
      })
      return response.headers.get("set-cookie")!.split(";")[0]
    }
    const send = (url: string, cookie: string, method = "POST") =>
      app.request(url, { method, headers: { cookie } })

    const demoAdmin = await cookieOf("admin.example.com", PUBLIC_DEMO_ADMIN.email)
    expect((await send("http://admin.example.com/api/auth/me", demoAdmin, "GET")).status).toBe(200)
    const visitor = await cookieOf("app.example.com", "visitor@example.net")
    for (
      const path of ["/auth/password/change", "/auth/totp/connect/start", "/auth/account/delete"]
    ) {
      const replayed = await send(`http://app.example.com/api${path}`, demoAdmin)
      expect({ path, status: replayed.status, reason: (await replayed.json()).error?.reason })
        .toEqual({ path, status: 401, reason: "DEMO_ADMIN_ELSEWHERE" })
      // The same route answers a visitor of the web app, signed in there.
      expect({ path, status: (await send(`http://app.example.com/api${path}`, visitor)).status })
        .toEqual({ path, status: 200 })
    }
  })
})

Deno.test("with the administrators, any other operator still makes the worker seed again", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    await signUpVisitor(sql, "visitor@example.net")
    await new AppDbBase({ sql }).admin.setRoleByAddress(
      "visitor@example.net",
      UserRole.OPERATOR,
      "test",
    )

    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(false)
  })
})

Deno.test("a demo whose private administrator's address holder is no admin is seeded again", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: DEMO_ADMINS }, DAY)
    // A viewer is no operator, so only the count of admins can tell the demo is broken.
    await new AppDbBase({ sql }).admin.setRoleByAddress(DEV_ADMIN_EMAIL, UserRole.VIEWER, "test")
    expect((await accountOf(sql, DEV_ADMIN_EMAIL)).role).toBe(UserRole.VIEWER)
    expect((await accountOf(sql, PUBLIC_DEMO_ADMIN.email)).role).toBe(UserRole.ADMIN)

    expect(await isDemoSeeded(sql, DAY, BOTH)).toBe(false)
  })
})

/** The real database, but its `admin.setRoleByAddress` answers `answer` of the real answer. */
function withPromotion(
  db: AppDbBase,
  answer: (real: { id: number; previous: UserRole } | null) => unknown,
): AppDbBase {
  const admin = {
    setRoleByAddress: async (address: string, role: UserRole, actor: string) =>
      answer(await db.admin.setRoleByAddress(address, role, actor)),
  }
  return new Proxy(db, {
    get: (target, key) => {
      if (key === "admin") return admin
      const value = Reflect.get(target, key, target)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

Deno.test("the private administrator is refused when the promotion lands on another account", async () => {
  await withSchema(async (sql) => {
    const db = withPromotion(new AppDbBase({ sql }), (real) => real && { ...real, id: real.id + 1 })

    await expect(createAdmin(db, sql, PEPPER, PASSWORD)).rejects.toThrow(SeedRefusedError)
  })
})

Deno.test("the private administrator is refused when the promotion finds nobody", async () => {
  await withSchema(async (sql) => {
    const db = withPromotion(new AppDbBase({ sql }), () => null)

    await expect(createAdmin(db, sql, PEPPER, PASSWORD)).rejects.toThrow(SeedRefusedError)
  })
})

Deno.test("a demo without the private administrator is seeded again once it is configured", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)

    expect(await isDemoSeeded(sql, DAY)).toBe(true)
    expect(await isDemoSeeded(sql, DAY, { privateAdmin: true, publicAdmin: false })).toBe(false)
  })
})

Deno.test("the private administrator is never made from an account a visitor holds", async () => {
  await withSchema(async (sql) => {
    await signUpVisitor(sql, DEV_ADMIN_EMAIL)
    const db = new AppDbBase({ sql })

    await expect(createAdmin(db, sql, PEPPER, `${PASSWORD}x`)).rejects.toThrow(SeedRefusedError)
    expect((await accountOf(sql, DEV_ADMIN_EMAIL)).role).toBe(UserRole.VIEWER)
  })
})

Deno.test("what a visitor can start with a seeded address between the wipe and the seed does not stop the reset", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    // The reset's own steps (`resetDemo`), with the visitor's moment between the wipe and the seed.
    await wipeDatabase(sql)
    const options = { ...OPTIONS, dataSeed: demoDataSeed(DAY) }
    const marker = populationMarker(options.dataSeed)
    const visitors: number[] = []
    for (const [index, email] of [marker, DEV_ADMIN_EMAIL].entries()) {
      // Every way in that takes an address waits for a code mailed there, and nobody reads mail
      // at `example.com`: a password sign-up, a sign-in code, and a signed-in
      // visitor's address change with its code sent.
      expect(await inRequest(sql, (signIn, c) => signIn.requestSignUp(c, email, PASSWORD)))
        .toBe(true)
      await inRequest(sql, (signIn, c) => signIn.requestSignInCode(c, email, null))
      const visitor = await signUpVisitor(sql, `visitor${index}@example.net`)
      visitors.push(visitor)
      expect(
        await inRequest(sql, async (signIn) => {
          const user = await db.user.findOne({ id: visitor })
          return await signIn.requestEmailChange({ user } as AppAuthState, PASSWORD, email)
        }),
      ).toBe(EmailChangeOutcome.Requested)
      await sendEmailCode(db.authStore, visitor, email, () => Promise.resolve())
    }

    await createAdmin(db, sql, PEPPER, PASSWORD)
    expect(await seedDemo(db, sql, options)).toBe(true)
    await sql`INSERT INTO demo_seeds (data_seed) VALUES (${options.dataSeed})`

    // The day's population, the private administrator and the marker are there: the worker is done.
    expect(await isDemoSeeded(sql, DAY, { privateAdmin: true, publicAdmin: false })).toBe(true)
    const owners = await sql<{ userId: number }[]>`
      SELECT user_id FROM auth_keys WHERE method = 'password' AND subject IN ${
      sql([marker, DEV_ADMIN_EMAIL])
    }
    `
    expect(owners).toHaveLength(2)
    expect(owners.some(({ userId }) => visitors.includes(userId))).toBe(false)
  })
})
