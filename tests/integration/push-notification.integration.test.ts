/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { JobHandler } from "@spy4x/server/outbox"
import type { PushNotificationMessage } from "@spy4x/platform/model"
import { generateVapidKeyPair } from "@spy4x/integrations/push"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { NotificationKind } from "@domain/notifications"
import { createNotification } from "@server/notifications/create-notification.ts"
import { PUSH_NOTIFICATION_JOB, pushNotificationJob } from "@server/jobs/push-notification.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { createPushTokenStore, removeAllPushTokensOf } from "@server/push/push-token-store.ts"
import { createWebPushService } from "@server/push/web-push-service.ts"
import { browserKeys, fakePushService } from "@server/push/testing.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * A notification written with `{ push: true }` (#1807) against a real Postgres built from
 * schema.sql, with real VAPID keys and an in-memory push service: the job is queued with the
 * notification and only when it commits and the person has a live device, naming its
 * `push_messages` row, and it pushes the inbox's sentence, in the person's saved
 * language, to each of their devices, or to nobody when the person or the notification is gone.
 * Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it fails
 * when they are missing.
 */

const VAPID = await generateVapidKeyPair()
const KEYS = await browserKeys()
function mailOff(sql: postgres.Sql) {
  const brand = { webAppUrl: `https://app.example.com` }
  return { store: createPostgresAuthStore(sql), sender: null, brand, log: () => {} }
}

/** A web push service over a fake push service, which also records each message it is given. */
async function pushVia(sql: postgres.Sql, failures: Record<string, number> = {}) {
  const fake = fakePushService(failures)
  const service = await createWebPushService(
    JSON.stringify(VAPID.keys),
    fake.options,
    createPushTokenStore(sql),
  )
  const messages: PushNotificationMessage[] = []
  const push = {
    send: (...args: Parameters<typeof service.send>) => {
      messages.push(args[1])
      return service.send(...args)
    },
  }
  return { push, requests: fake.requests, messages }
}

async function addDevice(sql: postgres.Sql, userId: number): Promise<string> {
  const endpoint = `https://push.example/${uuidV7()}`
  await createPushTokenStore(sql).upsert({ userId, deviceId: uuidV7(), endpoint, ...KEYS })
  return endpoint
}

function notify(sql: postgres.Sql, userId: number, options?: { push?: boolean }) {
  return sql.begin((tx) =>
    createNotification(tx, {
      userId,
      kind: NotificationKind.RoleChanged,
      payload: { groupName: `Team`, from: `editor`, to: `viewer` },
      link: `/groups`,
    }, options)
  )
}

async function queuedPushJobs(sql: postgres.Sql) {
  return await sql<{ aggregateId: string }[]>`
    SELECT aggregate_id::text FROM outbox_events WHERE event_kind = ${PUSH_NOTIFICATION_JOB}
  `
}

async function pushRows(sql: postgres.Sql) {
  return await sql<{ id: string }[]>`SELECT id::text FROM push_messages`
}

/** Runs the job for every queued push row, as the worker would. */
async function runJobs(sql: postgres.Sql, job: JobHandler) {
  for (const { aggregateId } of await queuedPushJobs(sql)) {
    await job({ aggregateId } as Parameters<JobHandler>[0])
  }
}

Deno.test(`push notification: a committed notification asked to push writes one row and queues one job naming it`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    const rows = await pushRows(sql)
    expect(rows).toHaveLength(1)
    expect(await queuedPushJobs(sql)).toEqual([{ aggregateId: rows[0].id }])
  })
})

Deno.test(`push notification: a notification without push writes no row and queues no job`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await notify(sql, ada)
    expect(await pushRows(sql)).toHaveLength(0)
    expect(await queuedPushJobs(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a person with no live device gets no row and no job`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await notify(sql, ada, { push: true })
    await addDevice(sql, ada)
    await removeAllPushTokensOf(sql, ada)
    await notify(sql, ada, { push: true })
    expect(await pushRows(sql)).toHaveLength(0)
    expect(await queuedPushJobs(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a rolled-back notification writes no row, queues no job and pushes nothing`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await sql.begin(async (tx) => {
      await createNotification(tx, {
        userId: ada,
        kind: NotificationKind.RoleChanged,
        payload: { groupName: `Team`, from: `editor`, to: `viewer` },
        link: `/groups`,
      }, { push: true })
      throw new Error(`roll back`)
    }).catch(() => {})
    const { push, requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(await pushRows(sql)).toHaveLength(0)
    expect(await queuedPushJobs(sql)).toHaveLength(0)
    expect(requests).toHaveLength(0)
  })
})

Deno.test(`push notification: the worker pushes the sentence in the saved language to each device, linking to the notification`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const bob = await insertUser(sql)
    await sql`
      INSERT INTO user_preferences (user_id, value) VALUES (${ada}, ${sql.json({ language: `de` })})
    `
    const devices = [await addDevice(sql, ada), await addDevice(sql, ada)]
    await addDevice(sql, bob)
    await notify(sql, ada, { push: true })
    const { push, requests, messages } = await pushVia(sql)

    const processor = createOutboxProcessor(
      sql,
      mailOff(sql),
      null,
      null,
      0,
      true,
      null,
      undefined,
      null,
      null,
      null,
      null,
      null,
      globalThis.fetch,
      null,
      undefined,
      undefined,
      undefined,
      push,
    )
    expect((await processor.drainOnce()).published).toBe(1)

    expect(requests.map((request) => request.endpoint).sort()).toEqual(devices.sort())
    expect(messages).toEqual([{
      title: `Du bist jetzt Betrachter in „Team“.`,
      body: null,
      url: `/groups`,
    }])
    expect(await pushRows(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a person whose devices are gone by the time the job runs gets no push, and the row goes`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    await removeAllPushTokensOf(sql, ada)
    const { push, requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(requests).toHaveLength(0)
    expect(await pushRows(sql)).toHaveLength(0)
  })
})

for (const column of [`deleted_at`, `blocked_at`]) {
  Deno.test(`push notification: a person whose ${column} is set by the time the job runs gets no push, and the row goes`, async () => {
    await withSchema(async (sql) => {
      const ada = await insertUser(sql)
      await addDevice(sql, ada)
      await notify(sql, ada, { push: true })
      await sql`UPDATE users SET ${sql(column)} = now() WHERE id = ${ada}`
      const { push, requests } = await pushVia(sql)
      await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
      expect(requests).toHaveLength(0)
      expect(await pushRows(sql)).toHaveLength(0)
    })
  })
}

Deno.test(`push notification: a notification deleted before the job runs is not pushed`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    await sql`DELETE FROM notifications`
    const { push, requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(requests).toHaveLength(0)
  })
})

Deno.test(`push notification: with push off the job sends nothing, and the row goes`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    const { requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push: null, log: () => {} }))
    expect(requests).toHaveLength(0)
    expect(await pushRows(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a device the push service refuses is logged without its address, and the job ends without a retry, and the row goes`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const refused = await addDevice(sql, ada)
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    const { push, requests } = await pushVia(sql, { [refused]: 500 })
    const lines: string[] = []
    await runJobs(sql, pushNotificationJob({ sql, push, log: (line) => lines.push(line) }))
    expect(requests).toHaveLength(2)
    expect(lines).toHaveLength(1)
    expect(lines[0]).not.toContain(`push.example`)
    expect(lines[0]).not.toContain(`Team`)
    expect(await pushRows(sql)).toHaveLength(0)
  })
})
