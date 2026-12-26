/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { createPushTokenStore } from "@server/push/push-token-store.ts"
import { createWebPushService } from "@server/push/web-push-service.ts"
import { browserKeys, fakePushService } from "@server/push/testing.ts"
import { generateVapidKeyPair } from "@spy4x/integrations/push"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { deviceName } from "@spy4x/net/user-agent"
import { PUSH_SUBSCRIPTION_LIMITS } from "@spy4x/platform/model"

interface IdRow extends postgres.Row {
  id: number
}

interface CountRow extends postgres.Row {
  count: number
}

const MIGRATIONS = "libs/server/db/migrations"
const PUSH_MIGRATION = "2026_09_30_0001_push_token_one_per_device.sql"
const SNAPSHOT = "libs/server/db/schema.sql"

type LimitedField = keyof typeof PUSH_SUBSCRIPTION_LIMITS
const LIMITED_FIELDS = Object.keys(PUSH_SUBSCRIPTION_LIMITS) as LimitedField[]

/**
 * Stores a push device whose `field` is `length` characters long, and says whether the database
 * took it. Each call uses a device of its own, so no call replaces another's row.
 */
async function holds(
  sql: postgres.Sql,
  userId: number,
  field: LimitedField,
  length: number,
): Promise<boolean> {
  const value = (name: LimitedField) => name === field ? "x".repeat(length) : `${field}-${length}`
  try {
    await createPushTokenStore(sql).upsert({
      userId,
      deviceId: value("deviceId"),
      endpoint: value("endpoint"),
      auth: value("auth"),
      p256dh: value("p256dh"),
    })
    return true
  } catch (error) {
    // 22001: too long for a VARCHAR. 23514: a CHECK refused it. Anything else is a broken test.
    if (error instanceof postgres.PostgresError && ["22001", "23514"].includes(error.code)) {
      return false
    }
    throw error
  }
}

const KEYS = await browserKeys()
/** Any session id: `serviceOver`'s store does not read it. */
const SESSION = 1
const VAPID_JSON = JSON.stringify((await generateVapidKeyPair()).keys)

/**
 * A service over `sql` whose push service is in memory and answers `failures` per endpoint. Its
 * users have no sessions, so it skips the session check of `upsertForSession` and stores as
 * `upsert` does; that check is tested in `reset-push-subscriptions.integration.test.ts`.
 */
async function serviceOver(sql: postgres.Sql, failures: Record<string, number> = {}) {
  const push = fakePushService(failures)
  const store = createPushTokenStore(sql)
  const service = await createWebPushService(VAPID_JSON, push.options, {
    ...store,
    upsertForSession: ({ sessionId: _, ...input }) => store.upsert(input),
  })
  return { service, endpoints: () => push.requests.map((request) => request.endpoint) }
}

async function applyMigration(sql: postgres.Sql, name: string): Promise<void> {
  await sql.unsafe(await Deno.readTextFile(`${MIGRATIONS}/${name}`))
}

async function insertUser(sql: postgres.Sql): Promise<number> {
  const rows = await sql<IdRow[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
  `
  return rows[0].id
}

Deno.test({
  name: "web push subscriptions in Postgres",
  async fn(t) {
    const connection = buildPostgresOptions(requireDbConnection())
    const admin = postgres({ ...connection, max: 1 })
    const schema = `web_push_test_${uuidV7().replace(/-/g, "")}`
    const snapshotSchema = `${schema}_snapshot`
    const open = (searchPath = schema) =>
      postgres({
        ...connection,
        max: 2,
        transform: postgres.camel,
        connection: { options: `-c search_path=${searchPath}` },
      })
    const opened: postgres.Sql[] = []
    const connect = (searchPath = schema) => {
      const sql = open(searchPath)
      opened.push(sql)
      return sql
    }
    const sql = connect()

    try {
      await admin`CREATE SCHEMA ${admin(schema)}`
      const names = [...Deno.readDirSync(MIGRATIONS)].map((entry) => entry.name).sort()
      const before = names.filter((name) => name < PUSH_MIGRATION)
      for (const name of before) await applyMigration(sql, name)

      const userA = await insertUser(sql)
      const userB = await insertUser(sql)
      // Two live rows for the same user and device, as the old code could leave behind. The
      // lower id was refreshed later (the old code updated the existing row in place), so it is
      // the live subscription and must survive.
      await sql`
        INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, updated_at)
        VALUES (${userA}, ${"phone"}, ${"https://push.example/new"}, ${KEYS.auth}, ${KEYS.p256dh},
          '2026-09-02T00:00:00Z')`
      await sql`
        INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, updated_at)
        VALUES (${userA}, ${"phone"}, ${"https://push.example/old"}, ${KEYS.auth}, ${KEYS.p256dh},
          '2026-09-01T00:00:00Z')`
      // The push migrations and every later one, applied to a table that holds rows, as it is on
      // a deployed database.
      for (const name of names.filter((name) => name >= PUSH_MIGRATION)) {
        await applyMigration(sql, name)
      }

      await t.step(
        "migration erases the deleted duplicate and keeps the refreshed subscription intact",
        async () => {
          const rows = await sql`
            SELECT endpoint, deleted_at IS NOT NULL AS deleted,
              auth = ${KEYS.auth} AND p256dh = ${KEYS.p256dh} AS intact,
              auth = '' AND p256dh = '' AS erased
            FROM user_push_tokens ORDER BY deleted`
          expect([...rows]).toEqual([
            { endpoint: "https://push.example/new", deleted: false, intact: true, erased: false },
            { endpoint: "", deleted: true, intact: false, erased: true },
          ])
        },
      )

      await t.step("subscribing twice from one device keeps one live subscription", async () => {
        const { service } = await serviceOver(sql)
        for (const endpoint of ["https://push.example/a1", "https://push.example/a2"]) {
          await service.subscribe(
            { endpoint, keys: KEYS, expirationTime: null },
            "tablet",
            userB,
            SESSION,
          )
        }
        const rows = await sql<CountRow[]>`
          SELECT COUNT(*)::int AS count FROM user_push_tokens
          WHERE user_id = ${userB} AND device_id = ${"tablet"} AND deleted_at IS NULL`
        expect(rows[0].count).toBe(1)
      })

      await t.step(
        "a device stored again from another session keeps one row, named after that session's browser",
        async () => {
          const user = await insertUser(sql)
          const [key] = await sql<IdRow[]>`
            INSERT INTO auth_keys (user_id, method, subject)
            VALUES (${user}, 'password', ${`named-${user}`}) RETURNING id`
          // `device_name` is what sign-in worked out from the browser's user agent (`deviceOf`).
          const session = async (deviceName: string) =>
            (await sql<IdRow[]>`
              INSERT INTO auth_sessions (user_id, key_id, token_hash, status, second_factor,
                expires_at, device_name)
              VALUES (${user}, ${key.id}, ${uuidV7()}, 1, 1, now() + interval '1 day',
                ${deviceName})
              RETURNING id`)[0].id
          const store = createPushTokenStore(sql)
          const input = {
            userId: user,
            deviceId: "named",
            endpoint: "https://push.example/n",
            ...KEYS,
          }
          const first = await store.upsertForSession({ ...input, sessionId: await session("") })
          expect(first?.deviceName).toBe("")
          const again = await store.upsertForSession({
            ...input,
            sessionId: await session("Firefox on Linux"),
          })
          expect(again?.deviceName).toBe("Firefox on Linux")
          const rows = await sql<{ deviceName: string }[]>`
            SELECT device_name FROM user_push_tokens
            WHERE user_id = ${user} AND device_id = ${"named"} AND deleted_at IS NULL`
          expect(rows.map((row) => row.deviceName)).toEqual(["Firefox on Linux"])
          expect((await store.listByUser(user)).map((row) => row.deviceName))
            .toEqual(["Firefox on Linux"])

          // A 400-character user agent, as a client may send: the name stays short.
          const agent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) `.padEnd(371, `x`) +
            ` Gecko/20100101 Firefox/131.0`
          expect(agent).toHaveLength(400)
          const long = await store.upsertForSession({
            ...input,
            sessionId: await session(deviceName(agent)),
          })
          expect(long?.deviceName).toBe("Firefox on Windows")
        },
      )

      await t.step("subscriptions survive an API restart and send stays per user", async () => {
        const { service: before } = await serviceOver(sql)
        await before.subscribe(
          {
            endpoint: "https://push.example/a-laptop",
            keys: KEYS,
            expirationTime: null,
          },
          "laptop",
          userA,
          SESSION,
        )
        // A restart: a new client and a new service over the same database, nothing in memory.
        const restartedSql = connect()
        const { service: restarted, endpoints } = await serviceOver(restartedSql)
        await restarted.send(userA, { title: "Hi", body: "There", url: null })
        expect(endpoints().sort()).toEqual([
          "https://push.example/a-laptop",
          "https://push.example/new",
        ])
      })

      await t.step("a gone subscription is deleted for its user only", async () => {
        // The same browser signed in as user B holds the same endpoint; it is not A's to delete.
        await sql`
          INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh)
          VALUES (${userB}, ${"phone"}, ${"https://push.example/new"}, ${KEYS.auth}, ${KEYS.p256dh})`
        const { service } = await serviceOver(sql, { "https://push.example/new": 410 })
        await service.send(userA, { title: "Hi", body: "There", url: null })
        const devices = await service.deviceList(userA)
        expect(devices.map((device) => device.deviceId)).toEqual(["laptop"])
        expect((await service.deviceList(userB)).length).toBe(2)
      })

      await t.step("unsubscribing one user leaves another user's same device id live", async () => {
        const { service } = await serviceOver(sql)
        for (const user of [userA, userB]) {
          await service.subscribe(
            {
              endpoint: `https://push.example/shared-${user}`,
              keys: KEYS,
              expirationTime: null,
            },
            "shared",
            user,
            SESSION,
          )
        }
        await service.unsubscribe("shared", userA)
        const ids = (device: string, user: number) =>
          service.deviceList(user).then((list) => list.filter((d) => d.deviceId === device).length)
        expect(await ids("shared", userA)).toBe(0)
        expect(await ids("shared", userB)).toBe(1)
      })

      await t.step("a push address as long as the request limit is stored", async () => {
        const { service } = await serviceOver(sql)
        const endpoint = "https://push.example/".padEnd(PUSH_SUBSCRIPTION_LIMITS.endpoint, "a")
        await service.subscribe(
          { endpoint, keys: KEYS, expirationTime: null },
          "long",
          userA,
          SESSION,
        )
        const rows = await sql<{ endpoint: string }[]>`
          SELECT endpoint FROM user_push_tokens
          WHERE user_id = ${userA} AND device_id = ${"long"} AND deleted_at IS NULL`
        expect(rows.map((row) => row.endpoint)).toEqual([endpoint])
      })

      await t.step("a push address of the limit in three-byte characters is stored", async () => {
        // The limit counts characters; in UTF-8 this value is three times as many bytes.
        const endpoint = "€".repeat(PUSH_SUBSCRIPTION_LIMITS.endpoint)
        await createPushTokenStore(sql).upsert({
          userId: userA,
          deviceId: "wide",
          endpoint,
          ...KEYS,
        })
        const rows = await sql<{ bytes: number }[]>`
          SELECT octet_length(endpoint)::int AS bytes FROM user_push_tokens
          WHERE user_id = ${userA} AND device_id = ${"wide"} AND deleted_at IS NULL`
        expect(rows.map((row) => row.bytes)).toEqual([PUSH_SUBSCRIPTION_LIMITS.endpoint * 3])
      })

      await admin`CREATE SCHEMA ${admin(snapshotSchema)}`
      const snapshotSql = connect(snapshotSchema)
      await snapshotSql.unsafe(await Deno.readTextFile(SNAPSHOT))
      const snapshotUser = await insertUser(snapshotSql)
      const databases = [
        { name: "the migrated database", client: sql, user: userA },
        { name: "schema.sql", client: snapshotSql, user: snapshotUser },
      ]
      for (const { name, client, user } of databases) {
        await t.step(`${name} erases the endpoint and keys on unsubscribe`, async () => {
          const { service } = await serviceOver(client)
          await service.subscribe(
            { endpoint: "https://push.example/remove", keys: KEYS, expirationTime: null },
            "remove",
            user,
            SESSION,
          )
          await service.unsubscribe("remove", user)
          await service.unsubscribe("remove", user)
          const rows = await client`
            SELECT endpoint = '' AND auth = '' AND p256dh = '' AS erased
            FROM user_push_tokens
            WHERE user_id = ${user} AND device_id = 'remove' AND deleted_at IS NOT NULL`
          expect([...rows]).toEqual([{ erased: true }])
        })
        for (const field of LIMITED_FIELDS) {
          const limit = PUSH_SUBSCRIPTION_LIMITS[field]
          await t.step(
            `${name} holds ${limit} characters in ${field} and refuses ${limit + 1}`,
            async () => {
              expect(await holds(client, user, field, limit)).toBe(true)
              expect(await holds(client, user, field, limit + 1)).toBe(false)
            },
          )
        }
        await t.step(`${name} holds a 100-character device name and refuses 101`, async () => {
          const named = (length: number) =>
            client`
              INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, device_name)
              VALUES (${user}, ${`name-${length}`}, ${"https://push.example/name"}, ${KEYS.auth},
                ${KEYS.p256dh}, ${"n".repeat(length)})`
          await named(100)
          await expect(named(101)).rejects.toThrow(/device_name/)
        })
      }
    } finally {
      try {
        await admin`DROP SCHEMA IF EXISTS ${admin(snapshotSchema)} CASCADE`
        await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
      } finally {
        for (const client of opened) await client.end()
        await admin.end()
      }
    }
  },
})
