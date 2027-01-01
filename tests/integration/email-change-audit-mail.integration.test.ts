/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import type { EmailMessage } from "@spy4x/email/message"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { AuthAuditEventType } from "@domain/identity"
import { sendEmailCode } from "@server/auth/email-verification.ts"
import { EMAIL_CHANGED_MAIL_JOB, emailChangedMailJob } from "@server/jobs/email-changed-mail.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn, type SignIn } from "../../apps/api/services/sign-in.ts"
import { EmailVerifyOutcome } from "../../apps/api/services/email-change.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const BRAND = { webAppUrl: "https://app.example.com" }

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1 })
  const schema = `email_audit_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    connection: { application_name: schema },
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

function buildSignIn(sql: postgres.Sql): SignIn {
  return createSignIn({
    db: new AppDbBase({ sql }),
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
}

function client(signIn: SignIn) {
  const app = new Hono<APIContext>()
  app.use(signIn.auth.parseAuth)
  app.post("/sign-up", async (c) => {
    const { email } = await c.req.json()
    const result = await signIn.signUp(c, email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  app.post("/sign-in", async (c) => {
    const { login, password } = await c.req.json()
    const result = await signIn.signIn(c, login, password)
    return result ? c.json({ secondFactor: result.session.secondFactor }) : c.json({}, 401)
  })
  app.get("/me", signIn.auth.isAuthenticated2FA, (c) => c.json(c.get("auth")!.user))
  app.post("/email/change", signIn.auth.isAuthenticated2FA, async (c) => {
    const { email, password } = await c.req.json()
    return c.json({ outcome: await signIn.requestEmailChange(c.get("auth")!, password, email) })
  })
  app.post("/email/verify", signIn.auth.isAuthenticated2FA, async (c) => {
    const { code } = await c.req.json()
    return c.json({ outcome: await signIn.verifyEmail(c, c.get("auth")!, code) })
  })

  const cookies = new Map<string, string>()
  return async (method: string, path: string, body?: unknown) => {
    const headers = new Headers({ "content-type": "application/json" })
    if (cookies.size) {
      headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "))
    }
    const response = await app.request(`http://local${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";")
      const name = pair.slice(0, pair.indexOf("="))
      const value = pair.slice(pair.indexOf("=") + 1)
      if (value === "") cookies.delete(name)
      else cookies.set(name, value)
    }
    return { status: response.status, body: await response.json() }
  }
}

async function mailedCode(sql: postgres.Sql, email: string, userId: number): Promise<string> {
  let code = ""
  await sendEmailCode(new AppDbBase({ sql }).authStore, userId, email, (_to, sent) => {
    code = sent
    return Promise.resolve()
  })
  return code
}

async function signedUp(signIn: SignIn, email: string) {
  const request = client(signIn)
  const answer = await request("POST", "/sign-up", { email })
  expect(answer.status).toBe(200)
  return { request, userId: answer.body.id as number }
}

async function recordedFor(sql: postgres.Sql, userId: number) {
  const audits = await sql<{ identifier: string | null }[]>`
    SELECT identifier FROM auth_audits
    WHERE user_id = ${userId} AND event_type = ${AuthAuditEventType.EMAIL_CHANGED}
  `
  const notices = await sql<{ id: string; oldEmail: string }[]>`
    SELECT id, old_email AS "oldEmail" FROM email_change_notices WHERE user_id = ${userId}
  `
  const jobs = await sql<OutboxEvent[]>`
    SELECT * FROM outbox_events WHERE event_kind = ${EMAIL_CHANGED_MAIL_JOB}
  `
  return { audits, notices, jobs }
}

Deno.test("email change audit rows and notices across account states", async (t) => {
  await withSchema(async (sql) => {
    const signIn = buildSignIn(sql)
    const db = new AppDbBase({ sql })

    await t.step("confirming a new account's address writes no audit row or notice", async () => {
      const { request, userId } = await signedUp(signIn, "new@example.com")
      const code = await mailedCode(sql, "new@example.com", userId)

      expect((await request("POST", "/email/verify", { code })).body.outcome)
        .toBe(EmailVerifyOutcome.Verified)
      expect(await recordedFor(sql, userId)).toEqual({ audits: [], notices: [], jobs: [] })
    })

    await t.step("refused verifications write no audit row or notice", async () => {
      const { request, userId } = await signedUp(signIn, "bea@example.com")
      await request("POST", "/email/verify", {
        code: await mailedCode(sql, "bea@example.com", userId),
      })
      expect((await request("POST", "/email/verify", { code: "anything" })).body.outcome)
        .toBe(EmailVerifyOutcome.NothingToVerify)

      await request("POST", "/email/change", { email: "bea@next.example", password: PASSWORD })
      await mailedCode(sql, "bea@next.example", userId)
      expect((await request("POST", "/email/verify", { code: "wrong" })).body.outcome)
        .toBe(EmailVerifyOutcome.WrongCode)

      const { request: taken, userId: takenId } = await signedUp(signIn, "taken@example.com")
      await taken("POST", "/email/verify", {
        code: await mailedCode(sql, "taken@example.com", takenId),
      })
      await request("POST", "/email/change", { email: "taken@example.com", password: PASSWORD })
      const code = await mailedCode(sql, "taken@example.com", userId)
      expect((await request("POST", "/email/verify", { code })).body.outcome)
        .toBe(EmailVerifyOutcome.Taken)

      expect(await recordedFor(sql, userId)).toEqual({ audits: [], notices: [], jobs: [] })
    })

    await t.step(
      "a password account with a proven old address logs and queues one mail",
      async () => {
        const { request, userId } = await signedUp(signIn, "ann@example.com")
        await request("POST", "/email/verify", {
          code: await mailedCode(sql, "ann@example.com", userId),
        })
        await request("POST", "/email/change", { email: "ann@new.example", password: PASSWORD })
        const code = await mailedCode(sql, "ann@new.example", userId)

        expect((await request("POST", "/email/verify", { code })).body.outcome)
          .toBe(EmailVerifyOutcome.Verified)
        const recorded = await recordedFor(sql, userId)
        expect(recorded.audits).toEqual([{ identifier: "from=a***@e***.com to=a***@n***.example" }])
        expect(recorded.notices).toHaveLength(1)
        expect(recorded.notices[0].oldEmail).toBe("ann@example.com")
        expect(recorded.jobs).toHaveLength(1)

        const sent: EmailMessage[] = []
        const job = emailChangedMailJob({
          sql,
          brand: BRAND,
          sender: {
            send: (message) => {
              sent.push(message)
              return Promise.resolve({ ok: true, accepted: ["ann@example.com"], duplicates: [] })
            },
          },
          log: () => {},
        })
        await job(recorded.jobs[0])
        expect(sent).toHaveLength(1)
        expect(sent[0].to).toBe("ann@example.com")
        expect(sent[0].subject).toBe("Your sign-in email was changed")
        expect(await sql`SELECT id FROM email_change_notices WHERE user_id = ${userId}`)
          .toHaveLength(0)
        await sql`DELETE FROM outbox_events WHERE event_kind = ${EMAIL_CHANGED_MAIL_JOB}`
      },
    )

    await t.step(
      "a passwordless account with a proven old address logs and queues one mail",
      async () => {
        const { request, userId } = await signedUp(signIn, "oauth@example.com")
        const [key] = await sql<{ id: number }[]>`
          SELECT id FROM auth_keys WHERE user_id = ${userId}
        `
        await db.authStore.proveKey(key.id, new Date())
        await sql`
          UPDATE auth_keys
          SET method = 'oauth:google', subject = 'google-sub-1', secret = NULL
          WHERE id = ${key.id}
        `
        await db.emailChange.save(userId, "oauth@new.example")
        const code = await mailedCode(sql, "oauth@new.example", userId)

        expect((await request("POST", "/email/verify", { code })).body.outcome)
          .toBe(EmailVerifyOutcome.Verified)
        const recorded = await recordedFor(sql, userId)
        expect(recorded.audits).toEqual([{ identifier: "from=o***@e***.com to=o***@n***.example" }])
        expect(recorded.notices).toHaveLength(1)
        expect(recorded.notices[0].oldEmail).toBe("oauth@example.com")
        expect(recorded.jobs).toHaveLength(1)
        await sql`DELETE FROM email_change_notices WHERE user_id = ${userId}`
        await sql`DELETE FROM outbox_events WHERE event_kind = ${EMAIL_CHANGED_MAIL_JOB}`
      },
    )

    await t.step("an account with an unproven old address logs without queueing mail", async () => {
      const { request, userId } = await signedUp(signIn, "unproven@example.com")
      await request("POST", "/email/change", { email: "unproven@new.example", password: PASSWORD })
      const code = await mailedCode(sql, "unproven@new.example", userId)

      expect((await request("POST", "/email/verify", { code })).body.outcome)
        .toBe(EmailVerifyOutcome.Verified)
      expect(await recordedFor(sql, userId)).toEqual({
        audits: [{ identifier: "from=u***@e***.com to=u***@n***.example" }],
        notices: [],
        jobs: [],
      })
    })

    await t.step(
      "a legacy username account with no old address logs to=<new> with no mail",
      async () => {
        const { userId } = await signedUp(signIn, "legacy@example.com")
        await sql`
        UPDATE auth_keys SET subject = 'legacyuser', email = NULL WHERE user_id = ${userId}
      `
        const legacy = client(signIn)
        expect(
          (await legacy("POST", "/sign-in", { login: "legacyuser", password: PASSWORD })).status,
        )
          .toBe(200)
        await legacy("POST", "/email/change", { email: "legacy@new.example", password: PASSWORD })
        const code = await mailedCode(sql, "legacy@new.example", userId)

        expect((await legacy("POST", "/email/verify", { code })).body.outcome)
          .toBe(EmailVerifyOutcome.Verified)
        expect(await recordedFor(sql, userId)).toEqual({
          audits: [{ identifier: "to=l***@n***.example" }],
          notices: [],
          jobs: [],
        })
      },
    )
  })
})

Deno.test("emailChangedMailJob handles send failure, disabled mail, and missing notice rows", async (t) => {
  await withSchema(async (sql) => {
    const [{ id: userId }] = await sql<{ id: number }[]>`
      WITH a AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM a RETURNING id
    `
    const noticeId = uuidV7()
    await sql`
      INSERT INTO email_change_notices (id, user_id, old_email)
      VALUES (${noticeId}, ${userId}, 'secret-old@example.com')
    `
    const event = { aggregateId: noticeId } as OutboxEvent

    await t.step(
      "a failed send logs without the email address, throws, and keeps the row",
      async () => {
        const logs: string[] = []
        const job = emailChangedMailJob({
          sql,
          brand: BRAND,
          sender: {
            send: () =>
              Promise.resolve({
                ok: false,
                error: "smtp down",
                accepted: [],
                rejected: ["secret-old@example.com"],
                duplicates: [],
              }),
          },
          log: (line) => logs.push(line),
        })

        await expect(job(event)).rejects.toThrow("email change notice not sent")
        expect(logs).toEqual(["error: an email change notice was not sent and will be retried"])
        expect(logs.join("\n")).not.toContain("secret-old@example.com")
        expect(await sql`SELECT id FROM email_change_notices WHERE id = ${noticeId}`)
          .toHaveLength(1)
      },
    )

    await t.step("sender: null sends nothing and deletes the notice row", async () => {
      const job = emailChangedMailJob({ sql, brand: BRAND, sender: null, log: () => {} })

      await job(event)
      expect(await sql`SELECT id FROM email_change_notices WHERE id = ${noticeId}`)
        .toHaveLength(0)
    })

    await t.step("a missing notice row is a no-op and sends nothing", async () => {
      let called = false
      const job = emailChangedMailJob({
        sql,
        brand: BRAND,
        sender: {
          send: () => {
            called = true
            return Promise.resolve({ ok: true, accepted: [], duplicates: [] })
          },
        },
        log: () => {},
      })

      await job({ aggregateId: uuidV7() } as OutboxEvent)
      expect(called).toBe(false)
    })
  })
})
