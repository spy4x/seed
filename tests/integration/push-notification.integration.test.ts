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
import { sha256Hex } from "@spy4x/platform/tokens"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { GroupRole, GroupTransferCommand } from "@domain/groups"
import { UserMFAStatus, UserRole } from "@domain/identity"
import { handOverBinnedGroups } from "@server/auth/account-deletion.ts"
import { AdminGroupActOutcome, adminGroupRows } from "@server/groups/admin-groups.ts"
import {
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { createGroupTransferHandler } from "../../apps/api/features/groups/handlers.ts"
import { insertUser, operatorUser, team, withSchema } from "./group-team.ts"

/**
 * A notification written with `{ push: true }` against a real Postgres built from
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

Deno.test(`push notification: Automatic follows the first device's language`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await sql`INSERT INTO user_preferences (user_id, first_locale) VALUES (${ada}, 'de-DE')`
    await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    const { push, messages } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(messages[0].title).toBe(`Du bist jetzt Betrachter in „Team“.`)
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

// https://github.com/spy4x/seed/issues/2671
for (
  const action of [
    `invitation`,
    `role change`,
    `app transfer`,
    `admin transfer`,
    `account deletion transfer`,
  ]
) {
  Deno.test(`group push: ${action} queues one localized message for every device of the recipient`, async () => {
    await withSchema(async (sql) => {
      const { repository, groupId, owner, admin, editor, stranger, viewer } = await team(sql)
      const recipient = action === `invitation`
        ? stranger
        : action === `role change`
        ? editor
        : admin
      await sql`INSERT INTO user_preferences (user_id, value) VALUES (${recipient}, ${
        sql.json({ language: `de` })
      })`
      const devices = [await addDevice(sql, recipient), await addDevice(sql, recipient)]
      await addDevice(sql, owner)
      let title = `„Team“ gehört jetzt dir.`
      let url = `/groups/${groupId}`
      if (action === `invitation`) {
        await addDevice(sql, viewer)
        await sql`INSERT INTO auth_email_owners (email, user_id) VALUES
          ('sam@example.com', ${stranger}), ('vi@example.com', ${viewer})`
        const invitations = new PostgresInvitationRepository(sql)
        for (const email of [null, `vi@example.com`, `nobody@example.com`, `sam@example.com`]) {
          expect(await queuedPushJobs(sql)).toHaveLength(0)
          await invitations.create(
            {
              groupId,
              role: GroupRole.EDITOR,
              expiresInDays: 7,
              maxUses: 1,
              email,
              tokenHash: await sha256Hex(newInvitationToken()),
            },
            admin,
            { maxMembers: null, memberRoles: true },
          )
        }
        title = `Du wurdest als Bearbeiter in „Team“ eingeladen.`
        url = `/groups`
      } else if (action === `role change`) {
        await repository.changeMemberRole(groupId, editor, GroupRole.EDITOR, owner)
        expect(await queuedPushJobs(sql)).toHaveLength(0)
        await repository.changeMemberRole(groupId, editor, GroupRole.VIEWER, owner)
        title = `Du bist jetzt Betrachter in „Team“.`
      } else if (action === `app transfer`) {
        const auth = {
          hasPassword: () => Promise.resolve(true),
          checkPassword: () => Promise.resolve(true),
          emit: () => {
            throw new Error(`unexpected immediate transfer event`)
          },
        }
        const handle = createGroupTransferHandler(repository, auth)
        await handle(
          new GroupTransferCommand({
            actor: {
              userId: owner,
              userMfa: UserMFAStatus.NOT_CONFIGURED,
              sessionSecondFactor: SecondFactorStatus.NotRequired,
            },
            groupId,
            userId: admin,
            name: `Team`,
            password: `password`,
            providerProof: false,
          }),
        )
      } else if (action === `admin transfer`) {
        const supervisor = {
          id: await operatorUser(sql, UserRole.SUPERVISOR),
          role: UserRole.SUPERVISOR,
        }
        expect(await adminGroupRows(sql).transferOwnership(supervisor, groupId, admin)).toBe(
          AdminGroupActOutcome.Done,
        )
      } else {
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`
        await expect(sql.begin(async (tx) => {
          await handOverBinnedGroups(tx, owner)
          throw new Error(`roll back handover`)
        })).rejects.toThrow(`roll back handover`)
        expect(await queuedPushJobs(sql)).toHaveLength(0)
        await sql.begin((tx) => handOverBinnedGroups(tx, owner))
      }
      expect(await queuedPushJobs(sql)).toHaveLength(1)
      const { push, requests, messages } = await pushVia(sql)
      await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
      expect(messages).toEqual([{ title, body: null, url }])
      expect(requests.map((request) => request.endpoint).sort()).toEqual(devices.sort())
    })
  })
}

Deno.test(`group push: neither removal path queues a push`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, editor, admin } = await team(sql)
    await addDevice(sql, editor)
    await addDevice(sql, admin)
    await repository.removeMember(groupId, editor, owner)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    expect(await adminGroupRows(sql).removeMember(operator, groupId, admin)).toBe(
      AdminGroupActOutcome.Done,
    )
    expect(await queuedPushJobs(sql)).toHaveLength(0)
  })
})
