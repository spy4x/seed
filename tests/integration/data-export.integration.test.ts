/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { unzipSync } from "fflate"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DataExportStatus, TELEGRAM_METHOD } from "@domain/identity"
import { NotificationKind } from "@domain/notifications"
import {
  DATA_EXPORT_BUILD_JOB,
  dataExportKey,
  latestDataExport,
  readyDataExportFile,
  requestDataExport,
} from "@server/auth/data-export.ts"
import {
  hardDeleteAccount,
  HardDeleteOutcome,
  recordAccountDeletion,
} from "@server/auth/account-deletion.ts"
import { createGuestIdentity, deleteGuest } from "@server/auth/guests.ts"
import type { ServerFiles } from "@server/files/files.ts"
import {
  buildDataExport,
  DATA_EXPORT_EXPIRE_JOB,
  DATA_EXPORT_MAIL_JOB,
  dataExportBuildJob,
  dataExportExpireJob,
  writeDataExport,
} from "@server/jobs/data-export.ts"
import { DATA_EXPORT_SECTIONS } from "@server/jobs/data-export-sections.ts"
import { type JobDeps, JOBS } from "@server/jobs/registry.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { team, withSchema } from "./group-team.ts"

/**
 * A person's data export against a real Postgres built from schema.sql: what the ZIP holds and
 * leaves out, one request a day, the build job and the file's expiry. Needs "DB_HOST", "DB_USER",
 * "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it fails when they are missing.
 */

/** Values that must never leave the database in an export. */
const SECRETS = {
  password: `argon2id$secret-password-hash`,
  session: `a1`.repeat(32),
  totp: `JBSWY3DPEHPK3PXPSECRET`,
  apiToken: `b2`.repeat(32),
  invitation: `c3`.repeat(32),
  pushAuth: `push-auth-secret`,
  pushKey: `push-p256dh-secret`,
  pushEndpoint: `https://push.example.com/send/endpoint-secret`,
  subscriberKey: `subscriber-unsubscribe-key`,
}

/** A fake store that keeps what it was given. */
function memoryFiles() {
  const stored = new Map<string, Uint8Array>()
  const files: ServerFiles = {
    put: (key, body) => (stored.set(key, body), Promise.resolve()),
    read: (key) => Promise.resolve(stored.get(key) ?? null),
    delete: (key) => (stored.delete(key), Promise.resolve()),
    readRange: () => Promise.resolve(null),
    deleteOlderThan: () => Promise.resolve(0),
  }
  return { files, stored }
}

async function note(sql: postgres.Sql, groupId: string, userId: number, title: string) {
  const id = uuidV7()
  await sql`
    INSERT INTO notes (id, group_id, title, body, change_sequence, created_by_user_id,
      updated_by_user_id)
    VALUES (${id}, ${groupId}, ${title}, ${`Body of ${title}`}, 1, ${userId}, ${userId})
  `
  return id
}

/** The person's sign-in rows, every one holding a secret from {@link SECRETS}. */
async function signInRows(sql: postgres.Sql, userId: number, groupId: string) {
  const email = `person-${userId}@example.com`
  await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${userId})`
  const [key] = await sql<{ id: number }[]>`
    INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
    VALUES (${userId}, 'password', ${email}, ${email}, ${SECRETS.password}, now())
    RETURNING id
  `
  await sql`
    INSERT INTO auth_sessions (user_id, key_id, token_hash, status, second_factor, expires_at,
      device_name)
    VALUES (${userId}, ${key.id}, ${SECRETS.session}, 1, 1, now() + interval '1 day',
      'Firefox on Linux')
  `
  await sql`INSERT INTO user_totp (user_id, secret, confirmed_at) VALUES (${userId}, ${SECRETS.totp}, now())`
  await sql`
    INSERT INTO api_tokens (id, user_id, group_id, name, token_hash, access)
    VALUES (${uuidV7()}, ${userId}, ${groupId}, 'Zapier', ${SECRETS.apiToken}, 1)
  `
  await sql`
    INSERT INTO group_invitations (id, group_id, token_hash, role, email, created_by_user_id,
      expires_at)
    VALUES (${uuidV7()}, ${groupId}, ${SECRETS.invitation}, 1, 'invitee@example.com', ${userId},
      now() + interval '7 days')
  `
  await sql`
    INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh)
    VALUES (${userId}, 'device-1', ${SECRETS.pushEndpoint}, ${SECRETS.pushAuth}, ${SECRETS.pushKey})
  `
  await sql`
    INSERT INTO subscribers (list_id, email, key, subscribed_at)
    VALUES ('news', ${email}, ${SECRETS.subscriberKey}, now())
  `
}

/** The ZIP's files as text, a byte-order mark kept. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const decoder = new TextDecoder(`utf-8`, { ignoreBOM: true })
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([name, file]) => [name, decoder.decode(file)]),
  )
}

Deno.test("data export: holds the person's own rows, as JSON and one CSV per section", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await sql`UPDATE users SET first_name = 'Ada', last_name = 'Lovelace' WHERE id = ${editor}`
    const mine = await note(sql, groupId, editor, `Mine, with "quotes", commas`)
    await signInRows(sql, editor, groupId)

    const files = unzip(await buildDataExport(sql, editor, new Date(`2026-10-23T10:00:00Z`)))

    expect(Object.keys(files).sort()).toEqual(
      [`README.txt`, `data.json`, ...DATA_EXPORT_SECTIONS.map((s) => `${s.name}.csv`)].sort(),
    )
    const data = JSON.parse(files[`data.json`])
    expect(data).toMatchObject({
      format: `seed.data-export`,
      exportedAt: `2026-10-23T10:00:00.000Z`,
    })
    expect(data.sections.profile).toEqual([expect.objectContaining({
      firstName: `Ada`,
      lastName: `Lovelace`,
    })])
    expect(data.sections.notes.map((n: { id: string }) => n.id)).toEqual([mine])
    expect(data.sections.groups.map((g: { role: string }) => g.role).sort()).toEqual([
      `editor`,
      `owner`,
    ])
    expect(data.sections.sessions[0]).toMatchObject({
      device: `Firefox on Linux`,
      status: `active`,
    })
    // Dates are ISO 8601 in UTC.
    expect(data.sections.notes[0].createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    // A CSV file is UTF-8 with a byte-order mark and a header row, its cells quoted as needed.
    const notes = files[`notes.csv`].split(`\r\n`)
    expect(notes[0]).toBe(`\uFEFFid,groupId,title,body,tagIds,createdAt,updatedAt,deletedAt`)
    expect(notes[1]).toContain(`"Mine, with ""quotes"", commas"`)
  })
})

Deno.test("data export: leaves out other people's notes, tags and groups, even in a shared group", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, owner, stranger } = await team(sql)
    const [strangers] = await sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${stranger}
    `
    await note(sql, groupId, editor, `Editor's note`)
    await note(sql, groupId, owner, `Owner's note in the shared group`)
    await note(sql, strangers.groupId, stranger, `Stranger's note`)
    await sql`
      INSERT INTO tags (id, group_id, name, change_sequence, created_by_user_id)
      VALUES (${uuidV7()}, ${groupId}, 'Owner tag', 1, ${owner})
    `

    const text = Object.values(unzip(await buildDataExport(sql, editor, new Date()))).join(`\n`)

    expect(text).toContain(`Editor's note`)
    expect(text).not.toContain(`Owner's note`)
    expect(text).not.toContain(`Stranger's note`)
    expect(text).not.toContain(`Owner tag`)
    expect(text).not.toContain(strangers.groupId)
  })
})

Deno.test("data export: lists the files the person attached, never another person's or the stored key", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, owner } = await team(sql)
    const shared = await note(sql, groupId, owner, `Owner's note`)
    const [mine, theirs] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES
        (${mine}, ${shared}, ${`attachments/${mine}`}, 'scan.pdf', 'application/pdf', 700, ${editor}),
        (${theirs}, ${shared}, ${`attachments/${theirs}`}, 'owner.png', 'image/png', 300, ${owner})
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const rows = JSON.parse(files[`data.json`]).sections.attachments

    expect(rows).toEqual([expect.objectContaining({
      id: mine,
      kind: `note`,
      recordId: shared,
      groupId,
      name: `scan.pdf`,
      contentType: `application/pdf`,
      sizeBytes: 700,
    })])
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`owner.png`)
    expect(text).not.toContain(`attachments/${mine}`)
    expect(text).not.toContain(`Owner's note`)
    expect(files[`attachments.csv`].split(`\r\n`)[0]).toBe(
      `\uFEFFid,kind,recordId,groupId,name,contentType,sizeBytes,createdAt`,
    )
  })
})

Deno.test("data export: lists the imports the person started, never the file or another person's", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, owner } = await team(sql)
    const [mine, theirs] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO imports (id, group_id, user_id, kind, status, file_name, file_size, file)
      VALUES
        (${mine}, ${groupId}, ${editor}, 'notes', 1, 'mine.csv', 15, ${
      new TextEncoder().encode(`file-secret-row`)
    }),
        (${theirs}, ${groupId}, ${owner}, 'notes', 1, 'owners.csv', 3, NULL)
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))

    const { imports } = JSON.parse(files[`data.json`]).sections
    expect(imports[0]).not.toHaveProperty(`file`)
    expect(imports).toEqual([expect.objectContaining({
      id: mine,
      groupId,
      kind: `notes`,
      fileName: `mine.csv`,
      fileSize: 15,
    })])
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`owners.csv`)
    expect(text).not.toContain(`file-secret-row`)
  })
})

Deno.test("data export: holds the feedback the person sent, never another person's or who marked it done", async () => {
  await withSchema(async (sql) => {
    const { editor, owner } = await team(sql)
    const [mine, theirs] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO feedback (id, user_id, message, rating, may_quote, page, done_at, done_by)
      VALUES
        (${mine}, ${editor}, 'Mine', 4, true, '/notes', now(), ${owner}),
        (${theirs}, ${owner}, 'Owners feedback', NULL, false, '/', NULL, NULL)
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))

    const { feedback } = JSON.parse(files[`data.json`]).sections
    expect(feedback).toEqual([expect.objectContaining({
      id: mine,
      message: `Mine`,
      rating: 4,
      mayQuote: true,
      page: `/notes`,
    })])
    expect(feedback[0]).not.toHaveProperty(`doneBy`)
    expect(feedback[0].doneAt).not.toBeNull()
    expect(Object.values(files).join(`\n`)).not.toContain(`Owners feedback`)
  })
})

Deno.test("data export: lists the plans an operator gave the person's own groups, never the reason, the note or another group's", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin, editor, stranger } = await team(sql)
    const [strangers] = await sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${stranger}
    `
    await sql`
      INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at, ends_at,
        ended_at, ended_by, end_note)
      VALUES
        (${uuidV7()}, ${groupId}, 'team', 'open-gift-reason', ${stranger},
          '2026-11-01T10:00:00Z', NULL, NULL, NULL, NULL),
        (${uuidV7()}, ${groupId}, 'pro', 'ended-gift-reason', ${stranger},
          '2026-09-01T10:00:00Z', '2026-12-01T10:00:00Z', '2026-10-01T10:00:00Z', ${stranger},
          'ended-gift-note'),
        (${uuidV7()}, ${strangers.groupId}, 'pro', 'strangers-gift-reason', ${owner},
          '2026-10-01T10:00:00Z', NULL, NULL, NULL, NULL)
    `

    const files = unzip(await buildDataExport(sql, owner, new Date()))

    expect(JSON.parse(files[`data.json`]).sections.gifted_plans).toEqual([
      {
        groupId,
        planId: `pro`,
        givenAt: `2026-09-01T10:00:00.000Z`,
        endsAt: `2026-12-01T10:00:00.000Z`,
        endedAt: `2026-10-01T10:00:00.000Z`,
      },
      {
        groupId,
        planId: `team`,
        givenAt: `2026-11-01T10:00:00.000Z`,
        endsAt: null,
        endedAt: null,
      },
    ])
    expect(files[`gifted_plans.csv`].split(`\r\n`)[0])
      .toBe(`\uFEFFgroupId,planId,givenAt,endsAt,endedAt`)
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`gift-reason`)
    expect(text).not.toContain(`ended-gift-note`)
    expect(text).not.toContain(strangers.groupId)
    for (const member of [admin, editor]) {
      const theirs = unzip(await buildDataExport(sql, member, new Date()))
      expect(JSON.parse(theirs[`data.json`]).sections.gifted_plans).toEqual([])
    }
  })
})

Deno.test("data export: holds no secret, token, hash or key, nor another person's address", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await signInRows(sql, editor, groupId)

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const text = Object.values(files).join(`\n`)

    for (const [name, secret] of Object.entries(SECRETS)) {
      expect({ name, found: text.includes(secret) }).toEqual({ name, found: false })
    }
    expect(text).not.toContain(`invitee@example.com`)
    const fields = DATA_EXPORT_SECTIONS.flatMap((section) => section.columns)
    expect(fields.filter((field) => /token|hash|secret|password|p256dh|^auth$|^key$/i.test(field)))
      .toEqual([])
    // Each section still held the person's row, so the check above read real data.
    const data = JSON.parse(files[`data.json`]).sections
    for (
      const name of [`sign_in_methods`, `sessions`, `api_tokens`, `push_devices`, `newsletters`]
    ) {
      expect({ name, rows: data[name].length }).toEqual({ name, rows: 1 })
    }
  })
})

Deno.test("data export: names each push device as the profile does", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    await sql`
      INSERT INTO user_push_tokens (user_id, device_id, device_name, endpoint, auth, p256dh)
      VALUES (${editor}, 'device-1', 'Safari on iPhone', 'https://push.example.invalid/1', 'a', 'k')
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const data = JSON.parse(files[`data.json`]).sections

    expect(data.push_devices.map((row: { deviceName: string }) => row.deviceName))
      .toEqual([`Safari on iPhone`])
    expect(files[`push_devices.csv`].split(`\r\n`)[0])
      .toBe(`﻿deviceId,deviceName,createdAt,removedAt`)
  })
})

Deno.test("data export: lists the person's linked Telegram account and when it was linked, not as a sign-in method, and no one else's", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, owner } = await team(sql)
    await signInRows(sql, editor, groupId)
    await sql`
      INSERT INTO auth_keys (user_id, method, subject, created_at)
      VALUES (${editor}, ${TELEGRAM_METHOD}, '900000001', '2026-10-20T08:00:00Z'),
        (${owner}, ${TELEGRAM_METHOD}, '900000002', now())
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const data = JSON.parse(files[`data.json`]).sections

    expect(data.telegram).toEqual([
      { telegramUserId: `900000001`, linkedAt: `2026-10-20T08:00:00.000Z` },
    ])
    expect(data.sign_in_methods.map((row: { method: string }) => row.method)).toEqual([`password`])
    expect(files[`telegram.csv`].split(`\r\n`)[0]).toBe(`﻿telegramUserId,linkedAt`)
    expect(Object.values(files).join(`\n`)).not.toContain(`900000002`)
  })
})

Deno.test("data export: holds the person's weekly digest setting, and no one else's", async () => {
  await withSchema(async (sql) => {
    const { editor, owner } = await team(sql)
    await sql`
      INSERT INTO weekly_digests (user_id, id, weekday, hour, time_zone, next_at, window_from,
        created_at, updated_at)
      VALUES
        (${editor}, ${uuidV7()}, 1, 9, 'Europe/Berlin', '2027-03-22T08:00:00Z',
          '2027-03-17T10:00:00Z', '2027-03-17T10:00:00Z', '2027-03-17T10:00:00Z'),
        (${owner}, ${uuidV7()}, 5, 18, 'Asia/Tokyo', '2027-03-19T09:00:00Z', now(), now(), now())
    `

    const data = JSON.parse(unzip(await buildDataExport(sql, editor, new Date()))[`data.json`])

    expect(data.sections.weekly_digest).toEqual([{
      weekday: 1,
      hour: 9,
      timeZone: `Europe/Berlin`,
      nextAt: `2027-03-22T08:00:00.000Z`,
      lastSentAt: null,
      createdAt: `2027-03-17T10:00:00.000Z`,
      updatedAt: `2027-03-17T10:00:00.000Z`,
    }])
  })
})

Deno.test("data export: keeps an operator's or CLI action on the person but not its address or browser", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    await sql`
      INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent) VALUES
        (${editor}, 1, 'operator:1', '198.51.100.77', 'OperatorBrowser/1.0'),
        (${editor}, 2, 'cli:user-role', '203.0.113.88', 'CliTool/1.0'),
        (${editor}, 3, ${`own@example.com`}, '192.0.2.10', 'MyBrowser/2.0')
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const text = Object.values(files).join(`\n`)

    for (
      const redacted of [`198.51.100.77`, `OperatorBrowser/1.0`, `203.0.113.88`, `CliTool/1.0`]
    ) {
      expect(text).not.toContain(redacted)
    }
    // The person's own sign-in keeps its address and browser, while operator and CLI rows stay
    // with both fields blanked.
    const activity = JSON.parse(files[`data.json`]).sections.account_activity
    expect(activity).toContainEqual(
      expect.objectContaining({ eventType: 1, ip: null, userAgent: null }),
    )
    expect(activity).toContainEqual(
      expect.objectContaining({ eventType: 2, ip: null, userAgent: null }),
    )
    expect(activity).toContainEqual(
      expect.objectContaining({ eventType: 3, ip: `192.0.2.10`, userAgent: `MyBrowser/2.0` }),
    )
  })
})

Deno.test("data export: one request a day; a second, even at the same moment, gets the first", async () => {
  await withSchema(async (sql) => {
    const { editor, viewer } = await team(sql)

    const [first, second] = await Promise.all([
      requestDataExport(sql, editor),
      requestDataExport(sql, editor),
    ])
    const made = [first, second].filter((result) => result.success)
    const refused = [first, second].filter((result) => !result.success)
    expect(made.length).toBe(1)
    expect(refused[0]).toMatchObject({ error: `TOO_SOON`, output: { id: made[0].output.id } })
    expect(made[0].output.status).toBe(DataExportStatus.Preparing)
    const jobs = await sql`
      SELECT 1 FROM outbox_events
      WHERE event_kind = ${DATA_EXPORT_BUILD_JOB} AND aggregate_id = ${made[0].output.id}
    `
    expect(jobs.length).toBe(1)

    // Another person is not held back by it.
    expect((await requestDataExport(sql, viewer)).success).toBe(true)

    // A day later the person may ask again.
    await sql`UPDATE data_exports SET requested_at = now() - interval '25 hours' WHERE user_id = ${editor}`
    expect((await requestDataExport(sql, editor)).success).toBe(true)
  })
})

Deno.test("data export: the build job stores the file once, tells the person, and queues mail and expiry", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    const { output } = await requestDataExport(sql, editor)
    const { files, stored } = memoryFiles()
    const puts: string[] = []
    const counted: ServerFiles = {
      ...files,
      put: (key, body) => (puts.push(key), files.put(key, body)),
    }
    const job = dataExportBuildJob({ sql, files: counted })
    const event = { aggregateId: output.id } as Parameters<typeof job>[0]

    await job(event)
    await job(event)

    expect(puts).toEqual([dataExportKey(output.id)])
    expect(Object.keys(unzipSync(stored.get(dataExportKey(output.id))!))).toContain(`data.json`)
    const latest = await latestDataExport(sql, editor)
    expect(latest).toMatchObject({ status: DataExportStatus.Ready })
    expect(latest!.sizeBytes).toBe(stored.get(dataExportKey(output.id))!.length)
    expect(await readyDataExportFile(sql, editor)).toEqual({
      key: dataExportKey(output.id),
      filename: expect.stringMatching(/^my-data-\d{4}-\d\d-\d\d\.zip$/),
    })
    const inbox = await sql`SELECT kind, link FROM notifications WHERE user_id = ${editor}`
    expect(inbox).toEqual([{ kind: NotificationKind.DataExportReady, link: `/profile/account` }])
    const queued = await sql<{ eventKind: string }[]>`
      SELECT event_kind FROM outbox_events WHERE aggregate_id = ${output.id} ORDER BY event_kind
    `
    expect(queued.map((row) => row.eventKind)).toEqual([
      DATA_EXPORT_BUILD_JOB,
      DATA_EXPORT_EXPIRE_JOB,
      DATA_EXPORT_MAIL_JOB,
    ])
  })
})

Deno.test("data export: the expiry job deletes the file, and no one downloads it after", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    const { output } = await requestDataExport(sql, editor)
    const { files, stored } = memoryFiles()
    const event = { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0]
    await dataExportBuildJob({ sql, files })(event)

    await dataExportExpireJob({ sql, files })(event)

    expect(stored.has(dataExportKey(output.id))).toBe(false)
    expect((await latestDataExport(sql, editor))!.status).toBe(DataExportStatus.Expired)
    expect(await readyDataExportFile(sql, editor)).toBeNull()
  })
})

Deno.test("data export: a person downloads only their own file", async () => {
  await withSchema(async (sql) => {
    const { editor, viewer } = await team(sql)
    const { output } = await requestDataExport(sql, editor)
    const { files } = memoryFiles()
    await dataExportBuildJob({ sql, files })(
      { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0],
    )

    expect(await readyDataExportFile(sql, viewer)).toBeNull()
    expect(await latestDataExport(sql, viewer)).toBeNull()
    expect((await readyDataExportFile(sql, editor))!.key).toBe(dataExportKey(output.id))
  })
})

/** The worker's build job as the registry wires it, run with the notes switch `notes`. */
async function exportThroughRegistry(sql: postgres.Sql, userId: number, notes: NotesSetup) {
  const { output } = await requestDataExport(sql, userId)
  const { files, stored } = memoryFiles()
  const job = JOBS.find((definition) => definition.kind === DATA_EXPORT_BUILD_JOB)!
  await job.handler({ sql, files, notes } as unknown as JobDeps)(
    { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0],
  )
  return unzip(stored.get(dataExportKey(output.id))!)
}

/** A note, a tag on it and a file attached to it, all the person's own. */
async function notesOf(sql: postgres.Sql, groupId: string, userId: number) {
  const noted = await note(sql, groupId, userId, `My own note`)
  const tag = uuidV7()
  await sql`
    INSERT INTO tags (id, group_id, name, change_sequence, created_by_user_id)
    VALUES (${tag}, ${groupId}, 'My own tag', 1, ${userId})
  `
  await sql`INSERT INTO note_tags (note_id, tag_id) VALUES (${noted}, ${tag})`
  const attachment = uuidV7()
  await sql`
    INSERT INTO note_attachments (
      id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
    ) VALUES (${attachment}, ${noted}, ${`attachments/${attachment}`}, 'my-scan.pdf',
      'application/pdf', 700, ${userId})
  `
}

Deno.test("data export: with the notes off, the build job writes the person's tags and no note or attachment", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await notesOf(sql, groupId, editor)

    const files = await exportThroughRegistry(sql, editor, NOTES_OFF)

    const left = [`notes`, `attachments`]
    const kept = DATA_EXPORT_SECTIONS.filter((section) => !left.includes(section.name))
    expect(Object.keys(files).sort()).toEqual(
      [`README.txt`, `data.json`, ...kept.map((section) => `${section.name}.csv`)].sort(),
    )
    expect(Object.keys(JSON.parse(files[`data.json`]).sections)).toEqual(
      kept.map((section) => section.name),
    )
    expect(files[`tags.csv`]).toContain(`My own tag`)
    expect(files[`README.txt`]).toContain(`Tags are the ones you created`)
    const text = Object.values(files).join(`\n`)
    for (const word of [`My own note`, `my-scan.pdf`, `Notes and tags`]) {
      expect(text, word).not.toContain(word)
    }
  })
})

Deno.test("data export: with the notes on, the build job writes the person's notes, tags and attachments", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await notesOf(sql, groupId, editor)

    const files = await exportThroughRegistry(sql, editor, NOTES_ON)

    const text = Object.values(files).join(`\n`)
    for (const word of [`My own note`, `My own tag`, `my-scan.pdf`, `Notes and tags`]) {
      expect(text, word).toContain(word)
    }
  })
})

Deno.test("data export: a retried build after a re-ask stores only the newer file (#1604)", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    const first = await requestDataExport(sql, editor)
    expect(first.success).toBe(true)
    // Simulate the first build failing for more than 24 hours so the person may ask again.
    await sql`
      UPDATE data_exports SET requested_at = now() - interval '25 hours'
      WHERE id = ${first.output.id}
    `
    const second = await requestDataExport(sql, editor)
    expect(second.success).toBe(true)

    const { files, stored } = memoryFiles()
    const job = dataExportBuildJob({ sql, files })
    // The older job retries before the newer one runs.
    await job({ aggregateId: first.output.id } as Parameters<typeof job>[0])
    await job({ aggregateId: second.output.id } as Parameters<typeof job>[0])
    // And retrying the older one again after the newer one finished still stores nothing.
    await job({ aggregateId: first.output.id } as Parameters<typeof job>[0])

    expect([...stored.keys()]).toEqual([dataExportKey(second.output.id)])
    const [firstRow] = await sql<{ readyAt: Date | null }[]>`
      SELECT ready_at FROM data_exports WHERE id = ${first.output.id}
    `
    expect(firstRow.readyAt).toBeNull()
    const inbox = await sql`SELECT kind FROM notifications WHERE user_id = ${editor}`
    expect(inbox.length).toBe(1)
    const mailJobs = await sql<{ aggregateId: string }[]>`
      SELECT aggregate_id FROM outbox_events WHERE event_kind = ${DATA_EXPORT_MAIL_JOB}
    `
    expect(mailJobs.map((row) => row.aggregateId)).toEqual([second.output.id])
  })
})

Deno.test("data export: a build superseded while uploading drops its file and marks nothing ready (#1604)", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    const first = await requestDataExport(sql, editor)
    await sql`
      UPDATE data_exports SET requested_at = now() - interval '25 hours'
      WHERE id = ${first.output.id}
    `
    const { files, stored } = memoryFiles()
    let secondId = ``
    const racingFiles: ServerFiles = {
      ...files,
      async put(key, body) {
        await files.put(key, body)
        if (!secondId) {
          const second = await requestDataExport(sql, editor)
          expect(second.success).toBe(true)
          secondId = second.output.id
        }
      },
    }
    const job = dataExportBuildJob({ sql, files: racingFiles })
    await job({ aggregateId: first.output.id } as Parameters<typeof job>[0])

    expect([...stored.keys()]).toEqual([])
    const [firstRow] = await sql<{ readyAt: Date | null }[]>`
      SELECT ready_at FROM data_exports WHERE id = ${first.output.id}
    `
    expect(firstRow.readyAt).toBeNull()

    await job({ aggregateId: secondId } as Parameters<typeof job>[0])
    expect([...stored.keys()]).toEqual([dataExportKey(secondId)])
  })
})

Deno.test("data export: deleting an account for good deletes its export ZIP right away (#1604)", async () => {
  await withSchema(async (sql) => {
    const { viewer } = await team(sql)
    const { output } = await requestDataExport(sql, viewer)
    const { files, stored } = memoryFiles()
    await dataExportBuildJob({ sql, files })(
      { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0],
    )
    expect(stored.has(dataExportKey(output.id))).toBe(true)

    const deletion = await sql.begin(async (tx) => {
      await tx`UPDATE users SET deleted_at = now() WHERE id = ${viewer}`
      return await recordAccountDeletion(tx, viewer)
    })
    await sql`
      UPDATE account_deletions SET delete_after = now() - interval '1 second'
      WHERE id = ${deletion.id}
    `
    expect(await hardDeleteAccount(sql, deletion.id)).toBe(HardDeleteOutcome.Deleted)

    const expireJobs = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE event_kind = ${DATA_EXPORT_EXPIRE_JOB} AND aggregate_id = ${output.id}
        AND processed_at IS NULL
    `
    expect(expireJobs.length).toBe(1)

    const processor = createOutboxProcessor(
      sql,
      {
        store: createPostgresAuthStore(sql),
        sender: null,
        brand: { webAppUrl: `https://example.test` },
        log: () => {},
      },
      null,
      null,
      0,
      true,
      null,
      JOBS,
      files,
    )
    while ((await processor.drainOnce()).claimed > 0) continue
    expect(stored.has(dataExportKey(output.id))).toBe(false)
  })
})

Deno.test("data export: deleting a guest account deletes its export ZIP right away (#1604)", async () => {
  await withSchema(async (sql) => {
    const guestId = await sql.begin(async (tx) => {
      const { userId } = await createGuestIdentity(tx)
      await tx`
        INSERT INTO users (id, guest_since) VALUES (${userId}, now())
      `
      return userId
    })
    const { output } = await requestDataExport(sql, guestId)
    const { files, stored } = memoryFiles()
    await dataExportBuildJob({ sql, files })(
      { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0],
    )
    expect(stored.has(dataExportKey(output.id))).toBe(true)

    expect(await sql.begin((tx) => deleteGuest(tx, guestId))).toBe(true)

    const processor = createOutboxProcessor(
      sql,
      {
        store: createPostgresAuthStore(sql),
        sender: null,
        brand: { webAppUrl: `https://example.test` },
        log: () => {},
      },
      null,
      null,
      0,
      true,
      null,
      JOBS,
      files,
    )
    while ((await processor.drainOnce()).claimed > 0) continue
    expect(stored.has(dataExportKey(output.id))).toBe(false)
  })
})

Deno.test("data export: streams ZIP chunks incrementally and uses putStream when the store supports it (#1604)", async () => {
  await withSchema(async (sql) => {
    const { editor } = await team(sql)
    const { output } = await requestDataExport(sql, editor)
    let chunkCount = 0
    const streamedParts: Uint8Array[] = []
    const streamedBytes = await writeDataExport(
      sql,
      editor,
      new Date(`2026-10-23T10:00:00Z`),
      (chunk) => {
        chunkCount++
        streamedParts.push(chunk.slice())
      },
    )
    expect(chunkCount).toBeGreaterThan(1)
    const joined = new Uint8Array(streamedBytes)
    let offset = 0
    for (const part of streamedParts) {
      joined.set(part, offset)
      offset += part.length
    }
    expect(Object.keys(unzip(joined))).toContain(`data.json`)

    let putCalled = false
    let putStreamCalled = false
    const stored = new Map<string, Uint8Array>()
    const streamingFiles: ServerFiles = {
      put: () => {
        putCalled = true
        return Promise.resolve()
      },
      async putStream(key, write) {
        putStreamCalled = true
        const chunks: Uint8Array[] = []
        let total = 0
        await write((chunk) => {
          chunks.push(chunk.slice())
          total += chunk.length
          return Promise.resolve()
        })
        const out = new Uint8Array(total)
        let pos = 0
        for (const chunk of chunks) {
          out.set(chunk, pos)
          pos += chunk.length
        }
        stored.set(key, out)
        return total
      },
      read: (key) => Promise.resolve(stored.get(key) ?? null),
      delete: (key) => (stored.delete(key), Promise.resolve()),
      readRange: () => Promise.resolve(null),
      deleteOlderThan: () => Promise.resolve(0),
    }
    await dataExportBuildJob({ sql, files: streamingFiles })(
      { aggregateId: output.id } as Parameters<ReturnType<typeof dataExportBuildJob>>[0],
    )

    expect(putStreamCalled).toBe(true)
    expect(putCalled).toBe(false)
    const latest = await latestDataExport(sql, editor)
    expect(latest).toMatchObject({ status: DataExportStatus.Ready })
    expect(latest!.sizeBytes).toBe(stored.get(dataExportKey(output.id))!.length)
    expect(Object.keys(unzip(stored.get(dataExportKey(output.id))!))).toContain(`data.json`)
  })
})
