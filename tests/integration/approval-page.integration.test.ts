/// <reference lib="deno.ns" />
import type postgres from "postgres"
import { expect } from "@std/expect"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { SecondFactorStatus, SessionCookie } from "@spy4x/server/sign-in"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { API_TOKENS_MAX, ApiTokenAccess } from "@domain/api-tokens"
import { API_TOKEN_CREATED_MAIL_JOB } from "@server/jobs/api-token-mail.ts"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { APPROVAL_FIELDS } from "@ui/auth/approval-screen.tsx"
import { createApiApp } from "../../apps/api/app.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { refuseViewWrites } from "../../apps/api/middlewares/view-only.ts"
import { createMcpOAuth } from "../../apps/api/routes/mcp-oauth.ts"
import { createApiTokens } from "../../apps/api/services/api-tokens.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createTotpFailures } from "../../apps/api/services/totp-failures.ts"
import { generousLimits } from "../../apps/api/_testing/auth-routes.ts"
import { COOKIE_SECRET, inRequest, PASSWORD, PEPPER, withSchema } from "./demo.ts"
import { createApproval, enrol, totpCode } from "./oauth-approval.ts"

/**
 * The page at `/authorize` against a real Postgres, through the real sign-in and the library's
 * authorization server, behind the API's own middleware: who may approve an app, and what a
 * refusal leaves behind. Only the app's metadata document is not fetched.
 */

const WEB_APP_URL = "https://app.example.com"
const TOKEN_KEY = "integration-test-only-api-token-key-0123456789"
const CLIENT_ID = "https://assistant.example.org/client.json"
const REDIRECT = "https://claude.ai/api/mcp/auth_callback"
const LOOPBACK = "http://127.0.0.1:4567/callback"
const VERIFIER = randomBase64Url(32)
const STATE = "state-only-the-app-knows"
/** What the app calls itself: markup, and the name of something it is not. */
const SELF_NAME = `<img src=x onerror=alert(1)>Seed "official"`
const USER_AGENT = "Browser/1.0"

type App = Awaited<ReturnType<typeof buildApp>>

/** The API's app with the authorization server on it, as `index.ts` mounts it. */
async function buildApp(
  sql: postgres.Sql,
  limits: Partial<Parameters<typeof createAuthRateLimits>[0]> = {},
) {
  const db = new AppDbBase({ sql })
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  const tokens = createApiTokens({
    db,
    key: TOKEN_KEY,
    checkPassword: async (tx, userId, password) =>
      (await signIn.hasPassword(userId, tx))
        ? await signIn.verifyPassword(userId, password, tx)
        : null,
    countPasswordCheck: signIn.countPasswordCheck,
    mayAuditRefusal: () => Promise.resolve(true),
    logError: (message, error) => {
      throw new Error(`${message}: ${error}`)
    },
  })
  const logged: unknown[] = []
  const reported: unknown[] = []
  const app = await createApiApp({
    write: (...data) => void logged.push(...data),
    parseAuth: signIn.auth.parseAuth,
    adminHost: "admin.example.com",
    spa: true,
    isProxyPeer: () => Promise.resolve(true),
  })
  const { app: oauth } = createMcpOAuth({
    sql,
    webAppUrl: WEB_APP_URL,
    clients: {
      load: (clientId) =>
        Promise.resolve(
          clientId === CLIENT_ID
            ? { clientId, clientName: SELF_NAME, redirectUris: [REDIRECT, LOOPBACK] }
            : undefined,
        ),
    },
    trustedHosts: ["assistant.example.org"],
    signIn,
    tokens,
    totpFailures: createTotpFailures({ sql }),
    rateLimits: createAuthRateLimits({ ...generousLimits, ...limits }),
    notes: NOTES_ON,
    reportError: (_c, error) => void reported.push(error),
  })
  app.use("*", refuseViewWrites)
  app.route("/", oauth)
  return { app, logged, reported }
}

interface Person {
  userId: number
  groupId: string
  cookie: string
}

/** A signed-in person with one group. */
async function person(sql: postgres.Sql, email: string): Promise<Person> {
  let cookie = ""
  const signedUp = await inRequest(sql, async (signIn, c) => {
    const result = await signIn.signUp(c, email, PASSWORD)
    cookie = cookiesOf(c.res)
    return result
  })
  const userId = signedUp!.user.id
  // The group the sign-up made.
  const [{ groupId }] = await sql<{ groupId: string }[]>`
    SELECT group_id FROM group_members WHERE user_id = ${userId}
  `
  return { userId, groupId, cookie }
}

const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((set) => set.split(";")[0]).join("; ")

async function group(sql: postgres.Sql, userId: number, name: string): Promise<string> {
  const id = uuidV7()
  await new PostgresGroupRepository(sql).create({ id, name }, userId)
  return id
}

async function query(changes: Record<string, string | null> = {}): Promise<string> {
  const all: Record<string, string | null> = {
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: await pkceChallenge(VERIFIER),
    code_challenge_method: "S256",
    resource: `${WEB_APP_URL}/api/v1/mcp`,
    scope: "read write",
    state: STATE,
    ...changes,
  }
  const kept = Object.entries(all).filter((entry): entry is [string, string] => entry[1] !== null)
  return `/authorize?${new URLSearchParams(kept)}`
}

function open({ app }: App, path: string, cookie = "", origin = WEB_APP_URL) {
  return app.request(`${origin.replace("https:", "http:")}/api${path}`, {
    headers: { cookie, "user-agent": USER_AGENT, "x-real-ip": "198.51.100.7" },
  })
}

/** Sends a form to the public address, as a browser on the page does. */
function post(
  { app }: App,
  path: string,
  fields: Record<string, string>,
  { cookie = "", headers = {} }: { cookie?: string; headers?: Record<string, string> } = {},
) {
  return app.request(`${WEB_APP_URL.replace("https:", "http:")}/api${path}`, {
    method: "POST",
    headers: {
      cookie,
      origin: "null",
      "sec-fetch-site": "same-origin",
      "user-agent": USER_AGENT,
      "x-real-ip": "198.51.100.7",
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(fields),
  })
}

/** Opens the page and answers what its form would send with nothing typed but the password. */
async function formOf(app: App, path: string, { cookie, groupId }: Person) {
  const html = await (await open(app, path, cookie)).text()
  const consent = html.match(/name="consent_id" value="([^"]+)"/)
  if (!consent) {
    throw new Error(`no form on the page: ${html.match(/data-e2e="approval[^"]*"/)?.[0]}`)
  }
  return {
    consent_id: consent[1],
    decision: "approve",
    [APPROVAL_FIELDS.group]: groupId,
    [APPROVAL_FIELDS.access]: String(ApiTokenAccess.READ),
    [APPROVAL_FIELDS.password]: PASSWORD,
  }
}

/** The `data-e2e` names of what the page shows. */
const shown = async (response: Response) =>
  [...(await response.text()).matchAll(/data-e2e="([^"]+)"/g)].map(([, name]) => name)

/** The refusal shows the wait its `Retry-After` names, for waits under two hours. */
async function expectWait(refused: Response) {
  const minutes = Math.ceil(Number(refused.headers.get("retry-after")) / 60)
  expect([refused.status, minutes > 0]).toEqual([429, true])
  const wait = `Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
  expect((await refused.text()).match(/Too many wrong attempts\. ([^<]*)/)?.[1]).toBe(wait)
}

/** Everything an approval writes, so a refusal can be shown to have written none of it. */
async function written(sql: postgres.Sql) {
  const [row] = await sql<{ approvals: number; codes: number; audits: number }[]>`
    SELECT
      (SELECT COUNT(*)::int FROM api_tokens WHERE oauth_client_id IS NOT NULL) AS approvals,
      (SELECT COUNT(*)::int FROM mcp_oauth WHERE kind = 'code') AS codes,
      (SELECT COUNT(*)::int FROM auth_audits
        WHERE event_type = ${AuthAuditEventType.APP_APPROVED}) AS audits
  `
  return { ...row }
}
const NOTHING = { approvals: 0, codes: 0, audits: 0 }

const redeem = (app: App, code: string, redirectUri = REDIRECT, verifier = VERIFIER) =>
  post(app, "/token", {
    grant_type: "authorization_code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    code_verifier: verifier,
    code,
  })

Deno.test("an approved app gets a code for the chosen group and access, and one audited row under its host", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const page = await open(app, path, ada.cookie)
    expect(page.status).toBe(200)
    expect(page.headers.get("cache-control")).toContain("no-store")
    const fields = await formOf(app, path, ada)
    const approved = await post(app, path, {
      ...fields,
      [APPROVAL_FIELDS.access]: String(ApiTokenAccess.WRITE),
    }, ada)
    expect(approved.status).toBe(302)
    const back = new URL(approved.headers.get("location")!)
    expect(back.origin + back.pathname).toBe(REDIRECT)
    expect(back.searchParams.get("state")).toBe(STATE)
    const code = back.searchParams.get("code")!

    const rows = await sql<Record<string, unknown>[]>`
      SELECT id, name, user_id, group_id, access, oauth_client_id, oauth_loopback,
        oauth_client_name, revoked_at, expires_at - created_at AS lasts FROM api_tokens
    `
    expect(rows.length).toBe(1)
    expect(rows[0]).toMatchObject({
      name: "assistant.example.org",
      userId: ada.userId,
      groupId: ada.groupId,
      access: ApiTokenAccess.WRITE,
      oauthClientId: CLIENT_ID,
      oauthLoopback: false,
      oauthClientName: SELF_NAME,
      revokedAt: null,
    })
    const audits = await sql<{ identifier: string; userAgent: string }[]>`
      SELECT identifier, user_agent FROM auth_audits
      WHERE event_type = ${AuthAuditEventType.APP_APPROVED}
    `
    expect(audits.length).toBe(1)
    expect(audits[0].userAgent).toBe(USER_AGENT)
    expect(audits[0].identifier).toContain(String(rows[0].id))
    const mails = await sql<{ aggregateId: string }[]>`
      SELECT aggregate_id FROM outbox_events WHERE event_kind = ${API_TOKEN_CREATED_MAIL_JOB}
    `
    expect(mails.map((mail) => mail.aggregateId)).toEqual([rows[0].id])

    expect((await redeem(app, code, REDIRECT, randomBase64Url(32))).status).toBe(400)
    // A refused attempt spends the code: the person approves again.
    const again = await post(app, path, await formOf(app, path, ada), ada)
    const next = new URL(again.headers.get("location")!).searchParams.get("code")!
    const redeemed = await redeem(app, next)
    expect(redeemed.status).toBe(200)
    const tokens = await redeemed.json()
    expect(tokens).toMatchObject({ token_type: "Bearer", scope: "read write" })

    // Nothing secret in the log or the audit.
    const kept = JSON.stringify([app.logged, await sql`SELECT * FROM auth_audits`])
    for (
      const secret of [code, next, STATE, PASSWORD, tokens.access_token, tokens.refresh_token]
    ) {
      expect(kept).not.toContain(secret)
    }
  })
})

Deno.test("opening the page approves nothing, whatever its address says", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const fields = await formOf(app, await query(), ada)
    expect((await open(app, await query(fields), ada.cookie)).status).toBe(200)
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("a wrong password, a missing one and another person's group give no grant and keep the choices", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    await group(sql, ada.userId, "Work")
    const eve = await person(sql, "eve@example.com")
    const path = await query()
    for (
      const [changes, status] of [
        [{ [APPROVAL_FIELDS.password]: "wrong-Passw0rd!" }, 400],
        [{ [APPROVAL_FIELDS.password]: "" }, 400],
        [{ [APPROVAL_FIELDS.group]: eve.groupId }, 400],
        [{ [APPROVAL_FIELDS.group]: "" }, 400],
      ] as const
    ) {
      const fields = {
        ...await formOf(app, path, ada),
        [APPROVAL_FIELDS.access]: String(ApiTokenAccess.WRITE),
        ...changes,
      }
      const refused = await post(app, path, fields, ada)
      expect([changes, refused.status]).toEqual([changes, status])
      const html = await refused.text()
      expect(html).not.toContain("wrong-Passw0rd!")
      expect(checkedValues(html)).toEqual([
        ...(fields[APPROVAL_FIELDS.group] === ada.groupId ? [ada.groupId] : []),
        String(ApiTokenAccess.WRITE),
      ])
      expect(await written(sql)).toEqual(NOTHING)
    }
    // The same request goes on once the password is right.
    const fields = await formOf(app, path, ada)
    const wrong = await post(app, path, { ...fields, [APPROVAL_FIELDS.password]: "nope" }, ada)
    expect(wrong.status).toBe(400)
    expect((await post(app, path, fields, ada)).status).toBe(302)
  })
})

/** The values of the choices the page has already made for the person. */
const checkedValues = (html: string) =>
  [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([input]) => input)
    .filter((input) => /\schecked\b/.test(input)).map((input) => input.match(/value="([^"]*)"/)![1])

Deno.test("only read is chosen for the person, and a group only when they have one", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const one = await (await open(app, await query(), ada.cookie)).text()
    expect(checkedValues(one)).toEqual([String(ApiTokenAccess.READ)])
    expect(one).toContain(`value="${ada.groupId}"`)
    const work = await group(sql, ada.userId, "Work")
    const two = await (await open(app, await query(), ada.cookie)).text()
    expect(checkedValues(two)).toEqual([String(ApiTokenAccess.READ)])
    expect(two).toContain(`value="${work}"`)
  })
})

Deno.test("an app that asks to read only cannot be given more by a changed form", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query({ scope: "read" })
    const fields = await formOf(app, path, ada)
    const approved = await post(app, path, {
      ...fields,
      [APPROVAL_FIELDS.access]: String(ApiTokenAccess.WRITE),
    }, ada)
    expect(approved.status).toBe(302)
    const [row] = await sql<{ access: number }[]>`SELECT access FROM api_tokens`
    expect(row.access).toBe(ApiTokenAccess.READ)
  })
})

for (const table of [`password_check_failures`, `user_totp`]) {
  Deno.test(`approval gives a usable code when the ${table} refund fails (#2620)`, async () => {
    await withSchema(async (sql) => {
      const app = await buildApp(sql)
      const ada = await person(sql, `ada@example.com`)
      const secret = table === `user_totp` ? await enrol(sql, ada) : null
      const path = await query()
      const fields: Record<string, string> = await formOf(app, path, ada)
      if (secret) fields[APPROVAL_FIELDS.code] = totpCode(secret, Date.now())
      await sql`CREATE FUNCTION reject_refund() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'refund failed'; END $$`
      await sql`CREATE TRIGGER reject_refund BEFORE UPDATE ON ${sql(table)}
        FOR EACH ROW WHEN (NEW.failed_attempts < OLD.failed_attempts) EXECUTE FUNCTION reject_refund()`
      const response = await post(app, path, fields, ada)
      expect(response.status).toBe(302)
      const [counter] = await sql`SELECT failed_attempts FROM ${sql(table)}`
      expect(counter.failedAttempts).toBe(1)
      expect(await written(sql)).toEqual({ approvals: 1, codes: 1, audits: 1 })
      const code = new URL(response.headers.get(`location`)!).searchParams.get(`code`)!
      expect((await redeem(app, code)).status).toBe(200)
      expect((await redeem(app, code)).status).toBe(400)
    })
  })
}

Deno.test("an approval that fails halfway writes nothing, is reported, and can be sent again", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    // The mail is the last thing written.
    await sql`ALTER TABLE outbox_events RENAME TO outbox_events_away`
    const failed = await post(app, path, fields, ada)
    expect(failed.status).toBe(500)
    expect(await shown(failed)).toContain("approval-error")
    expect(app.reported.length).toBe(1)
    expect(await written(sql)).toEqual(NOTHING)
    await sql`ALTER TABLE outbox_events_away RENAME TO outbox_events`
    expect((await post(app, path, fields, ada)).status).toBe(302)
  })
})

Deno.test("wrong passwords here and in personal tokens share one lock", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    const wrong = { ...fields, [APPROVAL_FIELDS.password]: "nope" }
    const statuses: number[] = []
    for (let attempt = 0; attempt < 6; attempt++) {
      statuses.push((await post(app, path, wrong, ada)).status)
    }
    expect(statuses).toEqual([400, 400, 400, 400, 400, 400])
    const locked = await post(app, path, fields, ada)
    await expectWait(locked)
    expect(await written(sql)).toEqual(NOTHING)
    // The sign-in's own check of the same account stands behind the same lock.
    await expect(
      inRequest(sql, (signIn) => signIn.checkPassword(ada.userId, PASSWORD)),
    ).rejects.toThrow()
  })
})

Deno.test("a person with an authenticator app approves only with the password and a code used once", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const secret = await enrol(sql, ada)
    const path = await query()
    const fields = await formOf(app, path, ada)
    const code = totpCode(secret, Date.now())
    const attempt = async (changes: Record<string, string>) => {
      const response = await post(app, path, { ...fields, ...changes }, ada)
      return [response.status, await written(sql)]
    }
    expect(await attempt({})).toEqual([400, NOTHING])
    expect(await attempt({ [APPROVAL_FIELDS.code]: totpCode(secret, Date.now() + 600_000) }))
      .toEqual([400, NOTHING])
    expect(await attempt({ [APPROVAL_FIELDS.code]: code, [APPROVAL_FIELDS.password]: "nope" }))
      .toEqual([400, NOTHING])
    // The wrong password did not spend the code.
    const [status, after] = await attempt({ [APPROVAL_FIELDS.code]: code })
    expect([status, after]).toEqual([302, { approvals: 1, codes: 1, audits: 1 }])

    const next = await formOf(app, path, ada)
    const replayed = await post(app, path, { ...next, [APPROVAL_FIELDS.code]: code }, ada)
    expect(replayed.status).toBe(400)
  })
})

Deno.test("wrong codes end in a lock that refuses the right code too", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const secret = await enrol(sql, ada)
    const path = await query()
    const fields = await formOf(app, path, ada)
    const send = (code: string) => post(app, path, { ...fields, [APPROVAL_FIELDS.code]: code }, ada)
    const wrong = totpCode(secret, Date.now() + 600_000)
    let status = 400
    let attempts = 0
    while (status === 400 && attempts++ < 10) status = (await send(wrong)).status
    expect([status, attempts]).toEqual([429, 7])

    const locked = await send(totpCode(secret, Date.now()))
    await expectWait(locked)
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("a session that owes its second factor, like no session, goes to sign-in and back with the same query", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    const signIn = `/sign-in?${new URLSearchParams({ next: path })}`
    const sentAway = async (cookie: string) => {
      for (
        const response of [
          await open(app, path, cookie),
          await post(app, path, fields, { cookie }),
        ]
      ) {
        expect([response.status, response.headers.get("location")]).toEqual([302, signIn])
        expect(response.headers.get("cache-control")).toBe("no-store")
      }
    }
    await sentAway("")
    await sentAway("sessionIdToken=1:forged.signature")
    await enrol(sql, ada)
    // A session from before the authenticator app says "not required" and still owes the code.
    for (const owed of [SecondFactorStatus.NotRequired, SecondFactorStatus.Pending]) {
      await sql`UPDATE auth_sessions SET second_factor = ${owed} WHERE user_id = ${ada.userId}`
      await sentAway(ada.cookie)
    }
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("an operator who views the app as a person can neither open the page nor approve", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const operator = await person(sql, "operator@example.com")
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator.userId}`
    const path = await query()
    const fields = await formOf(app, path, ada)
    let cookie = ""
    await inRequest(sql, async (signIn, c) => {
      const started = await signIn.startViewAs(c, operator.userId, ada.userId)
      await new SessionCookie({ secret: COOKIE_SECRET, secure: false })
        .set(c, started.session, started.cookieValue)
      cookie = cookiesOf(c.res)
    })
    const opened = await open(app, path, cookie)
    expect([opened.status, opened.headers.get("location")?.split("?")[0]])
      .toEqual([302, "/sign-in"])
    expect((await post(app, path, fields, { cookie })).status).toBe(403)
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("neither a guest nor a person without a password can approve", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    const refused = async (hook: string) => {
      const opened = await open(app, path, ada.cookie)
      expect(await shown(opened)).toContain(hook)
      const sent = await post(app, path, fields, ada)
      expect(sent.status).toBe(403)
      expect(await shown(sent)).toContain(hook)
      expect(await written(sql)).toEqual(NOTHING)
    }
    await sql`UPDATE users SET guest_since = now() WHERE id = ${ada.userId}`
    await refused("approval-noPassword")
    await sql`UPDATE users SET guest_since = NULL WHERE id = ${ada.userId}`
    await sql`UPDATE auth_keys SET method = 'google', secret = NULL WHERE user_id = ${ada.userId}`
    await refused("approval-noPassword")
  })
})

Deno.test("another site can neither send the form nor put the page in a frame", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    for (
      const headers of [
        { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
        { origin: "null", "sec-fetch-site": "cross-site" },
        { origin: "https://evil.example.com", "sec-fetch-site": "same-site" },
      ]
    ) {
      const refused = await post(app, path, fields, { ...ada, headers })
      expect(refused.status).toBe(403)
      expect(refused.headers.get("location")).toBeNull()
    }
    expect(await written(sql)).toEqual(NOTHING)

    // The page itself, a dead end and the page after a wrong password.
    for (
      const response of [
        await open(app, path, ada.cookie),
        await open(app, await query({ client_id: null }), ada.cookie),
        await post(app, path, { ...fields, [APPROVAL_FIELDS.password]: "nope" }, ada),
      ]
    ) {
      const policy = response.headers.get("content-security-policy")!
      expect(policy).toContain("default-src 'none'")
      expect(policy).toContain("frame-ancestors 'none'")
      expect(policy).toContain("font-src 'self'")
      expect(policy).toContain("style-src 'unsafe-inline'")
      // It would stop the redirect back to the app that follows the form.
      expect(policy).not.toContain("form-action")
      expect(response.headers.get("x-frame-options")).toBe("DENY")
      expect(response.headers.get("referrer-policy")).toBe("no-referrer")
      await response.body?.cancel()
    }
  })
})

Deno.test("an unknown app or redirect address is a dead end, never a redirect", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    for (
      const [changes, hook] of [
        [{ client_id: "https://assistant.example.org/gone.json" }, "approval-unreachable"],
        [{ client_id: "https://assistant.example.org:8443/client.json" }, "approval-unreachable"],
        [{ client_id: "https://sub.assistant.example.org/client.json" }, "approval-untrusted"],
        [{ client_id: "https://other.example.org/client.json" }, "approval-untrusted"],
        [{ client_id: "https://other.example.org/a.json", redirect_uri: null }, "approval-broken"],
        [{ client_id: "not-a-uuid" }, "approval-unknown"],
        [{ client_id: uuidV7() }, "approval-unknown"],
        [{ client_id: null }, "approval-broken"],
        [{ redirect_uri: null }, "approval-broken"],
        [{ redirect_uri: "https://evil.example/callback" }, "approval-redirect"],
        [{ redirect_uri: `${REDIRECT}/../steal` }, "approval-redirect"],
      ] as const
    ) {
      const response = await open(app, await query(changes), ada.cookie)
      expect(response.status).toBe(400)
      expect(response.headers.get("location")).toBeNull()
      expect(await shown(response)).toContain(hook)
    }
    const path = await query()
    const fields = await formOf(app, path, ada)
    await sql`DELETE FROM mcp_oauth`
    const expired = await post(app, path, fields, ada)
    expect(expired.headers.get("location")).toBeNull()
    expect(await shown(expired)).toContain("approval-expired")
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("an app that skips PKCE or asks for the plain method gets an error, not the page", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    for (
      const changes of [
        { code_challenge: null },
        { code_challenge_method: "plain" },
        { code_challenge_method: null },
      ] as Record<string, string | null>[]
    ) {
      const response = await open(app, await query(changes), ada.cookie)
      expect(response.status).toBe(302)
      const back = new URL(response.headers.get("location")!)
      expect(back.origin + back.pathname).toBe(REDIRECT)
      expect(back.searchParams.get("error")).toBe("invalid_request")
      expect(back.searchParams.has("code")).toBe(false)
    }
  })
})

Deno.test("what the app says about itself is text on the page, not markup, and never the stored name", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const html = await (await open(app, await query(), ada.cookie)).text()
    expect(html).not.toContain("<img")
    expect(html).toContain("&lt;img src=x onerror=alert(1)")
    expect(html).toContain("assistant.example.org")
    const hostile = await open(
      app,
      await query({ client_id: `https://x.example/"><script>alert(1)</script>` }),
      ada.cookie,
    )
    expect(await hostile.text()).not.toContain("<script>alert")
  })
})

Deno.test("Cancel needs no password, answers access_denied and leaves nothing", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const { consent_id } = await formOf(app, path, ada)
    const cancelled = await post(app, path, { consent_id, decision: "deny" }, ada)
    expect(cancelled.status).toBe(302)
    const back = new URL(cancelled.headers.get("location")!)
    expect(back.origin + back.pathname).toBe(REDIRECT)
    expect(Object.fromEntries(back.searchParams)).toMatchObject({
      error: "access_denied",
      state: STATE,
    })
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("at the limit of live tokens only an app that connects again gets the form", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    const clients = Array.from({ length: API_TOKENS_MAX }, (_, i) => `https://a${i}.example/c.json`)
    for (const clientId of clients) await createApproval(sql, { ...ada, clientId })

    expect(await shown(await open(app, path, ada.cookie))).toContain("approval-limit")
    expect((await post(app, path, fields, ada)).status).toBe(403)

    // One of them is an earlier approval of the same app in the same group.
    await sql`
      UPDATE api_tokens SET oauth_client_id = ${CLIENT_ID} WHERE oauth_client_id = ${clients[0]}
    `
    expect(await shown(await open(app, path, ada.cookie))).toContain("approval-replaces")
    // Among several groups, only that one says so.
    for (const name of ["Aaa", "Zzz"]) await group(sql, ada.userId, name)
    const several = await (await open(app, path, ada.cookie)).text()
    expect([...several.matchAll(/ id="approval-replaces-([^"]+)"/g)].map(([, id]) => id))
      .toEqual([ada.groupId])
    // Several local apps can share one address, so a loopback approval replaces none.
    const local = await query({ redirect_uri: LOOPBACK })
    expect(await shown(await open(app, local, ada.cookie))).toContain("approval-limit")
    expect((await post(app, path, await formOf(app, path, ada), ada)).status).toBe(302)
  })
})

Deno.test("an app on the person's own computer is stored as one", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await person(sql, "ada@example.com")
    const path = await query({ redirect_uri: LOOPBACK })
    expect((await post(app, path, await formOf(app, path, ada), ada)).status).toBe(302)
    const [row] = await sql<{ oauthLoopback: boolean }[]>`SELECT oauth_loopback FROM api_tokens`
    expect(row.oauthLoopback).toBe(true)
  })
})

Deno.test("anonymous callers of /authorize, /token and /revoke are counted by address", async () => {
  await withSchema(async (sql) => {
    const path = await query()
    for (
      const send of [
        (app: App) => open(app, path),
        (app: App) => post(app, path, {}),
        (app: App) => redeem(app, "unknown"),
        (app: App) => post(app, "/revoke", { token: "unknown" }),
      ]
    ) {
      const app = await buildApp(sql, { limit: 2 })
      await send(app)
      expect((await send(app)).status).not.toBe(429)
      const limited = await send(app)
      expect(limited.status).toBe(429)
      expect(limited.headers.get("retry-after")).not.toBeNull()
    }
  })
})

Deno.test("password checks on the page spend the budget every password check has", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql, { strictLimit: 1, windowMs: 300_000 })
    const ada = await person(sql, "ada@example.com")
    const path = await query()
    const fields = await formOf(app, path, ada)
    const wrong = { ...fields, [APPROVAL_FIELDS.password]: "nope" }
    expect((await post(app, path, wrong, ada)).status).toBe(400)
    const spent = await post(app, path, fields, ada)
    await expectWait(spent)
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("the discovery documents name the public addresses, and the admin host has none of it", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const server = await (await open(app, "/.well-known/oauth-authorization-server")).json()
    expect(server).toMatchObject({
      issuer: WEB_APP_URL,
      authorization_endpoint: `${WEB_APP_URL}/authorize`,
      token_endpoint: `${WEB_APP_URL}/token`,
      revocation_endpoint: `${WEB_APP_URL}/revoke`,
      code_challenge_methods_supported: ["S256"],
    })
    const resource = await open(app, "/.well-known/oauth-protected-resource/api/v1/mcp")
    expect(await resource.json()).toMatchObject({
      resource: `${WEB_APP_URL}/api/v1/mcp`,
      authorization_servers: [WEB_APP_URL],
    })
    for (
      const path of [
        await query(),
        "/.well-known/oauth-authorization-server",
        "/.well-known/oauth-protected-resource/api/v1/mcp",
      ]
    ) {
      expect((await open(app, path, "", "https://admin.example.com")).status).toBe(404)
    }
  })
})
