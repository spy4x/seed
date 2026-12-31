/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import { contextStorage } from "hono/context-storage"
import postgres from "postgres"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { createAuthorizationServer } from "@spy4x/server/mcp-oauth"
import { PostgresOAuthStore } from "@spy4x/server/mcp-oauth/postgres-store"
import { API_TOKENS_MAX, ApiTokenAccess } from "@domain/api-tokens"
import { GroupRole } from "@domain/groups"
import { AuthAuditEventType } from "@domain/identity"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { apiTokenCreatedMailJob } from "@server/jobs/api-token-mail.ts"
import { ApprovalOAuthStore } from "../../apps/api/services/mcp-oauth-store.ts"
import { withSchema } from "./demo.ts"
import { createApproval, OAUTH_CLIENT_ID } from "./oauth-approval.ts"

const RESOURCE = "https://app.example.com/api/v1/mcp"
const REDIRECT = "https://client.example.org/callback"
const VERIFIER = "v".repeat(43)
/** A client whose credentials a person typed in: its id is a UUID, not an address. */
const HAND_MADE_CLIENT_ID = "0190c7a0-0000-7000-8000-000000000001"

/** The library's authorization server over the store that keeps approvals true. */
function oauthApp(
  sql: postgres.Sql,
  options: Partial<Parameters<typeof createAuthorizationServer>[0]> = {},
): Hono {
  const { app } = createAuthorizationServer({
    issuer: "https://app.example.com",
    resources: [RESOURCE],
    store: new ApprovalOAuthStore({ sql }),
    scopes: ["read", "write"],
    confirmOwner: () => false,
    ...options,
  })
  return new Hono().use(contextStorage()).route("/", app)
}

interface Person {
  userId: number
  groupId: string
}

async function person(sql: postgres.Sql, userId: number): Promise<Person> {
  await sql`INSERT INTO auth_users (id) OVERRIDING SYSTEM VALUE VALUES (${userId})`
  await sql`INSERT INTO users (id, first_name, last_name) VALUES (${userId}, 'Ada', '')`
  return { userId, groupId: await group(sql, userId) }
}

async function group(sql: postgres.Sql, userId: number): Promise<string> {
  const id = uuidV7()
  await new PostgresGroupRepository(sql).create({ id, name: "Family" }, userId)
  return id
}

/** An approval and the code its client gets, not redeemed yet. */
async function approve(
  sql: postgres.Sql,
  owner: Person,
  { clientId = OAUTH_CLIENT_ID, loopback = false, mark = "" }: {
    clientId?: string
    loopback?: boolean
    /** What the library puts before a credential of a client with a secret. */
    mark?: string
  } = {},
) {
  const id = await createApproval(sql, { ...owner, clientId, loopback })
  const code = mark + randomBase64Url(32)
  await new PostgresOAuthStore({ sql }).saveCode(await sha256Hex(code), {
    grantId: uuidV7(),
    clientId,
    redirectUri: REDIRECT,
    codeChallenge: await pkceChallenge(VERIFIER),
    resource: RESOURCE,
    scope: "read write",
    subject: id,
    expiresAt: Date.now() + 60_000,
  })
  return { id, code, clientId }
}

function post(app: Hono, path: string, fields: Record<string, string>) {
  return app.request(`https://app.example.com${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "app/1.0",
      "x-real-ip": "198.51.100.7",
    },
    body: new URLSearchParams(fields),
  })
}

const redeem = (
  app: Hono,
  { code, clientId }: { code: string; clientId: string },
  verifier = VERIFIER,
) =>
  post(app, "/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_verifier: verifier,
    code,
  })

const refresh = (app: Hono, refreshToken: string, clientId = OAUTH_CLIENT_ID) =>
  post(app, "/token", {
    grant_type: "refresh_token",
    client_id: clientId,
    refresh_token: refreshToken,
  })

/** An approval in use: approved, then exchanged for tokens. */
async function connect(
  sql: postgres.Sql,
  app: Hono,
  owner: Person,
  options?: { clientId?: string; loopback?: boolean },
) {
  const approval = await approve(sql, owner, options)
  const response = await redeem(app, approval)
  expect(response.status).toBe(200)
  const tokens = await response.json() as { access_token: string; refresh_token: string }
  return { ...approval, access: tokens.access_token, refresh: tokens.refresh_token }
}

/** Every approval that ended, in order: which one, and the reason its audit row gives. */
async function ended(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ identifier: string }[]>`
    SELECT identifier FROM auth_audits WHERE event_type = ${AuthAuditEventType.APP_REVOKED}
    ORDER BY id
  `
  return rows.map(({ identifier }) => {
    const [, id, reason] = identifier.match(/^(\S+) group=\S+ access=\w+ reason=(\S+) name=/)!
    return `${id} ${reason}`
  })
}

async function live(sql: postgres.Sql, ...ids: string[]): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM api_tokens WHERE revoked_at IS NULL AND id IN ${sql(ids)}
  `
  return ids.filter((id) => rows.some((row) => row.id === id))
}

/** Whether the library still knows the tokens of the grant. */
async function grantKnown(sql: postgres.Sql, accessToken: string): Promise<boolean> {
  const store = new PostgresOAuthStore({ sql })
  return await store.findAccessToken(await sha256Hex(accessToken)) !== undefined
}

Deno.test("MCP OAuth grants and revocations persist across Postgres pools", async () => {
  await withSchema(async (sql) => {
    const writer = new PostgresOAuthStore({ sql })
    const createdAt = Date.now()
    const grant = {
      grantId: uuidV7(),
      clientId: "https://client.example.org/client.json",
      resource: "https://api.example.org/mcp",
      scope: "notes:read",
      createdAt,
      expiresAt: createdAt + 3_600_000,
    }
    expect(await writer.listGrants()).toEqual([])
    expect(await writer.saveGrant(grant)).toBe(true)

    const pool = postgres({
      ...buildPostgresOptions(requireDbConnection()),
      database: sql.options.database ?? undefined,
      transform: postgres.camel,
    })
    try {
      const other = new PostgresOAuthStore({ sql: pool })
      expect(await other.listGrants()).toEqual([grant])
      await other.revokeGrant(grant.grantId, grant.expiresAt)
      expect(await writer.listGrants()).toEqual([])
      expect(await writer.saveGrant(grant)).toBe(false)
    } finally {
      await pool.end({ timeout: 5 })
    }
  })
})

for (const clientId of [OAUTH_CLIENT_ID, HAND_MADE_CLIENT_ID]) {
  Deno.test(`an app that revokes its access ends the approval once, however often it asks (client ${clientId})`, async () => {
    await withSchema(async (sql) => {
      const app = oauthApp(sql)
      const ada = await person(sql, 1)
      const other = await connect(sql, app, { ...ada, groupId: await group(sql, 1) }, { clientId })
      const { id, access, refresh } = await connect(sql, app, ada, { clientId })

      // Both kinds of token end the same grant, some of these at the same moment.
      const statuses = await Promise.all(
        [refresh, access, refresh, access].map(async (token) =>
          (await post(app, "/revoke", { token })).status
        ),
      )
      expect(statuses).toEqual([200, 200, 200, 200])
      expect((await post(app, "/revoke", { token: refresh })).status).toBe(200)

      expect(await ended(sql)).toEqual([`${id} client`])
      expect(await live(sql, id, other.id)).toEqual([other.id])
      expect(await grantKnown(sql, access)).toBe(false)
      const [audit] = await sql`
        SELECT user_id, ip, user_agent FROM auth_audits
        WHERE event_type = ${AuthAuditEventType.APP_REVOKED}
      `
      expect({ ...audit }).toEqual({ userId: 1, ip: "198.51.100.7", userAgent: "app/1.0" })
    })
  })
}

Deno.test("a refresh token used twice ends the approval with its own reason, once", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const first = await connect(sql, app, await person(sql, 1))
    const rotated = await refresh(app, first.refresh)
    expect(rotated.status).toBe(200)
    expect(await ended(sql)).toEqual([])

    const { access_token: access } = await rotated.json()
    expect((await refresh(app, first.refresh)).status).toBe(400)
    expect((await refresh(app, first.refresh)).status).toBe(400)
    expect(await ended(sql)).toEqual([`${first.id} refresh-replay`])
    expect(await live(sql, first.id)).toEqual([])
    expect(await grantKnown(sql, access)).toBe(false)
  })
})

Deno.test("a client with a secret keeps its refresh token, until the approval ends", async () => {
  await withSchema(async (sql) => {
    const clientId = HAND_MADE_CLIENT_ID
    const client = { client_id: clientId, client_secret: "test-only-client-secret" }
    const secretHash = await sha256Hex(client.client_secret)
    const app = oauthApp(sql, {
      confidentialClients: true,
      clients: {
        load: () =>
          Promise.resolve({ clientId, clientName: "", redirectUris: [REDIRECT], secretHash }),
      },
    })
    const { id, code } = await approve(sql, await person(sql, 1), { clientId, mark: "cs." })
    const redeemed = await post(app, "/token", {
      ...client,
      grant_type: "authorization_code",
      redirect_uri: REDIRECT,
      code_verifier: VERIFIER,
      code,
    })
    expect(redeemed.status).toBe(200)
    const { refresh_token } = await redeemed.json()
    const again = () =>
      post(app, "/token", { ...client, grant_type: "refresh_token", refresh_token })

    // Sent twice at once and once more: none of it counts as a stolen token.
    for (const response of [...await Promise.all([again(), again()]), await again()]) {
      expect(response.status).toBe(200)
      expect((await response.json()).refresh_token).toBe(refresh_token)
    }
    expect(await ended(sql)).toEqual([])
    expect(await live(sql, id)).toEqual([id])

    expect((await post(app, "/revoke", { ...client, token: refresh_token })).status).toBe(200)
    expect(await live(sql, id)).toEqual([])
    expect((await again()).status).toBe(400)
  })
})

Deno.test("an authorization code used twice ends the approval with its own reason", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const connected = await connect(sql, app, await person(sql, 1))
    expect((await redeem(app, connected)).status).toBe(400)
    expect(await ended(sql)).toEqual([`${connected.id} code-replay`])
    expect(await live(sql, connected.id)).toEqual([])
    expect(await grantKnown(sql, connected.access)).toBe(false)
  })
})

Deno.test("a revoke that fails half-way leaves the approval ended, never the grant alone", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const { id, access, refresh: token } = await connect(sql, app, await person(sql, 1))
    const revoke = async () => (await post(app, "/revoke", { token })).status

    await sql`ALTER TABLE auth_audits ADD CONSTRAINT refuse CHECK (event_type <> 52) NOT VALID`
    expect(await revoke()).toBe(500)
    // Nothing ended, so the app asks again: its token is still known.
    expect(await live(sql, id)).toEqual([id])
    expect(await grantKnown(sql, access)).toBe(true)
    await sql`ALTER TABLE auth_audits DROP CONSTRAINT refuse`

    await sql`ALTER TABLE mcp_oauth ADD CONSTRAINT refuse CHECK (kind <> 'revoked') NOT VALID`
    expect(await revoke()).toBe(500)
    expect(await live(sql, id)).toEqual([])
    await sql`ALTER TABLE mcp_oauth DROP CONSTRAINT refuse`

    expect(await revoke()).toBe(200)
    expect(await grantKnown(sql, access)).toBe(false)
    expect(await ended(sql)).toEqual([`${id} client`])
  })
})

Deno.test("an approval that ended or expired gets no new tokens", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const revoked = await connect(sql, app, ada)
    const expired = await connect(sql, app, { ...ada, groupId: await group(sql, 1) })
    const unused = await approve(sql, { ...ada, groupId: await group(sql, 1) })
    const rows = apiTokenRows(sql)
    await rows.revoke({ userId: 1, tokenId: revoked.id }, "owner")
    await rows.revoke({ userId: 1, tokenId: unused.id }, "owner")
    await sql`UPDATE api_tokens SET expires_at = now() WHERE id = ${expired.id}`

    for (
      const response of [
        await refresh(app, revoked.refresh),
        await refresh(app, expired.refresh),
        await redeem(app, unused),
      ]
    ) {
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ error: "invalid_grant" })
    }
  })
})

Deno.test("approving an app again replaces the earlier approval once the new one is used, not before", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const bob = await person(sql, 2)
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${ada.groupId}, 2, ${GroupRole.VIEWER}, 1)
    `
    // Each differs from Ada's approval in one thing: the person, the group or the app.
    const others = [
      await connect(sql, app, { ...bob, groupId: ada.groupId }),
      await connect(sql, app, { ...ada, groupId: await group(sql, 1) }),
      await connect(sql, app, ada, { clientId: HAND_MADE_CLIENT_ID }),
    ].map(({ id }) => id)
    const personal = uuidV7()
    await sql.begin((tx) =>
      apiTokenRows(tx).create({
        id: personal,
        ...ada,
        name: "Script",
        hash: "a".repeat(64),
        access: ApiTokenAccess.READ,
        expiresAt: null,
      })
    )
    const earlier = await connect(sql, app, ada)
    const never = await approve(sql, ada)
    const next = await approve(sql, ada)
    expect(await live(sql, earlier.id, never.id, next.id)).toEqual([earlier.id, never.id, next.id])

    expect((await redeem(app, next, "w".repeat(43))).status).toBe(400)
    expect(await live(sql, earlier.id)).toEqual([earlier.id])
    expect(await ended(sql)).toEqual([])

    const used = await connect(sql, app, ada)
    expect((await ended(sql)).toSorted())
      .toEqual([earlier, never, next].map(({ id }) => `${id} replaced`).toSorted())
    expect((await refresh(app, earlier.refresh)).status).toBe(400)
    // An approval nobody redeemed in time is over with the rest: its code gets nothing.
    expect((await redeem(app, never)).status).toBe(400)
    expect(await live(sql, used.id, personal, ...others)).toEqual([used.id, personal, ...others])
  })
})

Deno.test("a person's list names an approved app's host, and shows an app approved again once", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const listed = async () => (await apiTokenRows(sql).listLive(1)).map(({ id, app }) => [id, app])
    const host = { host: "client.example.org", selfName: null, clientId: OAUTH_CLIENT_ID }
    const earlier = await connect(sql, app, ada)
    expect(await listed()).toEqual([[earlier.id, host]])

    // The earlier approval works until the new one is used, so it is the one to show and revoke.
    await approve(sql, ada)
    const next = await approve(sql, ada)
    expect(await listed()).toEqual([[earlier.id, host]])
    expect((await redeem(app, next)).status).toBe(200)
    expect(await listed()).toEqual([[next.id, host]])

    // The app runs on two computers of the person: each has access of its own.
    const devices = [
      await connect(sql, app, ada, { loopback: true }),
      await connect(sql, app, ada, { loopback: true }),
    ]
    expect((await listed()).map(([id]) => id).toSorted())
      .toEqual([next, ...devices].map(({ id }) => id).toSorted())
  })
})

Deno.test("two people of one group each see and revoke their own access of the same app", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const bob = { ...await person(sql, 2), groupId: ada.groupId }
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${ada.groupId}, 2, ${GroupRole.VIEWER}, 1)
    `
    const adas = await connect(sql, app, ada)
    const bobs = await connect(sql, app, bob)
    const rows = apiTokenRows(sql)
    const listed = async (userId: number) => (await rows.listLive(userId)).map(({ id }) => id)
    // Bob's newer approval must not end Ada's, nor wait behind it unseen.
    expect(await listed(1)).toEqual([adas.id])
    expect(await listed(2)).toEqual([bobs.id])

    expect(await rows.revoke({ userId: 2, tokenId: adas.id }, "owner")).toBe(0)
    expect(await rows.revoke({ userId: 1, tokenId: adas.id }, "owner")).toBe(1)
    expect(await live(sql, adas.id, bobs.id)).toEqual([bobs.id])
  })
})

Deno.test("revoking an app ends its access, its refresh and the code of a newer approval, and no other access", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const others = [
      await connect(sql, app, { ...ada, groupId: await group(sql, 1) }),
      await connect(sql, app, ada, { clientId: HAND_MADE_CLIENT_ID }),
      await connect(sql, app, ada, { loopback: true }),
    ].map(({ id }) => id)
    const used = await connect(sql, app, ada)
    const waiting = await approve(sql, ada)
    const rows = apiTokenRows(sql)

    expect(await rows.revoke({ userId: 1, tokenId: used.id }, "owner")).toBe(2)
    expect((await ended(sql)).toSorted())
      .toEqual([`${used.id} owner`, `${waiting.id} owner`].toSorted())
    expect(await rows.findApproval(used.id)).toMatchObject({ refused: "revoked" })
    expect((await refresh(app, used.refresh)).status).toBe(400)
    expect((await redeem(app, waiting)).status).toBe(400)
    expect(await live(sql, ...others)).toEqual(others)

    // A page left open names the ended approval: its button must not end the one made since.
    const since = await connect(sql, app, ada)
    expect(await rows.revoke({ userId: 1, tokenId: used.id }, "owner")).toBe(0)
    expect(await live(sql, since.id)).toEqual([since.id])
  })
})

Deno.test("another app that names an approval cannot end it, or use it to replace an earlier one", async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql, 1)
    const earlier = await createApproval(sql, ada)
    const newer = await createApproval(sql, ada)
    const rows = apiTokenRows(sql)

    expect(await rows.settleApproval(newer, HAND_MADE_CLIENT_ID)).toBe(false)
    const scope = { approvalId: newer, oauthClientId: HAND_MADE_CLIENT_ID }
    expect(await rows.revoke(scope, "client")).toBe(0)
    expect(await live(sql, earlier, newer)).toEqual([earlier, newer])
  })
})

Deno.test("two approvals redeemed at the same moment leave the newer one", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    for (let round = 0; round < 5; round++) {
      const older = await approve(sql, ada)
      const newer = await approve(sql, ada)
      const [, last] = await Promise.all([redeem(app, older), redeem(app, newer)])
      expect(last.status).toBe(200)
      expect(await live(sql, older.id, newer.id)).toEqual([newer.id])
    }
    // The older one redeemed last changes nothing either.
    const older = await approve(sql, ada)
    const newer = await connect(sql, app, ada)
    expect((await redeem(app, older)).status).toBe(400)
    expect(await live(sql, older.id, newer.id)).toEqual([newer.id])
  })
})

for (const [earlier, later] of [[true, true], [true, false], [false, true]]) {
  const kind = (loopback: boolean) => loopback ? "a loopback" : "a web"
  Deno.test(`${kind(later)} approval never replaces ${kind(earlier)} one`, async () => {
    await withSchema(async (sql) => {
      const app = oauthApp(sql)
      const ada = await person(sql, 1)
      const first = await connect(sql, app, ada, { loopback: earlier })
      const second = await connect(sql, app, ada, { loopback: later })
      expect(await live(sql, first.id, second.id)).toEqual([first.id, second.id])
      expect(await ended(sql)).toEqual([])
    })
  })
}

Deno.test("at the token limit an app can be approved again, and nothing else can be added", async () => {
  await withSchema(async (sql) => {
    const app = oauthApp(sql)
    const ada = await person(sql, 1)
    const connected = await connect(sql, app, ada)
    const create = (index: number) =>
      sql.begin((tx) =>
        apiTokenRows(tx).create({
          id: uuidV7(),
          ...ada,
          name: "Script",
          hash: index.toString(16).padStart(64, "0"),
          access: ApiTokenAccess.READ,
          expiresAt: null,
        })
      )
    // An approval that waits to replace the first is not listed, so it takes no place either.
    await approve(sql, ada)
    for (let index = 1; index < API_TOKENS_MAX; index++) {
      expect(await create(index)).toHaveProperty("created")
    }
    const full = "the approval was refused: TOO_MANY_TOKENS"

    expect(await create(API_TOKENS_MAX)).toEqual({ refused: "TOO_MANY_TOKENS" })
    await expect(createApproval(sql, { ...ada, clientId: HAND_MADE_CLIENT_ID })).rejects
      .toThrow(full)
    await expect(createApproval(sql, { ...ada, groupId: await group(sql, 1) })).rejects
      .toThrow(full)
    await expect(createApproval(sql, { ...ada, loopback: true })).rejects.toThrow(full)
    const again = await connect(sql, app, ada)
    expect(await live(sql, connected.id, again.id)).toEqual([again.id])
    expect(await apiTokenRows(sql).listLive(1)).toHaveLength(API_TOKENS_MAX)
  })
})

Deno.test("the approval page can tell which approvals a new one would replace", async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql, 1)
    const bob = await person(sql, 2)
    const second = await group(sql, 1)
    await createApproval(sql, ada)
    const newest = await createApproval(sql, ada)
    await createApproval(sql, { ...ada, groupId: second, loopback: true })
    await createApproval(sql, { ...ada, groupId: second, clientId: HAND_MADE_CLIENT_ID })
    await createApproval(sql, bob)
    const gone = await createApproval(sql, { ...ada, groupId: second })
    const rows = apiTokenRows(sql)
    await rows.revoke({ userId: 1, tokenId: gone }, "owner")

    const [{ createdAt }] = await sql`SELECT created_at FROM api_tokens WHERE id = ${newest}`
    expect((await rows.listReplaceable(1, OAUTH_CLIENT_ID)).map((row) => ({ ...row })))
      .toEqual([{ groupId: ada.groupId, createdAt }])
  })
})

for (
  const { client, clientId, named } of [
    { client: "a described app", clientId: OAUTH_CLIENT_ID, named: "client.example.org" },
    { client: "hand-made credentials", clientId: HAND_MADE_CLIENT_ID, named: "Claude" },
  ]
) {
  Deno.test(`the mail about an approval of ${client} says ${named} was approved`, async () => {
    await withSchema(async (sql) => {
      const ada = await person(sql, 1)
      await sql`
        INSERT INTO auth_keys (user_id, method, subject, email)
        VALUES (1, 'password', 'ada@example.com', 'ada@example.com')
      `
      await sql`INSERT INTO auth_email_owners (email, user_id) VALUES ('ada@example.com', 1)`
      await sql`UPDATE auth_keys SET proven_at = now() WHERE user_id = 1`
      const id = await createApproval(sql, { ...ada, access: ApiTokenAccess.READ, clientId })
      const sent: EmailMessage[] = []
      const job = apiTokenCreatedMailJob({
        sql,
        sender: {
          send: (message: EmailMessage) => (
            sent.push(message),
              Promise.resolve({ ok: true, accepted: [message.to], duplicates: [] })
          ),
        } as unknown as EmailSender,
        brand: { webAppUrl: "https://app.example.com" },
        log: () => {},
      })
      await job({ aggregateId: id } as OutboxEvent)

      expect(sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
        { to: "ada@example.com", subject: "An app was approved to use your account" },
      ])
      expect(sent[0].text).toContain(
        `\u2068${named}\u2069 was approved for your account at app.example.com on `,
      )
      expect(sent[0].text).toContain(`It can read the group "\u2068Family\u2069" until `)
      if (named !== "Claude") expect(JSON.stringify(sent)).not.toContain("Claude")
    })
  })
}
