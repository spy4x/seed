/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { generateVapidKeyPair } from "@spy4x/integrations/push"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  createPushTokenStore,
  PUSH_DEVICES_MAX,
  PUSH_REGISTRATIONS_PER_HOUR,
  PushRegistrationLimitError,
} from "@server/push/push-token-store.ts"
import { browserKeys, fakePushService } from "@server/push/testing.ts"
import { createWebPushService } from "@server/push/web-push-service.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { notified } from "./push-rows.ts"

/**
 * How many devices a person may have and add, against a real Postgres built from schema.sql: the
 * counts hold only under the lock the store takes there.
 */

const KEYS = await browserKeys()
const VAPID_JSON = JSON.stringify((await generateVapidKeyPair()).keys)

/** A person with a live session, and `register`, which adds or repeats a device as `/push` does. */
async function person(sql: postgres.Sql) {
  const userId = await insertUser(sql)
  const [key] = await sql<{ id: number }[]>`
    INSERT INTO auth_keys (user_id, method, subject)
    VALUES (${userId}, 'password', ${`push-${userId}`}) RETURNING id`
  const [session] = await sql<{ id: number }[]>`
    INSERT INTO auth_sessions (user_id, key_id, token_hash, status, second_factor, expires_at)
    VALUES (${userId}, ${key.id}, ${uuidV7()}, 1, 1, now() + interval '1 day') RETURNING id`
  const push = fakePushService()
  const service = await createWebPushService(VAPID_JSON, push.options, createPushTokenStore(sql))
  return {
    userId,
    register: (deviceId: string) =>
      service.subscribe(
        { endpoint: `https://push.example/${deviceId}`, keys: KEYS, expirationTime: null },
        deviceId,
        userId,
        session.id,
      ),
    /** How many pushes were sent to the person's devices. */
    sent: () => push.requests.length,
  }
}

/** Gives the person `count` devices, "d01" the oldest, all added more than an hour ago. */
async function addEarlier(sql: postgres.Sql, userId: number, count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, (_, index) => `d${String(index + 1).padStart(2, "0")}`)
  for (const [index, deviceId] of ids.entries()) {
    const at = new Date(Date.now() - 2 * 60 * 60_000 + index * 1000)
    await sql`
      INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, created_at,
        updated_at)
      VALUES (${userId}, ${deviceId}, ${`https://push.example/${deviceId}`}, ${KEYS.auth},
        ${KEYS.p256dh}, ${at}, ${at})`
  }
  return ids
}

/**
 * Starts both registrations while another transaction holds the person's row, and lets them go
 * once both wait on it, so they truly overlap.
 */
async function together<T>(
  sql: postgres.Sql,
  userId: number,
  start: () => [Promise<T>, Promise<T>],
): Promise<PromiseSettledResult<T>[]> {
  let both!: Promise<PromiseSettledResult<T>[]>
  await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
    both = Promise.allSettled(start())
    for (let attempt = 0; attempt < 500; attempt++) {
      const [{ waiting }] = await sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`
      if (waiting === 2) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error("The two registrations never waited on the person's row together")
  })
  return await both
}

Deno.test("the 21st device replaces the one that registered longest ago", async () => {
  await withSchema(async (sql) => {
    const { userId, register } = await person(sql)
    const other = await person(sql)
    await other.register("theirs")
    const ids = await addEarlier(sql, userId, PUSH_DEVICES_MAX)
    // The oldest registers again, so the second is now the one that did longest ago.
    await register(ids[0])
    expect(await notified(sql, userId)).toEqual(ids)

    await register("new")
    expect(await notified(sql, userId)).toEqual([ids[0], ...ids.slice(2), "new"])
    expect(await notified(sql, other.userId)).toEqual(["theirs"])
  })
})

Deno.test("two devices registering at once leave a person at the limit with 20", async () => {
  await withSchema(async (sql) => {
    const { userId, register } = await person(sql)
    const ids = await addEarlier(sql, userId, PUSH_DEVICES_MAX)
    await together(sql, userId, () => [register("new-1"), register("new-2")])
    expect(await notified(sql, userId)).toEqual([...ids.slice(2), "new-1", "new-2"])
  })
})

Deno.test("past the hourly limit a new device is refused before a push is sent", async () => {
  await withSchema(async (sql) => {
    const { userId, register, sent } = await person(sql)
    for (let index = 1; index < PUSH_REGISTRATIONS_PER_HOUR; index++) await register(`new-${index}`)
    // Two at once for the last place: one gets it.
    const last = await together(sql, userId, () => [register("last-1"), register("last-2")])
    expect(last.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"])
    const pushes = sent()
    expect(pushes).toBe(PUSH_REGISTRATIONS_PER_HOUR)

    await expect(register("late")).rejects.toThrow(PushRegistrationLimitError)
    expect(sent()).toBe(pushes)
    expect(await notified(sql, userId)).not.toContain("late")

    // A device already there registers again, and that costs nothing.
    await register("new-1")
    expect(await notified(sql, userId)).toHaveLength(PUSH_REGISTRATIONS_PER_HOUR)

    // Removing one makes no room, and an hour later there is room again.
    await createPushTokenStore(sql).remove({ userId, deviceId: "new-1" })
    await expect(register("late")).rejects.toThrow(PushRegistrationLimitError)
    await sql`UPDATE user_push_tokens SET created_at = created_at - interval '61 minutes'`
    await register("late")
    expect(await notified(sql, userId)).toContain("late")
  })
})

Deno.test("registering the same device again never uses up the hourly limit", async () => {
  await withSchema(async (sql) => {
    const { userId, register } = await person(sql)
    for (let index = 0; index < PUSH_REGISTRATIONS_PER_HOUR + 1; index++) await register("same")
    await register("other")
    expect(await notified(sql, userId)).toEqual(["other", "same"])
  })
})
