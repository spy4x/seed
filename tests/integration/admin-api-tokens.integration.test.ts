/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import type { AppAuthState } from "../../apps/api/services/sign-in.ts"
import {
  PushDevicesUpdatedEvent,
  type WeeklyDigestUpdatedEvent,
} from "../../apps/api/cqrs/events.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import {
  createAdminApiTokens,
  createAdminApiTokensRoutes,
} from "../../apps/api/routes/admin/api-tokens.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { SecondFactorStatus, SessionStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The operator area's API tokens, push devices and notifications against a real Postgres
 * with every migration applied, through the module's own routes: what each list shows, that no
 * answer carries a token's hash, a device's endpoint or keys or a notification's payload, and that
 * a revoke and a removal change the row and write an audit row naming the operator.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date("2026-10-16T09:00:00.000Z")

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `admin_api_tokens_test_${uuidV7().replaceAll("-", "")}`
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

/** A person with a group of their own, as sign-up would leave them. */
async function person(
  sql: postgres.Sql,
  email: string,
  role = UserRole.VIEWER,
): Promise<{ id: number; groupId: string; role: UserRole }> {
  const [user] = await sql<{ id: number }[]>`INSERT INTO auth_users DEFAULT VALUES RETURNING id`
  await sql`INSERT INTO users (id, first_name, last_name, role)
    VALUES (${user.id}, ${email.split("@")[0]}, '', ${role})`
  await sql`INSERT INTO auth_keys (user_id, method, subject, email)
    VALUES (${user.id}, 'password', ${email}, ${email})`
  const groupId = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${groupId}, 'Home', ${user.id})`
  return { id: user.id, groupId, role }
}

/** A token row with the hash `hash`, created `minutesAgo` before {@link NOW}. */
async function tokenOf(
  sql: postgres.Sql,
  owner: { id: number; groupId: string },
  hash: string,
  { minutesAgo = 0, expiresAt = null as Date | null, revoked = false } = {},
): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO api_tokens
      (id, user_id, group_id, name, token_hash, access, created_at, expires_at, revoked_at)
    VALUES (${id}, ${owner.id}, ${owner.groupId}, ${`token ${hash[0]}`}, ${hash}, 2,
      ${new Date(NOW.getTime() - minutesAgo * 60_000)}, ${expiresAt}, ${revoked ? NOW : null})`
  return id
}

/** The module's routes over `sql`, acting as `actor`, with every event they emit recorded. */
function buildApp(sql: postgres.Sql, actor: { id: number; role: UserRole }) {
  const emitted: (PushDevicesUpdatedEvent | WeeklyDigestUpdatedEvent)[] = []
  const app = new Hono<APIContext>()
  app.use(async (c, next) => {
    c.set("auth", { user: actor } as unknown as AppAuthState)
    await next()
  })
  app.route(
    "/",
    createAdminApiTokensRoutes({
      limit: async (_c, next) => await next(),
      emit: (event) => emitted.push(event),
      service: createAdminApiTokens({ db: new AppDbBase({ sql }), now: () => NOW }),
    }),
  )
  const call = async (method: string, path: string) => {
    const response = await app.request(`http://admin.local${path}`, {
      method,
      headers: { "x-real-ip": "203.0.113.9" },
    })
    return { status: response.status, text: await response.text() }
  }
  return { call, emitted }
}

async function auditsOf(sql: postgres.Sql, userId: number, eventType: AuthAuditEventType) {
  return await sql<{ identifier: string; ip: string | null }[]>`
    SELECT identifier, ip FROM auth_audits WHERE user_id = ${userId} AND event_type = ${eventType}
    ORDER BY id
  `
}

Deno.test("the token list shows every live person's tokens by state with counts, never a hash", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const gone = await person(sql, "gone@example.com")
    const live = await tokenOf(sql, ada, "a".repeat(64), { minutesAgo: 1 })
    const expired = await tokenOf(sql, ada, "b".repeat(64), {
      minutesAgo: 2,
      expiresAt: new Date(NOW.getTime() - 1),
    })
    const revoked = await tokenOf(sql, ada, "c".repeat(64), { minutesAgo: 3, revoked: true })
    const later = await tokenOf(sql, ops, "d".repeat(64), {
      minutesAgo: 4,
      expiresAt: new Date(NOW.getTime() + 60_000),
    })
    await tokenOf(sql, gone, "e".repeat(64))
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${gone.id}`
    const { call } = buildApp(sql, ops)

    const all = await call("GET", "/api-tokens")
    expect(all.status).toBe(200)
    const body = JSON.parse(all.text)
    // Newest first; the deleted person's token is not listed.
    expect(body.tokens.map((token: { id: string }) => token.id)).toEqual([
      live,
      expired,
      revoked,
      later,
    ])
    expect(body.tokens.map((token: { state: string }) => token.state)).toEqual([
      "live",
      "expired",
      "revoked",
      "live",
    ])
    expect(body).toMatchObject({
      total: 4,
      page: 1,
      pageSize: 25,
      counts: { live: 2, expired: 1, revoked: 1 },
    })
    expect(body.tokens[0]).toEqual({
      id: live,
      name: "token a",
      groupId: ada.groupId,
      groupName: "Home",
      access: 2,
      state: "live",
      createdAt: new Date(NOW.getTime() - 60_000).toISOString(),
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
      owner: { id: ada.id, firstName: "ada", lastName: "", email: "ada@example.com" },
    })
    for (const letter of "abcde") expect(all.text).not.toContain(letter.repeat(64))
    expect(all.text).not.toMatch(/hash|secret/i)

    const onlyLive = JSON.parse((await call("GET", "/api-tokens?state=live")).text)
    expect(onlyLive.tokens.map((token: { id: string }) => token.id)).toEqual([live, later])
    expect(onlyLive.total).toBe(2)
    const onlyRevoked = JSON.parse((await call("GET", "/api-tokens?state=revoked")).text)
    expect(onlyRevoked.tokens.map((token: { id: string }) => token.id)).toEqual([revoked])

    const mine = JSON.parse((await call("GET", `/users/${ada.id}/api-tokens`)).text)
    expect(mine.tokens.map((token: { id: string }) => token.id)).toEqual([live, expired, revoked])
    expect((await call("GET", `/users/${gone.id}/api-tokens`)).status).toBe(404)
  })
})

Deno.test("the token list tells approved apps from tokens, and the kind filter works with the state, the counts and the pages", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    // Live at NOW and at the database's own clock, which the revoke reads.
    const farOff = new Date("2099-01-01T00:00:00.000Z")
    const token = await tokenOf(sql, ada, "a".repeat(64), { minutesAgo: 1 })
    await tokenOf(sql, ada, "b".repeat(64), { minutesAgo: 2, revoked: true })
    const credentials = uuidV7()
    await sql`INSERT INTO app_credentials (id, user_id, name, redirect_uri, secret_hash)
      VALUES (${credentials}, ${ada.id}, 'Gemini', 'https://gemini.example.com/back',
        ${"c".repeat(64)})`
    const assistant = "https://assistant.example.org/client.json"
    const approval = async (
      clientId: string,
      minutesAgo: number,
      { selfName = null as string | null, expiresAt = farOff, revoked = false } = {},
    ) => {
      const id = uuidV7()
      await sql`INSERT INTO api_tokens (id, user_id, group_id, name, oauth_client_id,
          oauth_loopback, oauth_client_name, access, created_at, expires_at, revoked_at)
        VALUES (${id}, ${ada.id}, ${ada.groupId}, 'app', ${clientId}, FALSE, ${selfName}, 1,
          ${new Date(NOW.getTime() - minutesAgo * 60_000)}, ${expiresAt}, ${revoked ? NOW : null})`
      return id
    }
    const typed = await approval(credentials, 3)
    // Approved again, not used yet: the one that works is the only one to show.
    await approval(assistant, 4)
    const verified = await approval(assistant, 5, { selfName: "Assistant" })
    const old = await approval(assistant, 6, { expiresAt: new Date(NOW.getTime() - 1) })
    const deleted = await approval(uuidV7(), 7, { revoked: true })
    const { call } = buildApp(sql, ops)
    const list = async (query: string) => {
      const { tokens, ...rest } = JSON.parse((await call("GET", `/api-tokens${query}`)).text)
      return { ids: tokens.map(({ id }: { id: string }) => id), tokens, ...rest }
    }

    const all = await list("")
    expect(all).toMatchObject({ total: 6, counts: { live: 3, expired: 1, revoked: 2 } })
    expect(all.tokens.map(({ app }: { app?: unknown }) => app)).toEqual([
      undefined,
      undefined,
      { host: "gemini.example.com", selfName: null },
      { host: "assistant.example.org", selfName: "Assistant" },
      { host: "assistant.example.org", selfName: null },
      // Its credentials are deleted, and their address with them.
      { host: null, selfName: null },
    ])
    expect(await list("?kind=app")).toMatchObject({
      ids: [typed, verified, old, deleted],
      total: 4,
      counts: { live: 2, expired: 1, revoked: 1 },
    })
    expect(await list("?kind=app&state=live")).toMatchObject({ ids: [typed, verified], total: 2 })
    expect(await list("?kind=token&state=live")).toMatchObject({
      ids: [token],
      total: 1,
      counts: { live: 1, expired: 0, revoked: 1 },
    })
    expect(await list("?kind=app&page=2")).toMatchObject({ ids: [], total: 4, page: 2 })
    const mine = JSON.parse((await call("GET", `/users/${ada.id}/api-tokens`)).text)
    expect(mine.tokens.map(({ id }: { id: string }) => id)).toEqual(all.ids)

    expect((await call("POST", `/api-tokens/${verified}/revoke`)).status).toBe(200)
    const audits = await auditsOf(sql, ada.id, AuthAuditEventType.APP_REVOKED)
    // One for the approval that worked and one for the approval that waited.
    expect(audits).toHaveLength(2)
    for (const { identifier } of audits) expect(identifier).toContain(`reason=operator:${ops.id}`)
    expect((await list("?kind=app&state=live")).ids).toEqual([typed])
  })
})

Deno.test("an operator's revoke ends the token and audits it; their own or a peer's is refused", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const peer = await person(sql, "peer@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const hash = "a".repeat(64)
    const token = await tokenOf(sql, ada, hash)
    const own = await tokenOf(sql, ops, "b".repeat(64))
    const peers = await tokenOf(sql, peer, "c".repeat(64))
    const { call } = buildApp(sql, ops)

    expect(await apiTokenRows(sql).find(hash)).toMatchObject({ refused: null })
    expect((await call("POST", `/api-tokens/${token}/revoke`)).status).toBe(200)

    expect(await apiTokenRows(sql).find(hash)).toMatchObject({ refused: "revoked" })
    const audits = await auditsOf(sql, ada.id, AuthAuditEventType.API_TOKEN_REVOKED)
    expect(audits).toEqual([{
      identifier:
        `${token} group=${ada.groupId} access=write reason=operator:${ops.id} name=token a`,
      ip: "203.0.113.9",
    }])

    expect((await call("POST", `/api-tokens/${token}/revoke`)).status).toBe(409)
    expect((await call("POST", `/api-tokens/${own}/revoke`)).status).toBe(403)
    expect((await call("POST", `/api-tokens/${peers}/revoke`)).status).toBe(403)
    expect((await call("POST", `/api-tokens/${uuidV7()}/revoke`)).status).toBe(404)
    const [{ live }] = await sql<{ live: number }[]>`
      SELECT count(*)::int AS live FROM api_tokens WHERE revoked_at IS NULL
    `
    expect(live).toBe(2)
    expect(await auditsOf(sql, ada.id, AuthAuditEventType.API_TOKEN_REVOKED)).toHaveLength(1)
  })
})

Deno.test("a person's devices are named after their browser and carry no endpoint or keys; a removal deletes one, audits it and spares a role at or above the operator's", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const grace = await person(sql, "grace@example.com")
    const insert = async (userId: number, deviceId: string, deviceName = ``) => {
      const [row] = await sql<{ id: number }[]>`
        INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, device_name)
        VALUES (${userId}, ${deviceId}, 'https://push.example.com/capability-path',
          'auth-key-value', 'p256dh-key-value', ${deviceName})
        RETURNING id
      `
      return row.id
    }
    const phone = await insert(ada.id, "device-0000-phone123", "Safari on iPhone")
    const laptop = await insert(ada.id, "device-0000-laptop12")
    const graces = await insert(grace.id, "device-0000-grace123")
    const { call, emitted } = buildApp(sql, ops)

    const listed = await call("GET", `/users/${ada.id}/devices`)
    expect(listed.status).toBe(200)
    const { devices } = JSON.parse(listed.text)
    expect(devices.map((device: { id: number }) => device.id).sort()).toEqual(
      [phone, laptop].sort(),
    )
    // The device's name, never its id; a device without one gets '' for the screen to translate.
    const labelOf = (id: number) => devices.find((device: { id: number }) => device.id === id).label
    expect(labelOf(phone)).toBe("Safari on iPhone")
    expect(labelOf(laptop)).toBe("")
    for (const secret of ["capability-path", "auth-key-value", "p256dh-key-value", "device-0000"]) {
      expect(listed.text).not.toContain(secret)
    }

    expect((await call("POST", `/users/${ada.id}/devices/${phone}/remove`)).status).toBe(200)
    const left = JSON.parse((await call("GET", `/users/${ada.id}/devices`)).text).devices
    expect(left.map((device: { id: number }) => device.id)).toEqual([laptop])
    expect(await auditsOf(sql, ada.id, AuthAuditEventType.PUSH_DEVICE_REMOVED)).toEqual([
      { identifier: `operator:${ops.id} device=${phone}`, ip: "203.0.113.9" },
    ])
    expect(
      emitted
        .filter((event): event is PushDevicesUpdatedEvent =>
          event instanceof PushDevicesUpdatedEvent
        )
        .map((event) => [event.data.userId, event.data.devices.map((d) => d.id)]),
    ).toEqual([[ada.id, [laptop]]])

    // Removed already, or another person's device named under Ada: the same 404, nothing changes.
    expect((await call("POST", `/users/${ada.id}/devices/${phone}/remove`)).status).toBe(404)
    expect((await call("POST", `/users/${ada.id}/devices/${graces}/remove`)).status).toBe(404)
    const [{ live }] = await sql<{ live: number }[]>`
      SELECT count(*)::int AS live FROM user_push_tokens WHERE user_id = ${grace.id}
        AND deleted_at IS NULL
    `
    expect(live).toBe(1)
    expect(await auditsOf(sql, ada.id, AuthAuditEventType.PUSH_DEVICE_REMOVED)).toHaveLength(1)
    expect(emitted).toHaveLength(1)

    // The operator's own device is not theirs to remove here.
    const mine = await insert(ops.id, "device-0000-myphone1")
    expect((await call("POST", `/users/${ops.id}/devices/${mine}/remove`)).status).toBe(403)

    // Nor a peer's, nor a supervisor's: a role at or above their own.
    for (const role of [UserRole.OPERATOR, UserRole.SUPERVISOR]) {
      const above = await person(sql, `role-${role}@example.com`, role)
      const theirs = await insert(above.id, `device-0000-role${role}xxx`)
      expect((await call("POST", `/users/${above.id}/devices/${theirs}/remove`)).status).toBe(403)
      const [{ live }] = await sql<{ live: number }[]>`
        SELECT count(*)::int AS live FROM user_push_tokens WHERE id = ${theirs}
          AND deleted_at IS NULL
      `
      expect(live).toBe(1)
      expect(await auditsOf(sql, above.id, AuthAuditEventType.PUSH_DEVICE_REMOVED)).toEqual([])
    }
    expect(emitted).toHaveLength(1)
  })
})

Deno.test("an operator reads a person's weekly digest and turns it off: the row goes, one audit row names the operator, and a role at or above theirs, themselves, a missing person and an off digest are refused", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const grace = await person(sql, "grace@example.com")
    const db = new AppDbBase({ sql })
    const setting = { on: true, weekday: 3, hour: 18, timeZone: "Europe/Berlin" } as const
    await db.weeklyDigest.save(ada.id, setting)
    await db.weeklyDigest.save(ops.id, setting)
    const { call } = buildApp(sql, ops)
    const rows = (userId: number) =>
      sql<{ n: number }[]>`SELECT count(*)::int AS n FROM weekly_digests WHERE user_id = ${userId}`
        .then(([row]) => row.n)

    const read = JSON.parse((await call("GET", `/users/${ada.id}/weekly-digest`)).text)
    expect(read.weeklyDigest).toMatchObject({ on: true, weekday: 3, hour: 18 })
    expect(JSON.parse((await call("GET", `/users/${grace.id}/weekly-digest`)).text))
      .toEqual({ weeklyDigest: { on: false } })
    expect((await call("GET", `/users/999999/weekly-digest`)).status).toBe(404)

    expect((await call("POST", `/users/${ada.id}/weekly-digest/off`)).status).toBe(200)
    expect(await rows(ada.id)).toBe(0)
    expect(await auditsOf(sql, ada.id, AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR))
      .toEqual([{ identifier: `operator:${ops.id}`, ip: "203.0.113.9" }])

    // Off already: 409, and no second audit row.
    expect((await call("POST", `/users/${ada.id}/weekly-digest/off`)).status).toBe(409)
    expect(await auditsOf(sql, ada.id, AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR))
      .toHaveLength(1)

    expect((await call("POST", `/users/999999/weekly-digest/off`)).status).toBe(404)
    // Their own digest is the person's to change.
    expect((await call("POST", `/users/${ops.id}/weekly-digest/off`)).status).toBe(403)
    expect(await rows(ops.id)).toBe(1)
    for (const role of [UserRole.OPERATOR, UserRole.SUPERVISOR]) {
      const above = await person(sql, `role-${role}@example.com`, role)
      await db.weeklyDigest.save(above.id, setting)
      expect((await call("POST", `/users/${above.id}/weekly-digest/off`)).status).toBe(403)
      expect(await rows(above.id)).toBe(1)
      expect(
        await auditsOf(sql, above.id, AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR),
      ).toEqual([])
    }
  })
})

Deno.test("an operator the session calls ADMIN but who is now demoted, blocked or deleted is refused on a revoke, a device removal and a digest turn-off, and nothing changes", async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql, "ada@example.com")
    const token = await tokenOf(sql, ada, "a".repeat(64))
    const [{ id: device }] = await sql<{ id: number }[]>`
      INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, device_name)
      VALUES (${ada.id}, 'device-0000-phone123', 'https://push.example.com/path', 'auth', 'key', '')
      RETURNING id
    `
    await new AppDbBase({ sql }).weeklyDigest.save(ada.id, {
      on: true,
      weekday: 3,
      hour: 18,
      timeZone: "Europe/Berlin",
    })
    const states = {
      demoted: (id: number) => sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${id}`,
      blocked: (id: number) => sql`UPDATE users SET blocked_at = now() WHERE id = ${id}`,
      deleted: (id: number) => sql`UPDATE users SET deleted_at = now() WHERE id = ${id}`,
    }
    for (const [state, change] of Object.entries(states)) {
      const ops = await person(sql, `${state}@example.com`, UserRole.ADMIN)
      await change(ops.id)
      const { call } = buildApp(sql, ops)
      const refused = [
        await call("POST", `/api-tokens/${token}/revoke`),
        await call("POST", `/users/${ada.id}/devices/${device}/remove`),
        await call("POST", `/users/${ada.id}/weekly-digest/off`),
      ].map((response) => response.status)
      expect({ state, refused }).toEqual({ state, refused: [403, 403, 403] })
    }
    const [left] = await sql<
      { tokens: number; devices: number; digests: number; audits: number }[]
    >`
      SELECT
        (SELECT count(*) FROM api_tokens WHERE id = ${token} AND revoked_at IS NULL)::int AS tokens,
        (SELECT count(*) FROM user_push_tokens WHERE id = ${device} AND deleted_at IS NULL)::int
          AS devices,
        (SELECT count(*) FROM weekly_digests WHERE user_id = ${ada.id})::int AS digests,
        (SELECT count(*) FROM auth_audits WHERE identifier LIKE '%operator:%')::int AS audits
    `
    expect(left).toEqual({ tokens: 1, devices: 1, digests: 1, audits: 0 })
  })
})

Deno.test("a person's notifications show kind and read state with counts, never the payload", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const ids: string[] = []
    for (const [kind, read] of [["invitation.received", true], ["group.removed", false]] as const) {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO notifications (user_id, kind, payload, link, read_at)
        VALUES (${ada.id}, ${kind}, ${sql.json({ groupName: "Secret Garden" })}, '/groups',
          ${read ? NOW : null})
        RETURNING id::text AS id
      `
      ids.push(row.id)
    }
    const { call } = buildApp(sql, ops)

    const answer = await call("GET", `/users/${ada.id}/notifications`)
    expect(answer.status).toBe(200)
    expect(JSON.parse(answer.text)).toEqual({
      notifications: [
        { id: ids[1], kind: "group.removed", createdAt: expect.any(String), readAt: null },
        {
          id: ids[0],
          kind: "invitation.received",
          createdAt: expect.any(String),
          readAt: NOW.toISOString(),
        },
      ],
      total: 2,
      unread: 1,
    })
    expect(answer.text).not.toContain("Secret Garden")
    expect((await call("GET", `/users/999999/notifications`)).status).toBe(404)
  })
})

Deno.test("admin device list and remove ignore expired, non-active, missing, and other users' session devices while keeping active and session-less ones", async () => {
  await withSchema(async (sql) => {
    const ops = await person(sql, "ops@example.com", UserRole.OPERATOR)
    const ada = await person(sql, "ada@example.com")
    const bob = await person(sql, "bob@example.com")
    const makeSession = async (userId: number, status: SessionStatus, expiresInterval: string) => {
      const [key] = await sql<{ id: number }[]>`
        INSERT INTO auth_keys (user_id, method, subject)
        VALUES (${userId}, 'password', ${uuidV7()}) RETURNING id
      `
      const [session] = await sql<{ id: number }[]>`
        INSERT INTO auth_sessions (user_id, key_id, token_hash, status, second_factor, expires_at)
        VALUES (${userId}, ${key.id}, ${uuidV7()}, ${status}, ${SecondFactorStatus.NotRequired},
          now() + ${expiresInterval}::interval)
        RETURNING id
      `
      return session.id
    }
    const insertDevice = async (userId: number, label: string, sessionId: number | null) => {
      const [row] = await sql<{ id: number }[]>`
        INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, device_name,
          session_id)
        VALUES (${userId}, ${uuidV7()}, 'https://push.example.com/path', 'auth', 'p256dh',
          ${label}, ${sessionId})
        RETURNING id
      `
      return row.id
    }
    const active = await insertDevice(
      ada.id,
      "active",
      await makeSession(ada.id, SessionStatus.Active, "1 hour"),
    )
    const sessionLess = await insertDevice(ada.id, "session-less", null)
    const dead = [
      await insertDevice(
        ada.id,
        "past-due",
        await makeSession(ada.id, SessionStatus.Active, "-1 minute"),
      ),
      await insertDevice(
        ada.id,
        "expired",
        await makeSession(ada.id, SessionStatus.Expired, "1 hour"),
      ),
      await insertDevice(
        ada.id,
        "signed-out",
        await makeSession(ada.id, SessionStatus.SignedOut, "1 hour"),
      ),
      await insertDevice(ada.id, "missing", 999999),
      await insertDevice(
        ada.id,
        "other-user",
        await makeSession(bob.id, SessionStatus.Active, "1 hour"),
      ),
    ]
    const { call } = buildApp(sql, ops)

    const listed = await call("GET", `/users/${ada.id}/devices`)
    expect(listed.status).toBe(200)
    expect(
      JSON.parse(listed.text).devices.map((device: { id: number }) => device.id).sort(),
    ).toEqual([active, sessionLess].sort())

    for (const id of dead) {
      expect((await call("POST", `/users/${ada.id}/devices/${id}/remove`)).status).toBe(404)
    }
    const [{ untouched }] = await sql<{ untouched: number }[]>`
      SELECT count(*)::int AS untouched FROM user_push_tokens
      WHERE id = ANY(${dead}) AND deleted_at IS NULL
    `
    expect(untouched).toBe(dead.length)

    expect((await call("POST", `/users/${ada.id}/devices/${active}/remove`)).status).toBe(200)
    const left = JSON.parse((await call("GET", `/users/${ada.id}/devices`)).text).devices
    expect(left.map((device: { id: number }) => device.id)).toEqual([sessionLess])
  })
})
