/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { SessionStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { browserKeys } from "@server/push/testing.ts"
import { insertUser, withSchema } from "./group-team.ts"

const KEYS = await browserKeys()
const EARLIER_DELETED_AT = new Date(`2026-01-01T00:00:00.000Z`)

async function insertKey(sql: postgres.Sql, userId: number): Promise<number> {
  const [key] = await sql<{ id: number }[]>`
    INSERT INTO auth_keys (user_id, method, subject)
    VALUES (${userId}, 'password', ${`ended-sessions-${uuidV7()}`}) RETURNING id`
  return key.id
}

async function insertSession(
  sql: postgres.Sql,
  userId: number,
  keyId: number,
  status: SessionStatus,
  daysAgo: number,
): Promise<number> {
  const [session] = await sql<{ id: number }[]>`
    INSERT INTO auth_sessions (
      user_id, key_id, token_hash, status, second_factor, expires_at, last_used_at
    ) VALUES (
      ${userId}, ${keyId}, ${uuidV7()}, ${status}, 1,
      now() + interval '1 day', now() - make_interval(days => ${daysAgo})
    ) RETURNING id`
  return session.id
}

async function insertPushToken(
  sql: postgres.Sql,
  userId: number,
  deviceId: string,
  sessionId: number | null,
  deletedAt: Date | null = null,
): Promise<number> {
  const [token] = await sql<{ id: number }[]>`
    INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, session_id, deleted_at)
    VALUES (
      ${userId}, ${deviceId}, ${`https://push.example/${deviceId}`},
      ${KEYS.auth}, ${KEYS.p256dh}, ${sessionId}, ${deletedAt}
    ) RETURNING id`
  return token.id
}

async function pushTokenDeletedAt(sql: postgres.Sql, id: number): Promise<Date | null> {
  const [row] = await sql<{ deletedAt: Date | null }[]>`
    SELECT deleted_at FROM user_push_tokens WHERE id = ${id}`
  return row.deletedAt
}

Deno.test("nightly cleanup removes old ended sessions and orphaned push tokens atomically", async (t) => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const keyId = await insertKey(sql, userId)

    const signedOutOld = await insertSession(sql, userId, keyId, SessionStatus.SignedOut, 91)
    const expiredOld = await insertSession(sql, userId, keyId, SessionStatus.Expired, 91)
    const activeOld = await insertSession(sql, userId, keyId, SessionStatus.Active, 91)
    const signedOutRecent = await insertSession(sql, userId, keyId, SessionStatus.SignedOut, 89)
    const expiredRecent = await insertSession(sql, userId, keyId, SessionStatus.Expired, 89)

    const signedOutOldToken = await insertPushToken(sql, userId, `signed-out-old`, signedOutOld)
    const signedOutOldDeletedToken = await insertPushToken(
      sql,
      userId,
      `signed-out-old-deleted`,
      signedOutOld,
      EARLIER_DELETED_AT,
    )
    const expiredOldToken = await insertPushToken(sql, userId, `expired-old`, expiredOld)
    const activeOldToken = await insertPushToken(sql, userId, `active-old`, activeOld)
    const signedOutRecentToken = await insertPushToken(
      sql,
      userId,
      `signed-out-recent`,
      signedOutRecent,
    )
    const expiredRecentToken = await insertPushToken(sql, userId, `expired-recent`, expiredRecent)
    const unlinkedToken = await insertPushToken(sql, userId, `no-session`, null)

    const lines: string[] = []
    const runCleanup = async () => {
      for (const [, run] of cleanupSteps(sql, null, (line) => lines.push(line))) await run()
    }

    await t.step(
      "deletes ended sessions older than 90 days and marks their live push tokens deleted",
      async () => {
        await runCleanup()

        const remaining = await sql<{ id: number }[]>`SELECT id FROM auth_sessions ORDER BY id`
        expect(remaining.map((row) => row.id)).toEqual([activeOld, signedOutRecent, expiredRecent])
        expect(await pushTokenDeletedAt(sql, signedOutOldToken)).not.toBeNull()
        expect(await pushTokenDeletedAt(sql, expiredOldToken)).not.toBeNull()
        expect(await pushTokenDeletedAt(sql, activeOldToken)).toBeNull()
        expect(await pushTokenDeletedAt(sql, signedOutRecentToken)).toBeNull()
        expect(await pushTokenDeletedAt(sql, expiredRecentToken)).toBeNull()
        expect(await pushTokenDeletedAt(sql, unlinkedToken)).toBeNull()
        expect(await pushTokenDeletedAt(sql, signedOutOldDeletedToken)).toEqual(EARLIER_DELETED_AT)
        expect(lines).toContain(`Removed 2 old ended session(s)`)
      },
    )

    await t.step("removes nothing and logs nothing on a repeat run", async () => {
      lines.length = 0
      await runCleanup()

      const remaining = await sql<{ id: number }[]>`SELECT id FROM auth_sessions ORDER BY id`
      expect(remaining.map((row) => row.id)).toEqual([activeOld, signedOutRecent, expiredRecent])
      expect(lines.filter((line) => line.includes(`ended session`))).toEqual([])
    })

    await t.step("rolls back session deletion when marking push tokens deleted fails", async () => {
      const doomedSession = await insertSession(sql, userId, keyId, SessionStatus.SignedOut, 91)
      const doomedToken = await insertPushToken(sql, userId, `doomed-token`, doomedSession)
      await sql`
        CREATE FUNCTION refuse_push_token_update() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'push token refused';
        END $$
      `
      await sql`
        CREATE TRIGGER refuse_push_token_update BEFORE UPDATE ON user_push_tokens
        FOR EACH ROW EXECUTE FUNCTION refuse_push_token_update()
      `
      try {
        const step = cleanupSteps(sql, null, () => {}).find(([name]) =>
          name === `remove old ended sessions`
        )
        expect(step).toBeDefined()
        await expect(step![1]()).rejects.toThrow(`push token refused`)
      } finally {
        await sql`DROP TRIGGER refuse_push_token_update ON user_push_tokens`
        await sql`DROP FUNCTION refuse_push_token_update()`
      }

      const [stillThere] = await sql<{ id: number }[]>`
        SELECT id FROM auth_sessions WHERE id = ${doomedSession}`
      expect(stillThere).toEqual({ id: doomedSession })
      expect(await pushTokenDeletedAt(sql, doomedToken)).toBeNull()
    })
  })
})
