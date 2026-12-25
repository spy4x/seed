/// <reference lib="deno.ns" />
import type postgres from "postgres"
import { Hono } from "hono"
import { expect } from "@std/expect"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { SessionCookie } from "@spy4x/server/sign-in"
import { sha256Hex } from "@spy4x/platform/tokens"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import { APP_CREDENTIALS_MAX } from "@domain/api-tokens"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import {
  APP_CREDENTIALS_MAIL_JOB,
  appCredentialsMailJob,
} from "@server/jobs/app-credentials-mail.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import {
  createAdminApiTokens,
  createAdminApiTokensRoutes,
} from "../../apps/api/routes/admin/api-tokens.ts"
import type { AppAuthState } from "../../apps/api/services/sign-in.ts"
import {
  type App,
  approve,
  auditsOf,
  buildApp,
  call,
  cookiesOf,
  createClient,
  mcpStatus,
  type Person,
  person,
  redeem,
  REDIRECT,
  REQUEST,
  sentBy,
} from "./app-credentials.ts"
import { COOKIE_SECRET, inRequest, withSchema } from "./demo.ts"

/**
 * A person's app credentials against a real Postgres, through their own routes and the
 * operator's: who may create and delete them, how many, and where the secret never shows up.
 */

const { APP_CREDENTIALS_CREATED, APP_CREDENTIALS_DELETED, APP_REVOKED } = AuthAuditEventType

/** What a create wrote, so a refusal can be shown to have written none of it. */
async function written(sql: postgres.Sql) {
  const [row] = await sql<{ rows: number; mails: number; audits: number }[]>`
    SELECT (SELECT count(*)::int FROM app_credentials) AS rows,
      (SELECT count(*)::int FROM outbox_events
        WHERE event_kind = ${APP_CREDENTIALS_MAIL_JOB}) AS mails,
      (SELECT count(*)::int FROM auth_audits WHERE event_type = ${APP_CREDENTIALS_CREATED}) AS audits
  `
  return { ...row }
}
const NOTHING = { rows: 0, mails: 0, audits: 0 }

/** A create's status and the reason it was refused for. */
async function refused(app: App, { cookie }: Person, body: unknown = REQUEST) {
  const response = await call(app, cookie, "POST", "", body)
  return [response.status, (await response.json()).error?.reason]
}

Deno.test("a create answers the secret once, and only its digest is kept anywhere", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const response = await call(app, ada.cookie, "POST", "", { ...REQUEST, name: "  My  bot " })
    expect(response.status).toBe(201)
    expect(response.headers.get("cache-control")).toBe("no-store")
    const { credentials, secret } = await response.json()
    expect(credentials).toMatchObject({ redirectUri: REDIRECT })
    expect(Object.keys(credentials).sort()).toEqual(["createdAt", "id", "name", "redirectUri"])
    expect(isUuid(credentials.id, 7)).toBe(true)
    expect(secret.length).toBeGreaterThanOrEqual(22)

    const [row] = await sql<{ secretHash: string }[]>`SELECT * FROM app_credentials`
    expect(row.secretHash).toBe(await sha256Hex(secret))
    expect(await written(sql)).toEqual({ rows: 1, mails: 1, audits: 1 })

    const listed = await call(app, ada.cookie)
    expect(await listed.json()).toEqual({ credentials: [credentials] })
    const kept = JSON.stringify([
      app.logged,
      app.reported,
      row,
      await sql`SELECT * FROM auth_audits`,
      await sql`SELECT * FROM outbox_events`,
    ])
    expect(kept).not.toContain(secret)
    expect(JSON.stringify([app.logged, await sql`SELECT * FROM auth_audits`]))
      .not.toContain(row.secretHash)
  })
})

Deno.test("a create without the right password, or by an account that has none, writes nothing", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    expect(await refused(app, ada, { ...REQUEST, password: "wrong" }))
      .toEqual([400, "PASSWORD_INVALID"])
    expect(await refused(app, ada, { ...REQUEST, password: undefined }))
      .toEqual([400, "INVALID_REQUEST"])
    await sql`UPDATE auth_keys SET method = 'google', secret = NULL WHERE user_id = ${ada.userId}`
    expect(await refused(app, ada)).toEqual([400, "PASSWORD_INVALID"])
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("wrong passwords at a create lock the account's password, and then the right one waits", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    for (let tries = 0; tries < 6; tries++) {
      expect(await refused(app, ada, { ...REQUEST, password: "wrong" }))
        .toEqual([400, "PASSWORD_INVALID"])
    }
    expect(await refused(app, ada)).toEqual([429, "PASSWORD_LOCKED"])
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("a signed-out visitor, a guest and an operator who views the app as a person cannot create", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const operator = await person(sql, "operator@example.com")
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.userId}`
    expect((await call(app, "", "POST", "", REQUEST)).status).toBe(401)

    let cookie = ""
    await inRequest(sql, async (signIn, c) => {
      const started = await signIn.startViewAs(c, operator.userId, ada.userId)
      await new SessionCookie({ secret: COOKIE_SECRET, secure: false })
        .set(c, started.session, started.cookieValue)
      cookie = cookiesOf(c.res)
    })
    expect(await refused(app, { ...ada, cookie })).toEqual([403, "VIEW_ONLY"])

    await sql`UPDATE users SET guest_since = now() WHERE id = ${ada.userId}`
    expect(await refused(app, ada)).toEqual([403, "GUEST_NEEDS_SIGN_IN_METHOD"])
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("a person holds at most the cap of credentials, even when creates race", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const bob = await person(sql, "bob@example.com")
    for (let i = 0; i < APP_CREDENTIALS_MAX - 1; i++) {
      await sql`
        INSERT INTO app_credentials (id, user_id, name, redirect_uri, secret_hash)
        VALUES (${uuidV7()}, ${ada.userId}, 'Filler', ${REDIRECT}, ${"0".repeat(64)})
      `
    }
    // No insert gets through until every create waits: without the person's lock, each of them has
    // counted the same nine by then.
    // Each request records "last seen" without waiting for it. For a new person that write would
    // wait for the row the first create locked, and be counted, so record it here first.
    await app.db.userSeen.touch(ada.userId)
    const answers = await sql.begin(async (tx) => {
      await tx`LOCK TABLE app_credentials IN SHARE MODE`
      const creates = Array.from({ length: 4 }, () => refused(app, ada))
      for (let tries = 0;; tries++) {
        const [{ waiting }] = await sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND application_name = current_setting('application_name')
        `
        if (waiting === creates.length) return { creates }
        if (tries > 1000) throw new Error("the creates never all waited for a lock")
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    }).then(({ creates }) => Promise.all(creates))
    expect(answers.map(([status]) => status).sort()).toEqual([201, 409, 409, 409])
    expect(answers.find(([status]) => status === 409)![1]).toBe("TOO_MANY_CREDENTIALS")
    expect((await written(sql)).rows).toBe(APP_CREDENTIALS_MAX)
    // Another person's room is their own.
    await createClient(app, bob)
  })
})

Deno.test("nobody lists or deletes another person's credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const bob = await person(sql, "bob@example.com")
    const client = await createClient(app, ada)
    expect(await (await call(app, bob.cookie)).json()).toEqual({ credentials: [] })
    for (const id of [client.id, uuidV7(), "not-an-id"]) {
      const response = await call(app, bob.cookie, "DELETE", `/${id}`)
      expect([response.status, (await response.json()).error.reason])
        .toEqual([404, "CREDENTIALS_NOT_FOUND"])
    }
    expect((await written(sql)).rows).toBe(1)
    expect(await auditsOf(sql, ada.userId, APP_CREDENTIALS_DELETED)).toEqual([])
  })
})

Deno.test("a create and a delete are audited, naming the credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const { id } = await createClient(app, ada)
    expect(await (await call(app, ada.cookie, "DELETE", `/${id}`)).json()).toEqual({
      success: true,
    })
    expect((await call(app, ada.cookie, "DELETE", `/${id}`)).status).toBe(404)
    expect(await auditsOf(sql, ada.userId, APP_CREDENTIALS_CREATED))
      .toEqual([`${id} name=My assistant`])
    expect(await auditsOf(sql, ada.userId, APP_CREDENTIALS_DELETED))
      .toEqual([`${id} reason=owner name=My assistant`])
  })
})

Deno.test("a delete that cannot end the approvals deletes nothing", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const redeemed = await redeem(app, await approve(app, client.id, ada), sentBy(client))
    const { access_token } = await redeemed.json()
    await sql`ALTER TABLE api_tokens ADD CONSTRAINT stuck CHECK (revoked_at IS NULL)`
    expect((await call(app, ada.cookie, "DELETE", `/${client.id}`)).status).toBe(500)
    expect((await written(sql)).rows).toBe(1)
    expect(await auditsOf(sql, ada.userId, APP_CREDENTIALS_DELETED)).toEqual([])
    expect(await mcpStatus(app, access_token)).toBe(200)
  })
})

Deno.test("a password change ends the approvals and leaves the credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const redeemed = await redeem(app, await approve(app, client.id, ada), sentBy(client))
    const { access_token } = await redeemed.json()
    await app.db.apiTokens.revoke({ userId: ada.userId }, "password-change")
    expect(await mcpStatus(app, access_token)).toBe(401)
    expect((await written(sql)).rows).toBe(1)
    await approve(app, client.id, ada)
  })
})

Deno.test("an account deleted for good takes its credentials with it", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    await createClient(app, ada)
    await sql`DELETE FROM groups WHERE owner_user_id = ${ada.userId}`
    await sql`DELETE FROM users WHERE id = ${ada.userId}`
    expect((await written(sql)).rows).toBe(0)
  })
})

Deno.test("the owner's proven address gets a mail that names neither the Client ID nor the secret", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const sent: EmailMessage[] = []
    const logged: string[] = []
    const job = appCredentialsMailJob({
      sql,
      sender: {
        send: (message: EmailMessage) => (
          sent.push(message), Promise.resolve({ ok: true, accepted: [message.to], duplicates: [] })
        ),
      } as unknown as EmailSender,
      brand: { webAppUrl: "https://app.example.com" },
      log: (line) => void logged.push(line),
    })
    const event = { aggregateId: client.id } as OutboxEvent
    await job(event)
    expect(sent).toEqual([])
    expect(logged.length).toBe(1)

    await sql`INSERT INTO auth_email_owners (email, user_id) VALUES ('ada@example.com', ${ada.userId})`
    await sql`UPDATE auth_keys SET proven_at = now() WHERE user_id = ${ada.userId}`
    await job(event)
    expect(sent.map((mail) => mail.to)).toEqual(["ada@example.com"])
    expect(sent[0].text).toContain("My assistant")
    expect(sent[0].text).toContain("assistant.example.org")
    for (const hidden of [client.id, client.secret]) {
      expect(JSON.stringify(sent)).not.toContain(hidden)
    }

    await call(app, ada.cookie, "DELETE", `/${client.id}`)
    await job(event)
    expect(sent.length).toBe(1)
  })
})

/** The operator's routes, acting as `actor`. */
function adminCall(app: App, actor: { userId: number }, role = UserRole.OPERATOR) {
  const admin = new Hono<APIContext>()
  admin.use(async (c, next) => {
    c.set("auth", { user: { id: actor.userId, role } } as unknown as AppAuthState)
    await next()
  })
  admin.route(
    "/",
    createAdminApiTokensRoutes({
      limit: async (_c, next) => await next(),
      emit: () => {},
      service: createAdminApiTokens({ db: app.db }),
    }),
  )
  return async (method: string, path: string) => {
    const response = await admin.request(`http://admin.example.com/app-credentials${path}`, {
      method,
    })
    return { status: response.status, body: await response.json() }
  }
}

Deno.test("an operator lists every live person's credentials by page, with their owner and no digest", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const operator = await person(sql, "operator@example.com")
    const ada = await person(sql, "ada@example.com")
    const gone = await person(sql, "gone@example.com")
    const client = await createClient(app, ada)
    await createClient(app, gone)
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${gone.userId}`
    const { status, body } = await adminCall(app, operator)("GET", "")
    expect(status).toBe(200)
    expect(body).toMatchObject({ total: 1, page: 1, pageSize: 25 })
    expect(body.credentials).toEqual([{
      id: client.id,
      name: "My assistant",
      redirectUri: REDIRECT,
      createdAt: expect.any(String),
      owner: { id: ada.userId, firstName: "", lastName: "", email: "ada@example.com" },
    }])
    expect((await adminCall(app, operator)("GET", "?page=2")).body)
      .toMatchObject({ credentials: [], total: 1, page: 2 })
  })
})

Deno.test("an operator deletes a person's credentials, which ends the app's access and names the operator", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const operator = await person(sql, "operator@example.com")
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.userId}`
    const ada = await person(sql, "ada@example.com")
    const client = await createClient(app, ada)
    const redeemed = await redeem(app, await approve(app, client.id, ada), sentBy(client))
    const { access_token } = await redeemed.json()
    const own = await createClient(app, operator)
    const admin = adminCall(app, operator)

    expect((await admin("POST", `/${own.id}/delete`)).status).toBe(403)
    expect((await admin("POST", `/${uuidV7()}/delete`)).status).toBe(404)
    expect((await admin("POST", "/not-an-id/delete")).status).toBe(404)
    expect(await admin("POST", `/${client.id}/delete`)).toEqual({ status: 200, body: { ok: true } })

    expect(await mcpStatus(app, access_token)).toBe(401)
    expect(await auditsOf(sql, ada.userId, APP_CREDENTIALS_DELETED))
      .toEqual([`${client.id} reason=operator:${operator.userId} name=My assistant`])
    expect((await auditsOf(sql, ada.userId, APP_REVOKED)).length).toBe(1)
    const left = await sql<{ id: string }[]>`SELECT id FROM app_credentials`
    expect(left.map(({ id }) => id)).toEqual([own.id])
  })
})

Deno.test("an operator cannot delete another operator's credentials", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const [operator, peer] = [
      await person(sql, "operator@example.com"),
      await person(sql, "peer@example.com"),
    ]
    await sql`UPDATE users SET role = ${UserRole.OPERATOR}`
    const client = await createClient(app, peer)
    expect((await adminCall(app, operator)("POST", `/${client.id}/delete`)).status).toBe(403)
    expect((await written(sql)).rows).toBe(1)
  })
})
