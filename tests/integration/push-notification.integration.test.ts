/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { JobHandler } from "@spy4x/server/outbox"
import type { PushNotificationMessage } from "@spy4x/platform/model"
import type { EmailSender } from "@spy4x/email/sender"
import { generateVapidKeyPair, type PushSendResult } from "@spy4x/integrations/push"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { NotificationKind } from "@domain/notifications"
import { createNotification } from "@server/notifications/create-notification.ts"
import {
  MAX_WAITING_PUSHES,
  PUSH_NOTIFICATION_JOB,
  pushNotificationJob,
} from "@server/jobs/push-notification.ts"
import { enqueueSignInCodeMail } from "@server/jobs/sign-in-code-mail.ts"
import { createOutboxProcessor, OUTBOX_LANES } from "@server/jobs/wiring.ts"
import { signInCodeRequests } from "@server/auth/sign-in-codes.ts"
import { createPushTokenStore, removeAllPushTokensOf } from "@server/push/push-token-store.ts"
import { createWebPushService } from "@server/push/web-push-service.ts"
import { browserKeys, fakePushService } from "@server/push/testing.ts"
import { sha256Hex } from "@spy4x/platform/tokens"
import { SecondFactorStatus, SessionStatus } from "@spy4x/server/sign-in"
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
 * Pushes run in a lane of their own, each within a deadline, and few wait per person at once.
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
async function pushVia(
  sql: postgres.Sql,
  failures: Record<string, number> = {},
  silent: readonly string[] = [],
) {
  const fake = fakePushService(failures, silent)
  const service = await createWebPushService(
    JSON.stringify(VAPID.keys),
    fake.options,
    createPushTokenStore(sql),
  )
  const messages: PushNotificationMessage[] = []
  const results: PushSendResult[] = []
  const push = {
    send: async (...args: Parameters<typeof service.send>) => {
      messages.push(args[1])
      const result = await service.send(...args)
      results.push(result)
      return result
    },
  }
  return { push, requests: fake.requests, messages, results }
}

type Push = Awaited<ReturnType<typeof pushVia>>[`push`]

/** The worker's processor for one of {@link OUTBOX_LANES}, or for every row without `lane`. */
function processorWith(
  sql: postgres.Sql,
  push: Push,
  lane?: (typeof OUTBOX_LANES)[number],
  sender: EmailSender | null = null,
) {
  return createOutboxProcessor({ sql, mail: { ...mailOff(sql), sender }, push, lane })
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

    expect((await processorWith(sql, push).drainOnce()).published).toBe(1)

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

Deno.test(`push notification: a sign-in code queued after several pushes is mailed while the first push is still being sent`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const silent = await addDevice(sql, ada)
    for (let i = 0; i < 3; i++) await notify(sql, ada, { push: true })
    const id = uuidV7()
    await signInCodeRequests(sql).create({
      id,
      email: `eve@example.com`,
      next: null,
      requestedBy: null,
      language: null,
      expiresAt: new Date(Date.now() + 600_000),
    })
    await enqueueSignInCodeMail(sql, id)

    const { push, results } = await pushVia(sql, {}, [silent])
    const pushing = Promise.withResolvers<void>()
    const watchedPush: Push = {
      send: (...args) => {
        pushing.resolve()
        return push.send(...args)
      },
    }
    const mailed = Promise.withResolvers<{ to: string; endedPushes: number }>()
    const sender = {
      send: async ({ to }: { to: string }) => {
        await pushing.promise
        mailed.resolve({ to, endedPushes: results.length })
        return { ok: true as const, id: `1` }
      },
    } as unknown as EmailSender
    const stop = new AbortController()
    const runs = OUTBOX_LANES.map((lane) =>
      processorWith(sql, watchedPush, lane, sender).run(stop.signal, 20)
    )
    try {
      expect(await mailed.promise).toEqual({ to: `eve@example.com`, endedPushes: 0 })
    } finally {
      stop.abort()
      await Promise.all(runs)
    }
  })
})

Deno.test(`push notification: a push not answered in time ends at the job's deadline, and the person's other device and the next person get theirs`, async () => {
  await withSchema(async (sql) => {
    const [ada, bob] = [await insertUser(sql), await insertUser(sql)]
    const silent = await addDevice(sql, ada)
    const answering = await addDevice(sql, ada)
    const next = await addDevice(sql, bob)
    await notify(sql, ada, { push: true })
    await notify(sql, bob, { push: true })
    const { push, results } = await pushVia(sql, {}, [silent])

    // One attempt each: the push that was given up is not retried.
    const drained = await processorWith(sql, push).drainOnce()
    expect(drained).toEqual({ claimed: 2, published: 2, failed: 0 })
    const statuses = results.map(({ deliveries }) =>
      Object.fromEntries(deliveries.map(({ endpoint, status }) => [endpoint, status]))
    )
    expect(statuses).toEqual([{ [silent]: `failed`, [answering]: `sent` }, { [next]: `sent` }])
    // The job's own deadline ended it, not the library's longer limit for one request.
    expect(results[0].error).toBe(`request cancelled by the caller`)
    expect(await pushRows(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a person's pushes past the limit are not queued, their notifications stay, and other people's pushes are queued`, async () => {
  await withSchema(async (sql) => {
    const [ada, bob] = [await insertUser(sql), await insertUser(sql)]
    await addDevice(sql, ada)
    await addDevice(sql, bob)
    for (let i = 0; i < MAX_WAITING_PUSHES + 2; i++) await notify(sql, ada, { push: true })
    await notify(sql, bob, { push: true })
    const waiting = await sql`
      SELECT user_id, count(*)::int AS pushes FROM push_messages GROUP BY user_id ORDER BY user_id
    `
    expect([...waiting]).toEqual([
      { userId: ada, pushes: MAX_WAITING_PUSHES },
      { userId: bob, pushes: 1 },
    ])
    expect(await queuedPushJobs(sql)).toHaveLength(MAX_WAITING_PUSHES + 1)
    expect(await sql`SELECT 1 FROM notifications WHERE user_id = ${ada}`)
      .toHaveLength(MAX_WAITING_PUSHES + 2)
  })
})

Deno.test(`push notification: pushes whose jobs were given up do not count against the limit`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    for (let i = 0; i < MAX_WAITING_PUSHES; i++) await notify(sql, ada, { push: true })
    // What giving a row up leaves: the job closed, its push row kept until the nightly cleanup.
    await sql`UPDATE outbox_events SET processed_at = now()`
    await notify(sql, ada, { push: true })
    expect(await queuedPushJobs(sql)).toHaveLength(MAX_WAITING_PUSHES + 1)
  })
})

Deno.test(`push notification: two writers at once stay within a person's limit, neither waits, and both notifications are kept`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    await addDevice(sql, ada)
    for (let i = 0; i < MAX_WAITING_PUSHES - 1; i++) await notify(sql, ada, { push: true })
    await sql.begin(async (tx) => {
      await createNotification(tx, {
        userId: ada,
        kind: NotificationKind.RoleChanged,
        payload: { groupName: `Team`, from: `editor`, to: `viewer` },
        link: `/groups`,
      }, { push: true })
      // Commits while the first is open; a wait for it would be cut off here as an error.
      await sql.begin(async (second) => {
        await second`SET LOCAL lock_timeout = '2s'`
        await createNotification(second, {
          userId: ada,
          kind: NotificationKind.RoleChanged,
          payload: { groupName: `Other`, from: `editor`, to: `viewer` },
          link: `/groups`,
        }, { push: true })
      })
    })
    expect(await queuedPushJobs(sql)).toHaveLength(MAX_WAITING_PUSHES)
    expect(await sql`SELECT 1 FROM notifications`).toHaveLength(MAX_WAITING_PUSHES + 1)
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

Deno.test(`push notification: only expired, non-active, missing, or other users' session tokens queue nothing`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const bob = await insertUser(sql)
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
    const deadSessions = [
      await makeSession(ada, SessionStatus.Active, `-1 minute`),
      await makeSession(ada, SessionStatus.Expired, `1 hour`),
      await makeSession(ada, SessionStatus.SignedOut, `1 hour`),
      999999,
      await makeSession(bob, SessionStatus.Active, `1 hour`),
    ]
    for (const sessionId of deadSessions) {
      await sql`
        INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, session_id)
        VALUES (${ada}, ${uuidV7()}, ${`https://push.example/${uuidV7()}`}, ${KEYS.auth},
          ${KEYS.p256dh}, ${sessionId})
      `
    }
    await notify(sql, ada, { push: true })
    expect(await pushRows(sql)).toHaveLength(0)
    expect(await queuedPushJobs(sql)).toHaveLength(0)
  })
})

Deno.test(`push notification: a mix of expired and active session tokens queues once and delivers only to the active session`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const [key] = await sql<{ id: number }[]>`
      INSERT INTO auth_keys (user_id, method, subject)
      VALUES (${ada}, 'password', ${uuidV7()}) RETURNING id
    `
    const makeSession = async (status: SessionStatus, expiresInterval: string) =>
      (await sql<{ id: number }[]>`
        INSERT INTO auth_sessions (user_id, key_id, token_hash, status, second_factor, expires_at)
        VALUES (${ada}, ${key.id}, ${uuidV7()}, ${status}, ${SecondFactorStatus.NotRequired},
          now() + ${expiresInterval}::interval)
        RETURNING id
      `)[0].id
    const activeId = await makeSession(SessionStatus.Active, `1 hour`)
    const expiredId = await makeSession(SessionStatus.Expired, `1 hour`)
    const activeEndpoint = `https://push.example/${uuidV7()}`
    await sql`
      INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, session_id)
      VALUES
        (${ada}, ${uuidV7()}, ${activeEndpoint}, ${KEYS.auth}, ${KEYS.p256dh}, ${activeId}),
        (${ada}, ${uuidV7()}, ${`https://push.example/${uuidV7()}`}, ${KEYS.auth},
          ${KEYS.p256dh}, ${expiredId})
    `
    await notify(sql, ada, { push: true })
    expect(await queuedPushJobs(sql)).toHaveLength(1)
    const { push, requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(requests.map((request) => request.endpoint)).toEqual([activeEndpoint])
  })
})

Deno.test(`push notification: a session-less token alone still queues and delivers`, async () => {
  await withSchema(async (sql) => {
    const ada = await insertUser(sql)
    const endpoint = await addDevice(sql, ada)
    await notify(sql, ada, { push: true })
    expect(await queuedPushJobs(sql)).toHaveLength(1)
    const { push, requests } = await pushVia(sql)
    await runJobs(sql, pushNotificationJob({ sql, push, log: () => {} }))
    expect(requests.map((request) => request.endpoint)).toEqual([endpoint])
  })
})
