/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { AuthAuditEventType, UserMFAStatus, UserRole } from "@domain/identity"
import { SessionCookie } from "@spy4x/server/sign-in"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AppDbBase } from "@server/db/db-base.ts"
import { issuePasswordReset } from "@server/auth/password-reset.ts"
import { AdminActionKind, AdminActOutcome, createAdmin } from "../../apps/api/services/admin.ts"
import { createSignIn, type SignIn } from "../../apps/api/services/sign-in.ts"
import { VIEW_AS_MINUTES, ViewAsError } from "../../apps/api/services/view-as.ts"
import { refuseViewWrites } from "../../apps/api/middlewares/view-only.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * A read-only "view as" session against a real Postgres: what starting one writes and
 * refuses, that it reads as the person and writes nothing, that it lasts at most
 * {@link VIEW_AS_MINUTES} however much it is used, and that every way it ends writes one
 * `VIEW_AS_ENDED` row.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const MINUTE = 60_000

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `view_as_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/**
 * A test app over the real sign-in, behind the API's refusal of writes. Sessions last 30 days, as
 * in production, so the library tries to extend a 30-minute view on every request.
 */
function buildApp(sql: postgres.Sql) {
  const signIn: SignIn = createSignIn({
    db: new AppDbBase({ sql }),
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 30 * 24 * 60,
    totpIssuer: "example.test",
  })
  const cookie = new SessionCookie({ secret: COOKIE_SECRET, secure: false })
  const app = new Hono<APIContext>().basePath("/api")
  app.use(signIn.auth.parseAuth)
  app.use(refuseViewWrites)
  app.post("/sign-up", async (c) => {
    const { email } = await c.req.json()
    const result = await signIn.signUp(c, email, PASSWORD)
    return result ? c.json(result.session) : c.json({ error: "refused" }, 401)
  })
  // What step 2's route will do on the app host: start the view and set its cookie.
  app.post("/view-as", async (c) => {
    const { operatorId, userId } = await c.req.json()
    try {
      const started = await signIn.startViewAs(c, operatorId, userId)
      await cookie.set(c, started.session, started.cookieValue)
      return c.json({ id: started.session.id })
    } catch (error) {
      if (error instanceof ViewAsError) return c.json({ refused: error.code }, 409)
      throw error
    }
  })
  app.get("/me", signIn.auth.isAuthenticated2FA, (c) => {
    const { user, viewAs } = c.get("auth")!
    return c.json({ userId: user.id, viewAs: viewAs ?? null })
  })
  app.post("/end", signIn.auth.isAuthenticated2FA, async (c) => {
    const { id } = await c.req.json()
    return c.json({ ended: await signIn.endSession(c, c.get("auth")!, id) })
  })
  app.post("/end-others", signIn.auth.isAuthenticated2FA, async (c) => {
    return c.json({ ended: await signIn.endOtherSessions(c, c.get("auth")!) })
  })
  app.post("/auth/sign-out", async (c) => {
    await signIn.signOut(c)
    return c.json({ success: true })
  })
  app.post("/password", signIn.auth.isAuthenticated2FA, async (c) => {
    const { password, newPassword, signOutOthers } = await c.req.json()
    const done = await signIn.changePassword(
      c,
      c.get("auth")!,
      password,
      newPassword,
      signOutOthers,
    )
    return c.json({ ok: done !== null })
  })
  const request = (path: string, init: { body?: unknown; cookie?: string; method?: string } = {}) =>
    app.request(`http://local/api${path}`, {
      method: init.method ?? "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "203.0.113.42",
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  return { signIn, request }
}

type App = ReturnType<typeof buildApp>

function cookieOf(response: Response): string {
  const header = response.headers.get("set-cookie")
  if (!header) throw new Error("the response set no cookie")
  return header.split(";")[0]
}

interface Person {
  userId: number
  sessionId: number
  cookie: string
}

async function signUp(app: App, email: string): Promise<Person> {
  const response = await app.request("/sign-up", { body: { email } })
  expect(response.status).toBe(200)
  const session = await response.json()
  return { userId: session.userId, sessionId: session.id, cookie: cookieOf(response) }
}

/** An operator, and Ada, the ordinary person the operator views. */
async function operatorAndAda(sql: postgres.Sql, app: App) {
  const operator = await signUp(app, "op@example.com")
  await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.userId}`
  const ada = await signUp(app, "ada@example.com")
  return { operator, ada }
}

async function startView(app: App, operatorId: number, userId: number) {
  const response = await app.request("/view-as", { body: { operatorId, userId } })
  expect(response.status).toBe(200)
  return { id: (await response.json()).id as number, cookie: cookieOf(response) }
}

async function auditsOf(sql: postgres.Sql, userId: number, type: AuthAuditEventType) {
  return await sql<{ identifier: string }[]>`
    SELECT identifier FROM auth_audits WHERE user_id = ${userId} AND event_type = ${type}
  `
}

async function endRows(sql: postgres.Sql, userId: number): Promise<string[]> {
  return (await auditsOf(sql, userId, AuthAuditEventType.VIEW_AS_ENDED)).map((row) =>
    row.identifier
  )
}

Deno.test("starting a view makes the person's session, its view row and one start row naming the operator", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)

    const view = await startView(app, operator.userId, ada.userId)

    const [session] = await sql`SELECT user_id, status FROM auth_sessions WHERE id = ${view.id}`
    expect(session).toEqual({ userId: ada.userId, status: 1 })
    expect(await sql`SELECT user_id, operator_id FROM view_as_sessions`).toEqual([
      { userId: ada.userId, operatorId: operator.userId },
    ])
    expect(await auditsOf(sql, ada.userId, AuthAuditEventType.VIEW_AS_STARTED)).toEqual([
      { identifier: `operator:${operator.userId}` },
    ])
  })
})

Deno.test("a view reads as the person and carries the operator", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)

    const response = await app.request("/me", { method: "GET", cookie: view.cookie })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      userId: ada.userId,
      viewAs: { operatorId: operator.userId },
    })
    // The person's own session reads as a normal one.
    const own = await app.request("/me", { method: "GET", cookie: ada.cookie })
    expect((await own.json()).viewAs).toBeNull()
  })
})

Deno.test("a view of a person with an authenticator app can read", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${ada.userId}`

    const view = await startView(app, operator.userId, ada.userId)

    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(200)
  })
})

Deno.test("starting a view is refused, writing nothing, for self, an operator, a missing, blocked or deleted person", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const peer = await signUp(app, "peer@example.com")
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${peer.userId}`
    const blocked = await signUp(app, "blocked@example.com")
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${blocked.userId}`
    const deleted = await signUp(app, "deleted@example.com")
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${deleted.userId}`
    const sessionsBefore = (await sql`SELECT count(*)::int AS n FROM auth_sessions`)[0].n

    const refusals = []
    for (
      const userId of [operator.userId, peer.userId, 2 ** 31 - 1, blocked.userId, deleted.userId]
    ) {
      const response = await app.request("/view-as", {
        body: { operatorId: operator.userId, userId },
      })
      refusals.push([response.status, (await response.json()).refused])
    }
    // An ordinary person cannot start a view either.
    const byAda = await app.request("/view-as", {
      body: { operatorId: ada.userId, userId: peer.userId },
    })
    refusals.push([byAda.status, (await byAda.json()).refused])

    expect(refusals).toEqual([
      [409, "SELF"],
      [409, "OPERATOR_TARGET"],
      [409, "NOT_FOUND"],
      [409, "BLOCKED"],
      [409, "NOT_FOUND"],
      [409, "NOT_OPERATOR"],
    ])
    expect((await sql`SELECT count(*)::int AS n FROM auth_sessions`)[0].n).toBe(sessionsBefore)
    expect(await sql`SELECT * FROM view_as_sessions`).toEqual([])
    expect(
      await sql`SELECT * FROM auth_audits WHERE event_type = ${AuthAuditEventType.VIEW_AS_STARTED}`,
    ).toEqual([])
  })
})

Deno.test("a view writes nothing over REST: a password change is refused with VIEW_ONLY", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)
    const [before] = await sql`SELECT secret FROM auth_keys WHERE user_id = ${ada.userId}`

    const response = await app.request("/password", {
      cookie: view.cookie,
      body: { password: PASSWORD, newPassword: "N3w-passw0rd!", signOutOthers: true },
    })

    expect(response.status).toBe(403)
    expect((await response.json()).error.reason).toBe("VIEW_ONLY")
    expect(await sql`SELECT secret FROM auth_keys WHERE user_id = ${ada.userId}`)
      .toEqual([before])
    expect(await sql`SELECT status FROM auth_sessions WHERE id = ${ada.sessionId}`)
      .toEqual([{ status: 1 }])
  })
})

Deno.test("a view lasts at most 30 minutes from its start, however much it is used", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const started = Date.now()
    const view = await startView(app, operator.userId, ada.userId)
    const expiryOf = async () =>
      ((await sql`SELECT expires_at FROM auth_sessions WHERE id = ${view.id}`)[0]
        .expiresAt as Date).getTime()
    const expiry = await expiryOf()
    expect(expiry).toBeLessThanOrEqual(Date.now() + VIEW_AS_MINUTES * MINUTE)
    expect(expiry).toBeGreaterThanOrEqual(started + (VIEW_AS_MINUTES - 1) * MINUTE)

    // With a 30-day session length the library extends a session this close to its end.
    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(200)
    expect(await expiryOf()).toBe(expiry)

    await sql`UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE id = ${view.id}`
    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(401)
  })
})

Deno.test("the expiry sweep ends a view with one end row, and a second sweep writes none", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)
    await sql`UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE id = ${view.id}`

    await app.signIn.expireSessions()
    await app.signIn.expireSessions()

    expect(await endRows(sql, ada.userId)).toEqual([`operator:${operator.userId}`])
    expect(await sql`SELECT * FROM view_as_sessions`).toEqual([])
  })
})

Deno.test("signing out of a view ends it with one end row and no sign-out row", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)

    const response = await app.request("/auth/sign-out", { cookie: view.cookie })

    expect(response.status).toBe(200)
    expect(await endRows(sql, ada.userId)).toEqual([`operator:${operator.userId}`])
    expect(await auditsOf(sql, ada.userId, AuthAuditEventType.SIGNED_OUT)).toEqual([])
    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(401)
  })
})

Deno.test("the person ending a view from their devices writes one end row", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const one = await startView(app, operator.userId, ada.userId)

    await app.request("/end", { cookie: ada.cookie, body: { id: one.id } })
    expect(await endRows(sql, ada.userId)).toEqual([`operator:${operator.userId}`])

    const other = await startView(app, operator.userId, ada.userId)
    await app.request("/end-others", { cookie: ada.cookie })
    expect(await endRows(sql, ada.userId)).toHaveLength(2)
    expect((await app.request("/me", { method: "GET", cookie: other.cookie })).status).toBe(401)
  })
})

Deno.test("a password change that ends the other sessions ends a view with one end row", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)

    const response = await app.request("/password", {
      cookie: ada.cookie,
      body: { password: PASSWORD, newPassword: "N3w-passw0rd!", signOutOthers: true },
    })

    expect(await response.json()).toEqual({ ok: true })
    expect(await endRows(sql, ada.userId)).toEqual([`operator:${operator.userId}`])
    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(401)
  })
})

Deno.test("a view's socket check marks neither the person seen nor the session used", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)
    const long_ago = new Date(`2026-01-01T00:00:00Z`)
    await sql`UPDATE users SET last_seen_at = NULL`
    await sql`UPDATE auth_sessions SET last_used_at = ${long_ago}`
    const seen = async (userId: number) =>
      (await sql`SELECT last_seen_at FROM users WHERE id = ${userId}`)[0].lastSeenAt

    expect(await app.signIn.entitledSession(view.id)).not.toBeNull()
    // The operator's own socket check goes after the view's: once it lands, the view's would have.
    expect(await app.signIn.entitledSession(operator.sessionId)).not.toBeNull()
    for (let attempt = 0; attempt < 20 && (await seen(operator.userId)) === null; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    expect(await seen(operator.userId)).not.toBeNull()
    expect(await seen(ada.userId)).toBeNull()
    const [session] = await sql`SELECT last_used_at FROM auth_sessions WHERE id = ${view.id}`
    expect(session.lastUsedAt).toEqual(long_ago)
  })
})

Deno.test("deleting the operator ends their views", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const view = await startView(app, operator.userId, ada.userId)

    // A group restricts the delete of its owner, so it goes first.
    await sql`DELETE FROM groups WHERE owner_user_id = ${operator.userId}`
    await sql`DELETE FROM users WHERE id = ${operator.userId}`

    expect(await endRows(sql, ada.userId)).toEqual([`operator:${operator.userId}`])
    expect((await app.request("/me", { method: "GET", cookie: view.cookie })).status).toBe(401)
  })
})

function buildAdminHarness(sql: postgres.Sql) {
  const db = new AppDbBase({ sql })
  const admin = createAdmin({
    db,
    pageSize: 20,
    resetByAddress: () =>
      Promise.resolve({
        allowed: true,
        remaining: 10,
        retryAfterMs: 0,
        resetAfterMs: 0,
        limit: 10,
      }),
  })
  const app = buildApp(sql)
  const extra = new Hono<APIContext>().basePath("/api")
  extra.use(app.signIn.auth.parseAuth)
  extra.post("/admin-act", async (c) => {
    const { actorId, actorRole, targetId, action, role } = await c.req.json()
    return c.json(
      await admin.act(
        c,
        { user: { id: actorId, role: actorRole } },
        targetId,
        action,
        role === undefined ? {} : { role },
      ),
    )
  })
  extra.post("/open-view-as", async (c) => {
    const { cookieValue } = await c.req.json()
    const ok = await app.signIn.openViewAs(c, cookieValue)
    return c.json({ ok })
  })
  extra.post("/delete-account", app.signIn.auth.isAuthenticated2FA, async (c) => {
    return c.json(await app.signIn.deleteAccount(c, c.get("auth")!))
  })
  const call = (path: string, body: unknown, cookie?: string) =>
    extra.request(`http://local/api${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "203.0.113.42",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    })
  const startRawView = async (operatorId: number, userId: number) => {
    const dummy = new Hono<APIContext>()
    let cookieValue = ""
    let sessionId = 0
    dummy.post("/", async (c) => {
      const started = await app.signIn.startViewAs(c, operatorId, userId)
      cookieValue = started.cookieValue
      sessionId = started.session.id
      return c.text("ok")
    })
    const res = await dummy.request("http://local/", { method: "POST" })
    expect(res.status).toBe(200)
    return { sessionId, cookieValue }
  }
  return { app, db, call, startRawView }
}

Deno.test("blocking, demoting, ending sessions, or resetting TOTP for an operator ends their views", async () => {
  await withSchema(async (sql) => {
    const { app, db, call } = buildAdminHarness(sql)
    const { operator, ada } = await operatorAndAda(sql, app)
    const boss = await signUp(app, "boss@example.com")
    await sql`UPDATE users SET role = ${UserRole.ADMIN} WHERE id = ${boss.userId}`

    // Demoting between operator roles keeps the view active.
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${operator.userId}`
    const kept = await startView(app, operator.userId, ada.userId)
    const keptRes = await call("/admin-act", {
      actorId: boss.userId,
      actorRole: UserRole.ADMIN,
      targetId: operator.userId,
      action: AdminActionKind.ChangeRole,
      role: UserRole.OPERATOR,
    })
    expect((await keptRes.json()).outcome).toBe(AdminActOutcome.Done)
    expect((await app.request("/me", { method: "GET", cookie: kept.cookie })).status).toBe(200)
    expect(await endRows(sql, ada.userId)).toEqual([])

    // Demoting below operator ends the view in the same transaction.
    const demoteRes = await call("/admin-act", {
      actorId: boss.userId,
      actorRole: UserRole.ADMIN,
      targetId: operator.userId,
      action: AdminActionKind.ChangeRole,
      role: UserRole.VIEWER,
    })
    expect((await demoteRes.json()).outcome).toBe(AdminActOutcome.Done)
    expect(await endRows(sql, ada.userId)).toHaveLength(1)
    expect((await app.request("/me", { method: "GET", cookie: kept.cookie })).status).toBe(401)

    // Blocking ends the operator's view.
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.userId}`
    const blockedView = await startView(app, operator.userId, ada.userId)
    const blockRes = await call("/admin-act", {
      actorId: boss.userId,
      actorRole: UserRole.ADMIN,
      targetId: operator.userId,
      action: AdminActionKind.Block,
    })
    expect((await blockRes.json()).outcome).toBe(AdminActOutcome.Done)
    expect(await endRows(sql, ada.userId)).toHaveLength(2)
    expect((await app.request("/me", { method: "GET", cookie: blockedView.cookie })).status).toBe(
      401,
    )

    // EndSessions ends the operator's view.
    await sql`UPDATE users SET blocked_at = NULL WHERE id = ${operator.userId}`
    const endedView = await startView(app, operator.userId, ada.userId)
    const endRes = await call("/admin-act", {
      actorId: boss.userId,
      actorRole: UserRole.ADMIN,
      targetId: operator.userId,
      action: AdminActionKind.EndSessions,
    })
    expect((await endRes.json()).outcome).toBe(AdminActOutcome.Done)
    expect(await endRows(sql, ada.userId)).toHaveLength(3)
    expect((await app.request("/me", { method: "GET", cookie: endedView.cookie })).status).toBe(401)

    // ResetTotp ends the operator's view.
    await sql`
      INSERT INTO user_totp (user_id, secret, confirmed_at)
      VALUES (${operator.userId}, 'secret', now())
    `
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${operator.userId}`
    const totpView = await startView(app, operator.userId, ada.userId)
    const totpRes = await call("/admin-act", {
      actorId: boss.userId,
      actorRole: UserRole.ADMIN,
      targetId: operator.userId,
      action: AdminActionKind.ResetTotp,
    })
    expect((await totpRes.json()).outcome).toBe(AdminActOutcome.Done)
    expect(await endRows(sql, ada.userId)).toHaveLength(4)
    expect((await app.request("/me", { method: "GET", cookie: totpView.cookie })).status).toBe(401)

    // setUserRoleByAddress keeps views for operator-to-operator changes and ends them below operator.
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${operator.userId}`
    const cliView = await startView(app, operator.userId, ada.userId)
    await db.admin.setRoleByAddress("op@example.com", UserRole.OPERATOR, "cli:user-role")
    expect((await app.request("/me", { method: "GET", cookie: cliView.cookie })).status).toBe(200)
    await db.admin.setRoleByAddress("op@example.com", UserRole.VIEWER, "cli:user-role")
    expect(await endRows(sql, ada.userId)).toHaveLength(5)
    expect((await app.request("/me", { method: "GET", cookie: cliView.cookie })).status).toBe(401)
  })
})

Deno.test("an operator signing out, ending other sessions, changing or resetting password, or deleting their account ends their views", async () => {
  await withSchema(async (sql) => {
    const { app, db, call } = buildAdminHarness(sql)
    const { operator, ada } = await operatorAndAda(sql, app)

    // Signing out as the operator ends their views.
    const signOutView = await startView(app, operator.userId, ada.userId)
    expect((await app.request("/auth/sign-out", { cookie: operator.cookie })).status).toBe(200)
    expect(await endRows(sql, ada.userId)).toHaveLength(1)
    expect((await app.request("/me", { method: "GET", cookie: signOutView.cookie })).status).toBe(
      401,
    )

    // Sign back in for endOtherSessions.
    const opSignIn = await app.request("/sign-up", { body: { email: "op2@example.com" } })
    expect(opSignIn.status).toBe(200)
    const op2 = await opSignIn.json()
    const op2Cookie = cookieOf(opSignIn)
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${op2.userId}`
    const othersView = await startView(app, op2.userId, ada.userId)
    expect((await app.request("/end-others", { cookie: op2Cookie })).status).toBe(200)
    expect(await endRows(sql, ada.userId)).toHaveLength(2)
    expect((await app.request("/me", { method: "GET", cookie: othersView.cookie })).status).toBe(
      401,
    )

    // Password change with signOutOthers: true ends the operator's views.
    const pwView = await startView(app, op2.userId, ada.userId)
    const changed = await app.request("/password", {
      cookie: op2Cookie,
      body: { password: PASSWORD, newPassword: "N3w-passw0rd!", signOutOthers: true },
    })
    expect((await changed.json()).ok).toBe(true)
    expect(await endRows(sql, ada.userId)).toHaveLength(3)
    expect((await app.request("/me", { method: "GET", cookie: pwView.cookie })).status).toBe(401)

    // Password reset ends the operator's views.
    const resetView = await startView(app, op2.userId, ada.userId)
    const issued = await issuePasswordReset(db.authStore, "op2@example.com")
    expect(issued).not.toBeNull()
    expect(await app.signIn.resetPassword("op2@example.com", issued!.code, "An0ther-pass!")).toBe(
      true,
    )
    expect(await endRows(sql, ada.userId)).toHaveLength(4)
    expect((await app.request("/me", { method: "GET", cookie: resetView.cookie })).status).toBe(401)

    // Account deletion ends the operator's views.
    const op3SignIn = await app.request("/sign-up", { body: { email: "op3@example.com" } })
    const op3 = await op3SignIn.json()
    const op3Cookie = cookieOf(op3SignIn)
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${op3.userId}`
    // Drop the default group so account deletion has no blockers.
    await sql`DELETE FROM groups WHERE owner_user_id = ${op3.userId}`
    const delView = await startView(app, op3.userId, ada.userId)
    const delRes = await call("/delete-account", {}, op3Cookie)
    expect((await delRes.json()).deleteAfter).toBeTruthy()
    expect(await endRows(sql, ada.userId)).toHaveLength(5)
    expect((await app.request("/me", { method: "GET", cookie: delView.cookie })).status).toBe(401)
  })
})

Deno.test("a direct DB block, soft-delete, or demotion of the operator ends the view on parseAuth, openViewAs, and entitledSession", async () => {
  await withSchema(async (sql) => {
    const { app, call, startRawView } = buildAdminHarness(sql)
    const { operator, ada } = await operatorAndAda(sql, app)

    // 1. Direct DB block checked by parseAuth.
    const blockedView = await startView(app, operator.userId, ada.userId)
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${operator.userId}`
    expect((await app.request("/me", { method: "GET", cookie: blockedView.cookie })).status).toBe(
      401,
    )
    expect(await endRows(sql, ada.userId)).toHaveLength(1)
    expect(await sql`SELECT * FROM view_as_sessions WHERE session_id = ${blockedView.id}`).toEqual(
      [],
    )

    // 2. Direct DB soft-delete checked by openViewAs.
    await sql`UPDATE users SET blocked_at = NULL WHERE id = ${operator.userId}`
    const rawDeleted = await startRawView(operator.userId, ada.userId)
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${operator.userId}`
    const openRes = await call("/open-view-as", { cookieValue: rawDeleted.cookieValue })
    expect(await openRes.json()).toEqual({ ok: false })
    expect(openRes.headers.getSetCookie()).toEqual([])
    expect(await endRows(sql, ada.userId)).toHaveLength(2)
    expect(
      await sql`SELECT * FROM view_as_sessions WHERE session_id = ${rawDeleted.sessionId}`,
    ).toEqual([])

    // 3. Direct DB demotion checked by entitledSession.
    await sql`UPDATE users SET deleted_at = NULL WHERE id = ${operator.userId}`
    const demotedView = await startView(app, operator.userId, ada.userId)
    await sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${operator.userId}`
    expect(await app.signIn.entitledSession(demotedView.id)).toBeNull()
    expect(await endRows(sql, ada.userId)).toHaveLength(3)
    expect(await sql`SELECT * FROM view_as_sessions WHERE session_id = ${demotedView.id}`).toEqual(
      [],
    )
  })
})
