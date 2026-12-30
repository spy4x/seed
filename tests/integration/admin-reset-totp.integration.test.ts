/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { AuthAuditEventType, UserMFAStatus, UserRole } from "@domain/identity"
import { SIGN_IN_METHOD_MAIL_JOB, signInMethodMailJob } from "@server/jobs/sign-in-method-mail.ts"
import { UserSignedOutEvent } from "../../apps/api/cqrs/events.ts"
import { createAdminUsersRoutes } from "../../apps/api/routes/admin/users.ts"
import { createAdmin } from "../../apps/api/services/admin.ts"
import { browser, buildApp, ORIGIN, PASSWORD, passwordAccount, withSchema } from "./passkey-app.ts"

Deno.test("operator reset removes only a confirmed authenticator, atomically and once", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const closed: number[] = []
    app.app.onError((error, c) => {
      if (error.message.includes("refuse_reset")) return c.text("refused", 500)
      throw error
    })
    app.app.route(
      "/admin",
      createAdminUsersRoutes({
        admin: createAdmin({
          db: app.db,
          pageSize: 2,
          resetByAddress: () => Promise.reject(new Error("not a password reset")),
        }),
        limit: (_c, next) => next(),
        emit: (event) => {
          if (event instanceof UserSignedOutEvent) closed.push(event.data.userId)
        },
        dataExports: () => Promise.resolve([]),
        picture: () => Promise.resolve(null),
        readFile: () => Promise.reject(new Error("not a file request")),
      }),
    )
    const operator = await passwordAccount(app, "operator@example.com")
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.id}`
    const email = "ada@example.com"
    const { id } = await passwordAccount(app, email)
    const reset = (target = id) => operator.visitor.post(`/admin/users/${target}/totp/reset`)
    expect((await reset(operator.id)).status).toBe(403)
    expect((await reset(id + 1)).status).toBe(404)
    expect((await reset()).status).toBe(409)
    await sql`INSERT INTO user_totp (user_id, secret) VALUES (${id}, 'pending')`
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURATION_NOT_FINISHED} WHERE id = ${id}`
    expect((await reset()).status).toBe(409)
    expect(await sql`SELECT confirmed_at FROM user_totp WHERE user_id = ${id}`)
      .toEqual([{ confirmedAt: null }])
    await sql`UPDATE user_totp SET confirmed_at = now() WHERE user_id = ${id}`
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${id}`
    await sql`UPDATE auth_sessions SET second_factor = ${SecondFactorStatus.Completed}
      WHERE user_id = ${id}`
    expect((await browser(app).post("/password/sign-in", { email, password: PASSWORD })).status)
      .toBe(200)
    expect(await sql`SELECT second_factor FROM auth_sessions WHERE user_id = ${id} ORDER BY id`)
      .toEqual([
        { secondFactor: SecondFactorStatus.Completed },
        { secondFactor: SecondFactorStatus.Pending },
      ])
    await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${id})`
    await sql`UPDATE auth_keys SET proven_at = now() WHERE user_id = ${id}`
    await sql`INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh)
      VALUES (${id}, 'phone', 'https://push.example.com', 'auth', 'key')`
    await sql`INSERT INTO auth_challenges (purpose, subject, secret_hash, expires_at)
      VALUES ('app.telegram-link', ${`${id}:binding`}, 'hash', now() + interval '1 hour')`
    const event = AuthAuditEventType.SIGN_IN_METHOD_UNLINKED
    const state = async () =>
      (await sql`SELECT mfa,
        (SELECT count(*)::int FROM user_totp WHERE user_id = ${id} AND confirmed_at IS NOT NULL) AS factors,
        (SELECT count(*)::int FROM auth_sessions WHERE user_id = ${id} AND status = 1) AS sessions,
        (SELECT count(*)::int FROM user_push_tokens WHERE user_id = ${id} AND deleted_at IS NULL) AS devices,
        (SELECT count(*)::int FROM auth_challenges WHERE purpose = 'app.telegram-link') AS links,
        (SELECT count(*)::int FROM auth_audits WHERE event_type = ${event}) AS audits,
        (SELECT count(*)::int FROM sign_in_method_changes) AS changes,
        (SELECT count(*)::int FROM outbox_events WHERE event_kind = ${SIGN_IN_METHOD_MAIL_JOB}) AS jobs
        FROM users WHERE id = ${id}`)[0]
    const before = await state()
    expect(before).toEqual({
      mfa: UserMFAStatus.CONFIGURED,
      factors: 1,
      sessions: 2,
      devices: 1,
      links: 1,
      audits: 0,
      changes: 0,
      jobs: 0,
    })
    for (const role of [UserRole.OPERATOR, UserRole.ADMIN]) {
      await sql`UPDATE users SET role = ${role} WHERE id = ${id}`
      expect((await reset()).status).toBe(403)
      expect(await state()).toEqual(before)
    }
    await sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${id}`
    for (const table of ["auth_audits", "outbox_events"]) {
      await sql`ALTER TABLE ${sql(table)} ADD CONSTRAINT refuse_reset CHECK (false) NOT VALID`
      expect((await reset()).status).toBe(500)
      await sql`ALTER TABLE ${sql(table)} DROP CONSTRAINT refuse_reset`
      expect(await state()).toEqual(before)
    }
    expect(closed).toEqual([])

    const attempts = await Promise.all([reset(), reset()])
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409])
    expect((await reset()).status).toBe(409)
    expect(closed).toEqual([id])
    expect(await state()).toEqual({
      mfa: UserMFAStatus.NOT_CONFIGURED,
      factors: 0,
      sessions: 0,
      devices: 0,
      links: 0,
      audits: 1,
      changes: 1,
      jobs: 1,
    })
    expect(await sql`SELECT user_id, identifier FROM auth_audits WHERE event_type = ${event}`)
      .toEqual([{ userId: id, identifier: `operator:${operator.id} TOTP` }])
    const sent: unknown[] = []
    const job = signInMethodMailJob({
      sql,
      brand: { webAppUrl: ORIGIN },
      sender: {
        send: ({ to, subject }) => {
          sent.push([to, subject])
          return Promise.resolve({ ok: true, accepted: [email], duplicates: [] })
        },
      },
      log: () => {},
    })
    const [queued] =
      await sql`SELECT * FROM outbox_events WHERE event_kind = ${SIGN_IN_METHOD_MAIL_JOB}`
    await job(queued as OutboxEvent)
    expect(sent).toEqual([[email, "TOTP was unlinked from your account"]])
  })
})
