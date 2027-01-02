/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import {
  JobPublisher,
  OutboxProcessor,
  PostgresOutboxRepository,
  scheduleOutboxEvent,
} from "@spy4x/server/outbox"
import {
  enqueueJob,
  JOB_AGGREGATE,
  JOB_AGGREGATE_ID,
  jobTrace,
  LEGACY_JOB_AGGREGATE_ID,
  OUTBOX_CLEANUP_JOB,
  traceJobsFrom,
} from "@server/jobs/jobs.ts"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { createOutboxProcessor, OUTBOX_LANES, startRepeatingJobs } from "@server/jobs/wiring.ts"
import { defineJob, type JobDeps, JOBS, SLOW_JOB_KINDS } from "@server/jobs/registry.ts"
import { NOTES_OFF, NOTES_ON } from "@server/notes/setup.ts"
import {
  BLOG_CROSSPOST_JOB,
  BLOG_INDEXNOW_JOB,
  BLOG_POST_JOBS,
  BLOG_PUBLISH_JOB,
  BLOG_SHARE_READ_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_VIDEO_SEND_JOB,
} from "@domain/blog"
import { CATALOG_INDEXNOW_JOB } from "@domain/catalog"
import { SITE_INDEXNOW_JOB } from "@server/jobs/site-indexnow-job.ts"
import { DATA_EXPORT_BUILD_JOB } from "@server/auth/data-export.ts"
import { IMPORT_COMMIT_JOB, IMPORT_READ_JOB } from "@server/imports/postgres-import-repository.ts"
import { IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB } from "@server/files/images.ts"
import { PUSH_NOTIFICATION_JOB } from "@server/jobs/push-notification.ts"
import { SIGN_IN_CODE_MAIL_JOB } from "@server/jobs/sign-in-code-mail.ts"
import { SUBSCRIBER_SEND_ISSUE_JOB } from "@server/jobs/subscriber-mail.ts"
import { WEEKLY_DIGEST_MAIL_JOB } from "@server/jobs/weekly-digest-mail.ts"
import { JOB_RETRY } from "@server/jobs/job-failures.ts"
import { passwordResetExpiry, passwordResetRequests } from "@server/auth/password-reset.ts"
import {
  enqueuePasswordResetCodeMail,
  enqueuePasswordResetMail,
  PASSWORD_RESET_MAIL_JOB,
  removeStalePasswordResetRequests,
} from "@server/jobs/password-reset-mail.ts"
import { enqueueEmailCodeMail, removeStaleEmailCodeRequests } from "@server/jobs/email-code-mail.ts"
import { emailChanges } from "@server/auth/email-verification.ts"
import { REFERRAL_REWARDS_JOB } from "@server/billing/referral-rewards.ts"
import { SUBSCRIPTION_REFRESH_JOB } from "@server/billing/subscription-refresh.ts"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import { expectVersion7Ids } from "./ids.ts"
import { isMembersOnlyPath, SPA_ROUTE_PATHS } from "../../apps/spa/src/views/spa-paths.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

const JOB = {
  eventKind: OUTBOX_CLEANUP_JOB,
  aggregateType: JOB_AGGREGATE,
  aggregateId: JOB_AGGREGATE_ID,
}

/** Runs `body` on a fresh database built from schema.sql. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const connection = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...connection, max: 1 })
  const schema = `jobs_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...connection,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema, "schema.sql")
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/**
 * Moves every stored time `minutes` into the past. The claim reads the database clock, so this is
 * what the clock reaching those times looks like. A job row's version is its run time in epoch
 * milliseconds, so it moves too: otherwise a cron job's next run, at the same 03:00 the moved row
 * was written for, would collide with it.
 */
async function advanceClock(sql: postgres.Sql, minutes: number): Promise<void> {
  await sql`
    UPDATE outbox_events
    SET available_at = available_at - make_interval(mins => ${minutes}),
        processed_at = processed_at - make_interval(mins => ${minutes}),
        aggregate_version = CASE WHEN aggregate_type = 'job'
          THEN aggregate_version - ${minutes * 60_000} ELSE aggregate_version END
  `
}

/**
 * Makes every waiting row due now and answers how long, in milliseconds, the longest of them still
 * had to wait: the clock jumping to the processor's next retry.
 */
async function skipWait(sql: postgres.Sql): Promise<number> {
  const rows = await sql<{ waitMs: number }[]>`
    WITH waiting AS (
      SELECT id, available_at FROM outbox_events WHERE processed_at IS NULL FOR UPDATE
    )
    UPDATE outbox_events SET available_at = now()
    FROM waiting
    WHERE outbox_events.id = waiting.id
    RETURNING (extract(epoch FROM waiting.available_at - now()) * 1000)::float8 AS "waitMs"
  `
  return Math.max(0, ...rows.map((row) => row.waitMs))
}

/** Move the request clock by the same wait as its queued mail. */
async function ageResetRequests(sql: postgres.Sql, ms: number): Promise<void> {
  await sql`
    UPDATE password_reset_requests
    SET created_at = created_at - ${ms} * interval '1 millisecond',
        expires_at = expires_at - ${ms} * interval '1 millisecond'
  `
}

const BRAND = { webAppUrl: "http://app.localhost" }
/** What the worker logs for a reset request that expired before its mail went out. */
const RESET_EXPIRED = {
  level: "warn",
  msg: "a password reset mail was not sent: its request expired first",
}

/**
 * A worker start two days ago: the nightly cleanup's first run, at the 03:00 UTC after it, is due
 * at once, and the run it writes next (the 03:00 after now) is a different time.
 */
const twoDaysAgo = () => new Date(Date.now() - 2 * 86_400_000)
/** The nightly cleanup alone, for steps that count its runs: other repeating jobs add their own. */
const CLEANUP_ONLY = JOBS.filter((job) => job.kind === OUTBOX_CLEANUP_JOB)

/** The reset mail settings of a worker whose mail is off. */
function mailOff(sql: postgres.Sql) {
  return { store: createPostgresAuthStore(sql), sender: null, brand: BRAND, log: () => {} }
}

/** The failed-attempt lines among `lines`, apart from what the jobs themselves logged. */
const failureLines = (lines: Record<string, unknown>[]) =>
  lines.filter((line) => String(line.msg).startsWith(`outbox row `))

/** Waits until `ready()` holds: the processor never awaits its failed-attempt callback. */
async function until(ready: () => boolean): Promise<void> {
  const deadline = Date.now() + 3_000
  while (!ready() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
  expect(ready()).toBe(true)
}

/** A sender that keeps what it is given, and fails while `failing` is set. */
function recordingSender(): EmailSender & { sent: EmailMessage[]; failing: boolean } {
  const sender = {
    sent: [] as EmailMessage[],
    failing: false,
    send(message: EmailMessage) {
      if (sender.failing) return Promise.resolve({ ok: false as const, error: "refused" })
      sender.sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sender.sent.length) })
    },
  }
  return sender as unknown as EmailSender & { sent: EmailMessage[]; failing: boolean }
}

Deno.test("password reset mails go through the worker's queue", async (t) => {
  await withSchema(async (sql) => {
    const store = createPostgresAuthStore(sql)
    await store.createUserWithKey({
      method: PASSWORD_METHOD,
      subject: "ann@example.com",
      email: "ann@example.com",
      secret: "hash",
      provenAt: null,
    })
    const count = async (table: string) =>
      (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0].count

    /** Writes a reset request a browser waits on, and queues its mail. */
    const askForCode = async (email: string) => {
      const id = uuidV7()
      await passwordResetRequests(sql).create({
        id,
        email,
        expiresAt: passwordResetExpiry(new Date()),
        byOperator: false,
      })
      await enqueuePasswordResetCodeMail(sql, id)
    }

    await t.step(
      "a code is made for every address, mailed only to an account's, and never stored",
      async () => {
        const sender = recordingSender()
        const processor = createOutboxProcessor({
          sql,
          mail: { store, sender, brand: BRAND, log: () => {} },
        })
        await askForCode("ann@example.com")
        await askForCode("nobody@example.com")
        expectVersion7Ids(await sql<{ id: string }[]>`SELECT id FROM password_reset_requests`)

        const result = await processor.drainOnce()

        expect({ published: result.published, failed: result.failed }).toEqual({
          published: 2,
          failed: 0,
        })
        expect(sender.sent.map((mail) => mail.to)).toEqual(["ann@example.com"])
        const code = sender.sent[0].text!.match(/^([A-Za-z0-9_-]{8})$/m)![1]
        expect(sender.sent[0].subject).not.toContain(code)
        expect(sender.sent[0].text).not.toMatch(/https?:\/\//)
        // A wrong guess at a stranger's address counts as one at an account's: both have a code.
        expect(await count("auth_challenges")).toBe(2)
        const dump = JSON.stringify(
          await sql`
          SELECT (SELECT json_agg(c) FROM auth_challenges c) AS challenges,
            (SELECT json_agg(o) FROM outbox_events o) AS outbox
        `,
        )
        expect(dump).not.toContain(code)
        // The requests wait for their codes.
        expect(await count("password_reset_requests")).toBe(2)
        await sql`DELETE FROM password_reset_requests`
        await sql`DELETE FROM auth_challenges`
      },
    )

    await t.step(
      "an operator's reset mails a way to the reset page, with no code, to an account only",
      async () => {
        const sender = recordingSender()
        const processor = createOutboxProcessor({
          sql,
          mail: { store, sender, brand: BRAND, log: () => {} },
        })
        await enqueuePasswordResetMail(sql, "ann@example.com")
        await enqueuePasswordResetMail(sql, "nobody@example.com")

        expect((await processor.drainOnce()).published).toBe(2)

        expect(sender.sent.map((mail) => mail.to)).toEqual(["ann@example.com"])
        // The link opens the SPA's own page for asking a reset code, open to a signed-out person.
        const link = (sender.sent[0]?.text ?? "").match(/http:\/\/app\.localhost\/\S*/)?.[0] ?? ""
        const path = new URL(link).pathname
        expect(SPA_ROUTE_PATHS).toContain(path)
        expect(isMembersOnlyPath(path)).toBe(false)
        expect(await count("auth_challenges")).toBe(0)
        expect(await count("password_reset_requests")).toBe(0)
      },
    )

    await t.step("a code mail says the minutes its request has left", async () => {
      const sender = recordingSender()
      const { lines, log } = capturingLogger()
      const processor = loggingProcessor(sql, { store, sender, brand: BRAND, log: () => {} }, log)
      await askForCode("ann@example.com")
      await processor.drainOnce()
      await sql`DELETE FROM password_reset_requests`
      await askForCode("ann@example.com")
      await ageResetRequests(sql, 8 * 60_000)
      await processor.drainOnce()
      await sql`DELETE FROM password_reset_requests`
      await sql`DELETE FROM auth_challenges`

      expect(sender.sent.map((mail) => mail.text!.match(/for \d+ minutes?\./)?.[0]))
        .toEqual(["for 10 minutes.", "for 2 minutes."])
      expect(lines).toEqual([])
    })

    await t.step("a browser request ten minutes old issues and mails no code", async () => {
      const sender = recordingSender()
      const { lines, log } = capturingLogger()
      const processor = loggingProcessor(sql, { store, sender, brand: BRAND, log: () => {} }, log)
      await askForCode("ann@example.com")
      await ageResetRequests(sql, 10 * 60_000)

      expect((await processor.drainOnce()).published).toBe(1)
      expect(sender.sent).toHaveLength(0)
      expect(await count("auth_challenges")).toBe(0)
      expect(lines.map(({ level, msg }) => ({ level, msg }))).toEqual([RESET_EXPIRED])
      expect(JSON.stringify(lines)).not.toContain("ann@example.com")
      await sql`DELETE FROM password_reset_requests`
    })

    await t.step(
      "an expired or missing operator request sends nothing, and only the expired one warns",
      async () => {
        const sender = recordingSender()
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(sql, { store, sender, brand: BRAND, log: () => {} }, log)
        await enqueuePasswordResetMail(sql, "ann@example.com")
        await sql`DELETE FROM password_reset_requests`
        await enqueuePasswordResetMail(sql, "ann@example.com")
        await ageResetRequests(sql, 24 * 60 * 60_000)

        expect((await processor.drainOnce()).published).toBe(2)
        expect(sender.sent).toHaveLength(0)
        expect(await count("auth_challenges")).toBe(0)
        expect(lines.map(({ level, msg }) => ({ level, msg }))).toEqual([RESET_EXPIRED])
        await sql`DELETE FROM password_reset_requests`
      },
    )

    await t.step("with mail off an expired request logs nothing", async () => {
      const { lines, log } = capturingLogger()
      await askForCode("ann@example.com")
      await ageResetRequests(sql, 10 * 60_000)

      expect((await loggingProcessor(sql, mailOff(sql), log).drainOnce()).published).toBe(1)
      expect(lines).toEqual([])
      await sql`DELETE FROM password_reset_requests`
    })

    await t.step("a failed send keeps the request and is retried", async () => {
      const sender = recordingSender()
      sender.failing = true
      const logged: string[] = []
      const processor = createOutboxProcessor({
        sql,
        mail: {
          store,
          sender,
          brand: BRAND,
          log: (line) => logged.push(line),
        },
      })
      await enqueuePasswordResetMail(sql, "ann@example.com")

      expect((await processor.drainOnce()).failed).toBe(1)
      expect(await count("password_reset_requests")).toBe(1)
      expect(logged.join("\n")).not.toContain("ann@example.com")

      sender.failing = false
      await advanceClock(sql, 60)
      expect((await processor.drainOnce()).published).toBe(1)
      expect(sender.sent.length).toBe(1)
      expect(await count("password_reset_requests")).toBe(0)
    })

    await t.step(
      "with mail off an operator's request is dropped and nothing is issued",
      async () => {
        await sql`DELETE FROM auth_challenges`
        await enqueuePasswordResetMail(sql, "ann@example.com")

        expect((await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()).published)
          .toBe(1)

        expect(await count("auth_challenges")).toBe(0)
        expect(await count("password_reset_requests")).toBe(0)
      },
    )

    await t.step("a request older than a day is removed by the cleanup", async () => {
      await sql`
        INSERT INTO password_reset_requests (id, email, created_at, expires_at) VALUES
          (${uuidV7()}, 'old@example.com', now() - interval '25 hours', now()),
          (${uuidV7()}, 'new@example.com', now() - interval '23 hours', now())
      `

      expect(await removeStalePasswordResetRequests(sql)).toBe(1)
      const left = await sql<{ email: string }[]>`SELECT email FROM password_reset_requests`
      expect(left.map((row) => row.email)).toEqual(["new@example.com"])
    })
  })
})

Deno.test("e-mail code mails go through the worker's queue", async (t) => {
  await withSchema(async (sql) => {
    const store = createPostgresAuthStore(sql)
    const { user } = await store.createUserWithKey({
      method: PASSWORD_METHOD,
      subject: "ann@example.com",
      email: "ann@example.com",
      secret: "hash",
      provenAt: null,
    })
    const count = async (table: string) =>
      (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0].count

    await t.step("the address to prove gets a code, and only its hash is stored", async () => {
      const sender = recordingSender()
      const processor = createOutboxProcessor({
        sql,
        mail: { store, sender, brand: BRAND, log: () => {} },
      })
      await enqueueEmailCodeMail(sql, user.id, "ann@example.com")
      expectVersion7Ids(await sql<{ id: string }[]>`SELECT id FROM email_code_requests`)

      expect((await processor.drainOnce()).published).toBe(1)

      expect(sender.sent.map((mail) => mail.to)).toEqual(["ann@example.com"])
      const code = sender.sent[0].text!.split("\n\n")[1]
      expect(code).toMatch(/^[A-Za-z0-9_-]{8}$/)
      const dump = JSON.stringify(
        await sql`
          SELECT (SELECT json_agg(c) FROM auth_challenges c) AS challenges,
            (SELECT json_agg(o) FROM outbox_events o) AS outbox
        `,
      )
      expect(dump).not.toContain(code)
      expect(await count("email_code_requests")).toBe(0)
    })

    await t.step("a request for an address that no longer needs a code sends nothing", async () => {
      const sender = recordingSender()
      const processor = createOutboxProcessor({
        sql,
        mail: { store, sender, brand: BRAND, log: () => {} },
      })
      // The person asked to move to a new address since: the old one is no longer the one to prove.
      await emailChanges(sql).save(user.id, "new@example.com")
      await enqueueEmailCodeMail(sql, user.id, "ann@example.com")
      await enqueueEmailCodeMail(sql, user.id, "new@example.com")

      expect((await processor.drainOnce()).published).toBe(2)

      expect(sender.sent.map((mail) => mail.to)).toEqual(["new@example.com"])
      expect(await count("email_code_requests")).toBe(0)
      await emailChanges(sql).remove(user.id)
    })

    await t.step("a failed send keeps the request, is retried, and logs no address", async () => {
      const sender = recordingSender()
      sender.failing = true
      const logged: string[] = []
      const processor = createOutboxProcessor({
        sql,
        mail: {
          store,
          sender,
          brand: BRAND,
          log: (line) => logged.push(line),
        },
      })
      await enqueueEmailCodeMail(sql, user.id, "ann@example.com")

      expect((await processor.drainOnce()).failed).toBe(1)
      expect(await count("email_code_requests")).toBe(1)
      expect(logged.join("\n")).not.toContain("ann@example.com")

      sender.failing = false
      await advanceClock(sql, 60)
      expect((await processor.drainOnce()).published).toBe(1)
      expect(sender.sent.length).toBe(1)
      expect(await count("email_code_requests")).toBe(0)
    })

    await t.step(
      "the mail carries the trace of the request that queued it, on a retry too",
      async () => {
        const sender = recordingSender()
        sender.failing = true
        const processor = createOutboxProcessor({
          sql,
          mail: { store, sender, brand: BRAND, log: () => {} },
        })
        const trace = { requestId: uuidV7(), ip: "192.0.2.44" }
        await enqueueEmailCodeMail(sql, user.id, "ann@example.com", trace)

        expect((await processor.drainOnce()).failed).toBe(1)
        sender.failing = false
        await advanceClock(sql, 60)
        expect((await processor.drainOnce()).published).toBe(1)
        await enqueueEmailCodeMail(sql, user.id, "ann@example.com")
        expect((await processor.drainOnce()).published).toBe(1)

        expect(sender.sent.map((mail) => mail.trace)).toEqual([trace, undefined])
      },
    )

    await t.step("with mail off the request is dropped", async () => {
      await sql`DELETE FROM auth_challenges`
      await enqueueEmailCodeMail(sql, user.id, "ann@example.com")

      expect((await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()).published).toBe(
        1,
      )

      expect(await count("auth_challenges")).toBe(0)
      expect(await count("email_code_requests")).toBe(0)
    })

    await t.step("a request older than a day is removed by the cleanup", async () => {
      await sql`
        INSERT INTO email_code_requests (id, user_id, email, created_at) VALUES
          (${uuidV7()}, ${user.id}, 'old@example.com', now() - interval '25 hours'),
          (${uuidV7()}, ${user.id}, 'new@example.com', now() - interval '23 hours')
      `

      expect(await removeStaleEmailCodeRequests(sql)).toBe(1)
      const left = await sql<{ email: string }[]>`SELECT email FROM email_code_requests`
      expect(left.map((row) => row.email)).toEqual(["new@example.com"])
    })
  })
})

Deno.test("delayed and repeating jobs in Postgres", async (t) => {
  await withSchema(async (sql) => {
    await t.step("a job scheduled for later runs at its time and not before", async () => {
      const ran: string[] = []
      const processor = new OutboxProcessor(
        new PostgresOutboxRepository(sql),
        new JobPublisher({
          aggregateType: JOB_AGGREGATE,
          handlers: { [OUTBOX_CLEANUP_JOB]: () => Promise.resolve(void ran.push("ran")) },
          fallback: { publish: () => Promise.resolve() },
        }),
      )
      await scheduleOutboxEvent(sql, JOB, { inMs: 60 * 60_000 })

      expect((await processor.drainOnce()).claimed).toBe(0)
      await advanceClock(sql, 30)
      expect((await processor.drainOnce()).claimed).toBe(0)
      expect(ran).toEqual([])

      await advanceClock(sql, 31)
      expect((await processor.drainOnce()).published).toBe(1)
      expect(ran).toEqual(["ran"])
    })

    await sql`DELETE FROM outbox_events`

    await t.step("a failing job backs off, then stops with its error stored", async () => {
      const processor = new OutboxProcessor(
        new PostgresOutboxRepository(sql),
        new JobPublisher({
          aggregateType: JOB_AGGREGATE,
          handlers: { [OUTBOX_CLEANUP_JOB]: () => Promise.reject(new TypeError("down")) },
          fallback: { publish: () => Promise.resolve() },
        }),
        { maxAttempts: 3, baseRetryDelayMs: 60_000 },
      )
      await scheduleOutboxEvent(sql, JOB, { inMs: 0 })

      const waits: number[] = []
      for (let attempt = 1; attempt <= 3; attempt++) {
        expect((await processor.drainOnce()).failed).toBe(1)
        const [row] = await sql<{ minutes: number }[]>`
          SELECT round(extract(epoch FROM available_at - now()) / 60)::int AS minutes
          FROM outbox_events
        `
        waits.push(row.minutes)
        await advanceClock(sql, row.minutes + 1)
      }
      expect(waits).toEqual([1, 2, 4])

      expect((await processor.drainOnce()).claimed).toBe(0)
      const [row] = await sql<{ lastErrorCode: string; processedAt: Date | null }[]>`
        SELECT last_error_code, processed_at FROM outbox_events
      `
      expect(row).toEqual({ lastErrorCode: "TypeError", processedAt: null })
    })

    await sql`DELETE FROM outbox_events`

    await t.step(
      "the nightly cleanup repeats itself and removes only old processed rows",
      async () => {
        const group = await sql<{ id: string; userId: number }[]>`
        WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id),
        u AS (INSERT INTO users (id) SELECT id FROM auth_user RETURNING id)
        SELECT u.id AS user_id, ${uuidV7()}::uuid AS id FROM u
      `
        const { id: groupId, userId } = group[0]
        await sql`
        INSERT INTO groups (id, name, owner_user_id, created_by_user_id)
        VALUES (${groupId}, 'jobs fixture', ${userId}, ${userId})
      `
        const insertChange = (version: number, processed: string | null) =>
          sql`
          INSERT INTO outbox_events (
            id, event_kind, aggregate_type, aggregate_id, aggregate_version, group_id,
            actor_user_id, processed_at
          ) VALUES (
            ${uuidV7()}, 'group.created', 'group', ${groupId}, ${version}, ${groupId},
            ${userId}, ${processed === null ? null : sql`now() - ${processed}::interval`}
          )
        `
        await insertChange(1, "8 days") // old and processed: removed
        await insertChange(2, "1 day") // recent and processed: kept
        await insertChange(3, null) // not processed: kept

        // The worker's own start-up and processor, so what the worker wires is what is tested. The
        // cleanup alone: a product's repeating job may need a network these steps do not have.
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        const [{ count: queued }] = await sql<{ count: number }[]>`
          SELECT count(*)::int AS count FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB}
        `
        expect(queued).toBe(1)

        await advanceClock(sql, 25 * 60)
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)

        const versions = await sql<{ version: string }[]>`
        SELECT aggregate_version::text AS version FROM outbox_events
        WHERE aggregate_type = 'group' ORDER BY aggregate_version
      `
        expect(versions.map((row) => row.version)).toEqual(["2", "3"])

        const [next] = await sql<{ at3: boolean; ahead: boolean; count: number }[]>`
        SELECT to_char(available_at AT TIME ZONE 'UTC', 'HH24:MI') = '03:00' AS at3,
          available_at > now() AS ahead,
          (SELECT count(*)::int FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB}) AS count
        FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB} AND processed_at IS NULL
      `
        expect(next).toEqual({ at3: true, ahead: true, count: 2 })
      },
    )

    await t.step(
      "the nightly cleanup clears the client address of rows it keeps past the retention",
      async () => {
        const insertFailed = (id: string, age: string) =>
          sql`
            INSERT INTO outbox_events (
              id, event_kind, aggregate_type, aggregate_id, aggregate_version, attempt_count,
              last_error_code, request_id, client_ip, created_at, available_at
            ) VALUES (
              ${id}, 'trace.test', ${JOB_AGGREGATE}, ${uuidV7()}, 9999999999999, ${JOB_RETRY.maxAttempts},
              'Error', ${`req-${id}`}, '192.0.2.7', now() - ${age}::interval,
              now() + interval '30 days'
            )
          `
        const oldId = uuidV7()
        const recentId = uuidV7()
        await insertFailed(oldId, "8 days")
        await insertFailed(recentId, "1 day")

        // The steps alone, with no clock shift: a drain here would leave a run row that collides in
        // version with the next one when a later step moves the clock.
        for (const [, run] of cleanupSteps(sql, null, () => {})) await run()

        const rows = await sql<{ id: string; requestId: string | null; clientIp: string | null }[]>`
          SELECT id, request_id, client_ip FROM outbox_events
          WHERE id IN (${oldId}, ${recentId}) ORDER BY created_at
        `
        expect(rows).toEqual([
          { id: oldId, requestId: `req-${oldId}`, clientIp: null },
          { id: recentId, requestId: `req-${recentId}`, clientIp: "192.0.2.7" },
        ])
        await sql`DELETE FROM outbox_events WHERE event_kind = 'trace.test'`
      },
    )

    await t.step("a job and its trace are written together or not at all", async () => {
      const trace = { requestId: uuidV7(), ip: "192.0.2.9" }
      await sql`
        CREATE FUNCTION refuse_trace() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.request_id IS NOT NULL THEN RAISE EXCEPTION 'trace refused'; END IF;
          RETURN NEW;
        END $$
      `
      await sql`
        CREATE TRIGGER refuse_trace BEFORE UPDATE ON outbox_events
        FOR EACH ROW EXECUTE FUNCTION refuse_trace()
      `
      const aboutId = uuidV7()
      try {
        await expect(enqueueJob(sql, `atomic.test`, aboutId, { inMs: 0 }, trace)).rejects.toThrow()
      } finally {
        await sql`DROP TRIGGER refuse_trace ON outbox_events`
        await sql`DROP FUNCTION refuse_trace()`
      }
      const [{ count }] = await sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM outbox_events WHERE aggregate_id = ${aboutId}
      `
      expect(count).toBe(0)
    })

    await t.step("a job queued inside a transaction keeps its trace", async () => {
      const trace = { requestId: uuidV7(), ip: "192.0.2.9" }
      const id = await sql.begin((tx) =>
        enqueueJob(tx, `atomic.test`, uuidV7(), { inMs: 60 * 60_000 }, trace)
      )
      expect(await jobTrace(sql, id)).toEqual(trace)
      await sql`DELETE FROM outbox_events WHERE id = ${id}`
    })

    await t.step(
      "the nightly cleanup removes a group deleted over 30 days ago and keeps a recent one",
      async () => {
        const [{ userId }] = await sql<{ userId: number }[]>`
          WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
          INSERT INTO users (id) SELECT id FROM auth_user RETURNING id AS user_id
        `
        const insertDeleted = async (name: string, days: number) => {
          const id = uuidV7()
          await sql`
            INSERT INTO groups (id, name, owner_user_id, created_by_user_id, deleted_at)
            VALUES (${id}, ${name}, ${userId}, ${userId}, now() - make_interval(days => ${days}))
          `
          return id
        }
        await insertDeleted("expired", 31)
        const recent = await insertDeleted("recent", 29)

        await advanceClock(sql, 25 * 60)
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)

        const names = await sql<{ name: string; id: string }[]>`
          SELECT name, id FROM groups WHERE deleted_at IS NOT NULL
        `
        expect(names).toEqual([{ name: "recent", id: recent }])
      },
    )

    await t.step(
      "the nightly cleanup removes an invitation dead over 30 days and keeps a recent one",
      async () => {
        const [{ userId }] = await sql<{ userId: number }[]>`
          WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
          INSERT INTO users (id) SELECT id FROM auth_user RETURNING id AS user_id
        `
        const groupId = uuidV7()
        await sql`
          INSERT INTO groups (id, name, owner_user_id, created_by_user_id)
          VALUES (${groupId}, 'invitation fixture', ${userId}, ${userId})
        `
        const insertExpired = async (days: number) => {
          const id = uuidV7()
          await sql`
            INSERT INTO group_invitations (id, group_id, token_hash, role, created_by_user_id, expires_at)
            VALUES (${id}, ${groupId}, ${id.replaceAll("-", "").repeat(2)}, 1, ${userId},
              now() - make_interval(days => ${days}))
          `
          return id
        }
        await insertExpired(31)
        const recent = await insertExpired(29)

        await advanceClock(sql, 25 * 60)
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)

        const left = await sql<{ id: string }[]>`SELECT id FROM group_invitations`
        expect(left).toEqual([{ id: recent }])
      },
    )

    await t.step(
      "the nightly cleanup removes expired codes and keeps one still running",
      async () => {
        const insertCode = (subject: string, minutes: number) =>
          sql`
            INSERT INTO auth_challenges (purpose, subject, secret_hash, expires_at)
            VALUES ('app.sign-up', ${subject}, 'hash', now() + make_interval(mins => ${minutes}))
          `
        await insertCode("abandoned", -1)
        await insertCode("waiting", 10)

        await advanceClock(sql, 25 * 60)
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)

        const left = await sql<{ subject: string }[]>`SELECT subject FROM auth_challenges`
        expect(left).toEqual([{ subject: "waiting" }])
      },
    )

    await t.step("a row names both its group and its actor, or neither", async () => {
      const [{ groupId, userId }] = await sql<{ groupId: string; userId: number }[]>`
        WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id),
        u AS (INSERT INTO users (id) SELECT id FROM auth_user RETURNING id)
        SELECT u.id AS user_id, ${uuidV7()}::uuid AS group_id FROM u
      `
      await sql`
        INSERT INTO groups (id, name, owner_user_id, created_by_user_id)
        VALUES (${groupId}, 'check fixture', ${userId}, ${userId})
      `
      const insert = (group: string | null, actor: number | null, version: number) =>
        sql`
          INSERT INTO outbox_events (
            id, event_kind, aggregate_type, aggregate_id, aggregate_version, group_id,
            actor_user_id
          ) VALUES (
            ${uuidV7()}, 'group.created', 'group', ${groupId}, ${version}, ${group},
            ${actor}
          )
        `
      await expect(insert(groupId, null, 1)).rejects.toThrow("outbox_events_group_actor_check")
      await expect(insert(null, userId, 2)).rejects.toThrow("outbox_events_group_actor_check")
      await insert(groupId, userId, 3)
      await insert(null, null, 4)
    })
  })
})

Deno.test("the nightly cleanup and its fixed job id", async (t) => {
  await withSchema(async (sql) => {
    /** The cleanup rows still waiting to run, with the id each one carries. */
    const waitingCleanups = () =>
      sql<{ aggregateId: string }[]>`
        SELECT aggregate_id::text AS aggregate_id FROM outbox_events
        WHERE event_kind = ${OUTBOX_CLEANUP_JOB} AND processed_at IS NULL
      `

    await t.step("a database with no chain starts one under the version 7 id", async () => {
      await startRepeatingJobs(sql, twoDaysAgo())
      const waiting = await waitingCleanups()
      expect(waiting).toEqual([{ aggregateId: JOB_AGGREGATE_ID }])
      expect(isUuid(waiting[0].aggregateId, 7)).toBe(true)
      await sql`DELETE FROM outbox_events`
    })

    await t.step(
      "a cleanup's lines are JSON lines with the cleanup row's id and kind",
      async () => {
        await sql`
        INSERT INTO password_reset_requests (id, email, created_at, expires_at)
        VALUES (${uuidV7()}, 'old@example.com', now() - interval '25 hours', now())
      `
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        await skipWait(sql)
        const [{ id }] = await sql<{ id: string }[]>`
        SELECT id FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB} AND processed_at IS NULL
      `
        const { lines, log } = capturingLogger()

        await loggingProcessor(sql, mailOff(sql), log, CLEANUP_ONLY).drainOnce()

        expect(lines).toContainEqual(
          expect.objectContaining({
            level: `info`,
            msg: `Removed 1 old password reset request(s)`,
            jobId: id,
            kind: OUTBOX_CLEANUP_JOB,
          }),
        )
        await sql`DELETE FROM outbox_events`
      },
    )

    await t.step(
      "a chain stored under the old id is found, runs, and no second chain starts beside it",
      async () => {
        await sql`
          INSERT INTO outbox_events (
            id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at
          ) VALUES (
            ${uuidV7()}, ${OUTBOX_CLEANUP_JOB}, ${JOB_AGGREGATE}, ${LEGACY_JOB_AGGREGATE_ID}, 1,
            now() - interval '1 minute'
          )
        `
        // The worker starts: twice, as a restart would.
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        expect(await waitingCleanups()).toEqual([{ aggregateId: LEGACY_JOB_AGGREGATE_ID }])

        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result).toEqual({ claimed: 1, published: 1, failed: 0 })

        // The next night's run keeps the stored id, and a later start still adds nothing.
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        expect(await waitingCleanups()).toEqual([{ aggregateId: LEGACY_JOB_AGGREGATE_ID }])
      },
    )

    await t.step(
      "a processed row under the old id does not stop a chain starting under the new id",
      async () => {
        await sql`DELETE FROM outbox_events`
        await sql`
          INSERT INTO outbox_events (
            id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at,
            processed_at
          ) VALUES (
            ${uuidV7()}, ${OUTBOX_CLEANUP_JOB}, ${JOB_AGGREGATE}, ${LEGACY_JOB_AGGREGATE_ID}, 1,
            now() - interval '1 day', now() - interval '1 day'
          )
        `
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        expect(await waitingCleanups()).toEqual([{ aggregateId: JOB_AGGREGATE_ID }])
      },
    )
  })
})

Deno.test("the worker's processor when a job keeps failing", async (t) => {
  await withSchema(async (sql) => {
    const store = createPostgresAuthStore(sql)
    await store.createUserWithKey({
      method: PASSWORD_METHOD,
      subject: "ann@example.com",
      email: "ann@example.com",
      secret: "hash",
      provenAt: null,
    })
    const HOUR_MS = 60 * 60_000
    const cleanupRows = () =>
      sql<{ attemptCount: number; processed: boolean; at3: boolean; ahead: boolean }[]>`
        SELECT attempt_count, processed_at IS NOT NULL AS processed,
          to_char(available_at AT TIME ZONE 'UTC', 'HH24:MI') = '03:00' AS at3,
          available_at > now() AS ahead
        FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB} ORDER BY created_at, id
      `

    await t.step("an operator reset notice survives a mail server down for an hour", async () => {
      const sender = recordingSender()
      sender.failing = true
      const processor = createOutboxProcessor({
        sql,
        mail: { store, sender, brand: BRAND, log: () => {} },
      })
      await enqueuePasswordResetMail(sql, "ann@example.com")

      // Every retry while the server is down fails; the clock jumps to each next one.
      let downMs = 0
      while (downMs < HOUR_MS) {
        expect((await processor.drainOnce()).failed).toBe(1)
        const waitMs = await skipWait(sql)
        await ageResetRequests(sql, waitMs)
        downMs += waitMs
      }
      sender.failing = false

      expect((await processor.drainOnce()).published).toBe(1)
      expect(sender.sent.map((mail) => mail.to)).toEqual(["ann@example.com"])
      expect(sender.sent[0].text).toContain("http://app.localhost/")
      expect(await sql`SELECT purpose FROM auth_challenges`).toHaveLength(0)
      expect(await sql`SELECT id FROM password_reset_requests`).toHaveLength(0)
    })

    await sql`DELETE FROM outbox_events`
    await sql`DELETE FROM password_reset_requests`

    await t.step("a job that is given up writes a log line that names its kind", async () => {
      const sender = recordingSender()
      sender.failing = true
      const { lines, log } = capturingLogger()
      const processor = loggingProcessor(sql, { store, sender, brand: BRAND, log: () => {} }, log)
      await enqueuePasswordResetMail(sql, "ann@example.com")
      const [{ id }] = await sql<{ id: string }[]>`SELECT id FROM password_reset_requests`

      let attempts = 0
      while ((await processor.drainOnce()).failed === 1) {
        attempts++
        await skipWait(sql)
      }

      expect(attempts).toBe(JOB_RETRY.maxAttempts)
      await until(() => failureLines(lines).length === JOB_RETRY.maxAttempts)
      const about = `outbox row ${PASSWORD_RESET_MAIL_JOB} (${JOB_AGGREGATE} ${id})`
      expect(failureLines(lines)[0]).toMatchObject({
        level: "warn",
        msg: `${about} failed at publish, attempt 1 of ${JOB_RETRY.maxAttempts}: Error`,
        kind: PASSWORD_RESET_MAIL_JOB,
      })
      expect(failureLines(lines).at(-1)).toMatchObject({
        level: "error",
        msg: `${about} abandoned at publish after ${JOB_RETRY.maxAttempts} attempts: Error`,
      })
      expect(JSON.stringify(lines)).not.toContain("ann@example.com")
      // The row is closed with its error's name, so no worker claims it again.
      expect(
        await sql`SELECT last_error_code, processed_at IS NOT NULL AS closed FROM outbox_events`,
      ).toEqual([{ lastErrorCode: "Error", closed: true }])
    })

    await sql`DELETE FROM outbox_events`

    await t.step(
      "with one cleanup step throwing, the other steps still run that night and the failure is logged with its message",
      async () => {
        const [{ userId }] = await sql<{ userId: number }[]>`
          WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
          INSERT INTO users (id) SELECT id FROM auth_user RETURNING id AS user_id
        `
        await sql`
          INSERT INTO groups (id, name, owner_user_id, created_by_user_id, deleted_at)
          VALUES (${uuidV7()}, 'expired', ${userId}, ${userId}, now() - interval '31 days')
        `
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(sql, mailOff(sql), log)
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        await skipWait(sql)
        // The second step of the cleanup reads this table; the group purge runs five steps later.
        await sql`ALTER TABLE password_reset_requests RENAME TO password_reset_requests_gone`

        const result = await processor.drainOnce()

        expect(result).toEqual({ claimed: 1, published: 0, failed: 1 })
        expect(await sql`SELECT 1 FROM groups WHERE name = 'expired'`).toEqual([])
        expect(lines[0]).toMatchObject({
          level: `error`,
          msg: `nightly cleanup step "remove old password reset requests" failed: ` +
            `relation "password_reset_requests" does not exist`,
          kind: OUTBOX_CLEANUP_JOB,
        })
        await until(() => lines.some((line) => line.level === `warn`))
        expect(lines.find((line) => line.level === `warn`)).toMatchObject({
          level: `warn`,
          msg: `outbox row ${OUTBOX_CLEANUP_JOB} (${JOB_AGGREGATE} ${JOB_AGGREGATE_ID}) ` +
            `failed at publish, attempt 1 of ${JOB_RETRY.maxAttempts}: Error`,
          kind: OUTBOX_CLEANUP_JOB,
        })
        expect(await cleanupRows()).toHaveLength(1)
      },
    )

    await t.step(
      "a cleanup that is given up is logged as abandoned, and the next night's run is still written",
      async () => {
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(sql, mailOff(sql), log)
        await sql`
          UPDATE outbox_events SET attempt_count = ${JOB_RETRY.maxAttempts - 1}
          WHERE event_kind = ${OUTBOX_CLEANUP_JOB}
        `
        await skipWait(sql)

        const result = await processor.drainOnce()

        expect(result).toEqual({ claimed: 1, published: 0, failed: 1 })
        await until(() => failureLines(lines).length === 1)
        expect(failureLines(lines)[0]).toMatchObject({
          level: `error`,
          msg: `outbox row ${OUTBOX_CLEANUP_JOB} (${JOB_AGGREGATE} ${JOB_AGGREGATE_ID}) ` +
            `abandoned at publish after ${JOB_RETRY.maxAttempts} attempts: Error`,
        })
        expect(await cleanupRows()).toEqual([
          {
            attemptCount: JOB_RETRY.maxAttempts,
            processed: true,
            at3: expect.any(Boolean),
            ahead: expect.any(Boolean),
          },
          { attemptCount: 0, processed: false, at3: true, ahead: true },
        ])
        await sql`ALTER TABLE password_reset_requests_gone RENAME TO password_reset_requests`
      },
    )

    await sql`DELETE FROM outbox_events`

    await t.step(
      "after the migration, a mail an older worker gave up is never sent, one still being retried is, and the cleanup starts again",
      async () => {
        await store.createUserWithKey({
          method: PASSWORD_METHOD,
          subject: "bob@example.com",
          email: "bob@example.com",
          secret: "hash",
          provenAt: null,
        })
        await sql`DELETE FROM password_reset_requests`
        // What a worker with 10 attempts leaves: Ann's mail and the cleanup were given up and stay
        // unprocessed; Bob's mail has one attempt left.
        await enqueuePasswordResetMail(sql, "ann@example.com")
        await sql`UPDATE outbox_events SET attempt_count = 10, last_error_code = 'Error'`
        await enqueuePasswordResetMail(sql, "bob@example.com")
        await sql`
          UPDATE outbox_events SET attempt_count = 9, last_error_code = 'Error'
          WHERE attempt_count = 0
        `
        await sql`
          INSERT INTO outbox_events (
            id, event_kind, aggregate_type, aggregate_id, aggregate_version, attempt_count,
            last_error_code, available_at
          ) VALUES (
            ${uuidV7()}, ${OUTBOX_CLEANUP_JOB}, ${JOB_AGGREGATE}, ${JOB_AGGREGATE_ID}, 1,
            10, 'PostgresError', now() - interval '3 days'
          )
        `

        await sql.unsafe(
          await Deno.readTextFile(
            "libs/server/db/migrations/2026_11_01_0001_close_given_up_outbox_rows.sql",
          ),
        )
        // The worker starts: twice, as a restart would.
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)
        await startRepeatingJobs(sql, twoDaysAgo(), CLEANUP_ONLY)

        const rows = await cleanupRows()
        expect(rows.map((row) => [row.attemptCount, row.processed])).toEqual([
          [10, true],
          [0, false],
        ])
        expect(rows[1].at3).toBe(true)
        expect(
          await sql`
            SELECT last_error_code FROM outbox_events
            WHERE processed_at IS NOT NULL ORDER BY last_error_code
          `,
        ).toEqual([{ lastErrorCode: "Error" }, { lastErrorCode: "PostgresError" }])

        await skipWait(sql)
        const sender = recordingSender()
        const processor = createOutboxProcessor({
          sql,
          mail: { store, sender, brand: BRAND, log: () => {} },
        })

        // Bob's mail and the fresh cleanup run; Ann's stays unsent.
        expect(await processor.drainOnce()).toEqual({ claimed: 2, published: 2, failed: 0 })
        expect(sender.sent.map((mail) => mail.to)).toEqual(["bob@example.com"])
      },
    )
  })
})

/** The kinds the bulk lane must claim, listed here so a kind dropped from the registry fails. */
const BULK_KINDS = [
  SUBSCRIBER_SEND_ISSUE_JOB,
  WEEKLY_DIGEST_MAIL_JOB,
  DATA_EXPORT_BUILD_JOB,
  IMPORT_READ_JOB,
  IMPORT_COMMIT_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_SHARE_READ_JOB,
  BLOG_VIDEO_SEND_JOB,
  REFERRAL_REWARDS_JOB,
  SUBSCRIPTION_REFRESH_JOB,
  OUTBOX_CLEANUP_JOB,
  BLOG_PUBLISH_JOB,
  BLOG_CROSSPOST_JOB,
  ...Object.values(BLOG_POST_JOBS),
  BLOG_INDEXNOW_JOB,
  CATALOG_INDEXNOW_JOB,
  SITE_INDEXNOW_JOB,
]

/**
 * Every kind of {@link JOBS} with a handler that records the kind it ran. An image or bulk kind
 * waits for `slow` before it returns, as an image does for `vips`.
 */
function recordingJobs(seen: string[], slow?: () => Promise<void>) {
  return JOBS.map((job) =>
    defineJob({
      kind: job.kind,
      label: job.label,
      handler: () => async (event) => {
        seen.push(event.eventKind)
        if (SLOW_JOB_KINDS.includes(event.eventKind) || BULK_KINDS.includes(event.eventKind)) {
          await slow?.()
        }
      },
    })
  )
}

/** The worker's processor for one of {@link OUTBOX_LANES}, over `jobs`. */
function lane(sql: postgres.Sql, jobs: ReturnType<typeof recordingJobs>, index: number) {
  return createOutboxProcessor({ sql, mail: mailOff(sql), jobs, lane: OUTBOX_LANES[index] })
}

Deno.test("the worker's lanes", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "the image lane runs both image jobs, the bulk lane the long jobs, the push lane the web pushes, the main lane the rest, none twice",
      async () => {
        const seen = OUTBOX_LANES.map(() => [] as string[])
        // Each lane gets a full table of its own, so one lane cannot hide what the other claims.
        for (const [index, kinds] of seen.entries()) {
          for (const job of JOBS) await enqueueJob(sql, job.kind, uuidV7(), { inMs: 0 })
          await lane(sql, recordingJobs(kinds), index).drainOnce()
          await sql`DELETE FROM outbox_events`
        }

        const images = [IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB]
        const bulk = [...BULK_KINDS].sort()
        expect(seen.map((kinds) => [...kinds].sort())).toEqual([
          images,
          bulk,
          JOBS.map((job) => job.kind)
            .filter((kind) => ![...images, ...bulk, PUSH_NOTIFICATION_JOB].includes(kind)).sort(),
          [PUSH_NOTIFICATION_JOB],
        ])
      },
    )

    for (
      const [kind, count] of [
        [SUBSCRIBER_SEND_ISSUE_JOB, 1],
        [WEEKLY_DIGEST_MAIL_JOB, 10],
        [BLOG_PUBLISH_JOB, 1],
      ] as const
    ) {
      await t.step(`a sign-in code is sent while ${kind} is blocked`, async () => {
        const started = Promise.withResolvers<void>()
        const release = Promise.withResolvers<void>()
        const seen: string[] = []
        const jobs = recordingJobs(seen, () => {
          started.resolve()
          return release.promise
        })
        for (let i = 0; i < count; i++) await enqueueJob(sql, kind, uuidV7(), { inMs: 0 })
        const bulk = lane(sql, jobs, 1).drainOnce()
        try {
          await Promise.race([started.promise, bulk])
          expect(seen).toEqual([kind])
          await enqueueJob(sql, SIGN_IN_CODE_MAIL_JOB, uuidV7(), { inMs: 0 })
          await lane(sql, recordingJobs(seen), 2).drainOnce()
          expect(seen).toEqual([kind, SIGN_IN_CODE_MAIL_JOB])
        } finally {
          release.resolve()
          await bulk
          await sql`DELETE FROM outbox_events`
        }
      })
    }

    await t.step("a mail queued after ten photos is sent while they are processing", async () => {
      let release = () => {}
      const slow = new Promise<void>((resolve) => release = resolve)
      const seen: string[] = []
      const jobs = recordingJobs(seen, () => slow)
      for (let photo = 0; photo < 10; photo++) {
        await enqueueJob(sql, SLOW_JOB_KINDS[0], uuidV7(), { inMs: 0 })
      }
      await enqueueJob(sql, PASSWORD_RESET_MAIL_JOB, uuidV7(), { inMs: 0 })
      const stop = new AbortController()
      const runs = OUTBOX_LANES.map((_, index) => lane(sql, jobs, index).run(stop.signal, 20))
      try {
        const deadline = Date.now() + 3_000
        while (seen.length < 2 && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 20))
        }
        // The first photo is still being processed, and the other nine wait behind it. The lanes
        // start side by side, so the order of the two is not fixed.
        expect([...seen].sort()).toEqual([SLOW_JOB_KINDS[0], PASSWORD_RESET_MAIL_JOB].sort())
      } finally {
        release()
        stop.abort()
        await Promise.all(runs)
      }
    })
  })
})

/** A job's row, as the worker reads its request id and address. */
function jobRow(sql: postgres.Sql, id: string) {
  return sql`SELECT request_id, client_ip FROM outbox_events WHERE id = ${id}`
}

Deno.test("a job records the request that queued it, and never its client address", async (t) => {
  await withSchema(async (sql) => {
    const requestId = uuidV7()
    const aboutId = uuidV7()
    try {
      await t.step("with no source installed the row has no request id", async () => {
        const id = await enqueueJob(sql, `request.test`, aboutId, { inMs: 0 })
        expect(await jobRow(sql, id)).toEqual([{ requestId: null, clientIp: null }])
      })

      traceJobsFrom(() => requestId)

      await t.step("a job queued in a request records its id and no address", async () => {
        const id = await enqueueJob(sql, `request.test`, uuidV7(), { inMs: 0 })
        expect(await jobRow(sql, id)).toEqual([{ requestId, clientIp: null }])
      })

      await t.step("an explicit trace wins and keeps its address", async () => {
        const trace = { requestId: uuidV7(), ip: "192.0.2.9" }
        const id = await enqueueJob(sql, `request.test`, uuidV7(), { inMs: 0 }, trace)
        expect(await jobRow(sql, id)).toEqual([{ requestId: trace.requestId, clientIp: trace.ip }])
      })

      await t.step("a job queued in a rolled back transaction leaves no row", async () => {
        const rolledBack = uuidV7()
        await expect(sql.begin(async (tx) => {
          await enqueueJob(tx, `request.test`, rolledBack, { inMs: 0 })
          throw new Error(`refused`)
        })).rejects.toThrow(`refused`)
        expect(await sql`SELECT 1 FROM outbox_events WHERE aggregate_id = ${rolledBack}`)
          .toHaveLength(0)
      })

      await t.step("outside a request the source gives none and the row has no id", async () => {
        traceJobsFrom(() => undefined)
        const id = await enqueueJob(sql, `request.test`, uuidV7(), { inMs: 0 })
        expect(await jobRow(sql, id)).toEqual([{ requestId: null, clientIp: null }])
      })

      await t.step("a source that throws never fails the enqueue", async () => {
        traceJobsFrom(() => {
          throw new Error(`no request`)
        })
        const id = await enqueueJob(sql, `request.test`, uuidV7(), { inMs: 0 })
        expect(await jobRow(sql, id)).toEqual([{ requestId: null, clientIp: null }])
      })
    } finally {
      traceJobsFrom(() => undefined)
    }
  })
})

Deno.test("the worker's lines for a job carry its job id, kind and request id", async (t) => {
  await withSchema(async (sql) => {
    const requestId = uuidV7()
    const ok = defineJob({
      kind: `log.test-ok`,
      label: `Log test`,
      handler: (deps) => () => {
        deps.log.info(`ran`)
        return Promise.resolve()
      },
    })
    const bad = defineJob({
      kind: `log.test-bad`,
      label: `Log test failing`,
      handler: () => () => Promise.reject(new Error(`broken`)),
    })
    const talking = defineJob({
      kind: `log.test-talking`,
      label: `Log test talking`,
      handler: (deps) => () => {
        for (const line of [`error: x`, `warn: y`, `warning: z`, `Sent w`]) deps.mail.log(line)
        return Promise.resolve()
      },
    })
    const queue = async (kind: string, from: string | undefined) => {
      traceJobsFrom(() => from)
      return await enqueueJob(sql, kind, uuidV7(), { inMs: 0 })
    }
    try {
      await t.step(
        "a job's mail.log lines are logged at the level their prefix names, with the request id, job id and kind",
        async () => {
          const { lines, log } = capturingLogger()
          const id = await queue(talking.kind, requestId)
          await loggingProcessor(sql, mailOff(sql), log, [talking]).drainOnce()
          const fields = { requestId, jobId: id, kind: talking.kind }
          expect(lines).toEqual([
            expect.objectContaining({ level: `error`, msg: `x`, ...fields }),
            expect.objectContaining({ level: `warn`, msg: `y`, ...fields }),
            expect.objectContaining({ level: `warn`, msg: `z`, ...fields }),
            expect.objectContaining({ level: `info`, msg: `Sent w`, ...fields }),
          ])
        },
      )

      await t.step(
        "a job no request queued logs its mail.log lines without a request id",
        async () => {
          const { lines, log } = capturingLogger()
          const id = await queue(talking.kind, undefined)
          await loggingProcessor(sql, mailOff(sql), log, [talking]).drainOnce()
          expect(lines).toHaveLength(4)
          expect(lines[3]).toMatchObject({ level: `info`, msg: `Sent w`, jobId: id })
          expect(lines.flatMap((line) => Object.keys(line))).not.toContain(`requestId`)
        },
      )

      await t.step("a job from a request logs its request id, job id and kind", async () => {
        const { lines, log } = capturingLogger()
        const id = await queue(ok.kind, requestId)
        await loggingProcessor(sql, mailOff(sql), log, [ok, bad]).drainOnce()
        expect(lines).toEqual([
          expect.objectContaining({ msg: `ran`, requestId, jobId: id, kind: ok.kind }),
        ])
      })

      await t.step("a job from no request logs no request id key", async () => {
        const { lines, log } = capturingLogger()
        const id = await queue(ok.kind, undefined)
        await loggingProcessor(sql, mailOff(sql), log, [ok, bad]).drainOnce()
        expect(lines).toHaveLength(1)
        expect(lines[0]).toMatchObject({ msg: `ran`, jobId: id, kind: ok.kind })
        expect(Object.keys(lines[0])).not.toContain(`requestId`)
      })

      await t.step("a failed attempt carries the request id, job id and kind", async () => {
        const { lines, log } = capturingLogger()
        const id = await queue(bad.kind, requestId)
        await loggingProcessor(sql, mailOff(sql), log, [ok, bad]).drainOnce()
        await until(() => lines.length === 1)
        expect(lines[0]).toMatchObject({ level: `warn`, requestId, jobId: id, kind: bad.kind })
        expect(JSON.stringify(lines)).not.toContain(`broken`)
      })
    } finally {
      traceJobsFrom(() => undefined)
    }
  })
})

Deno.test("the worker hands every job the settings it was given, and the defaults when left out", async () => {
  await withSchema(async (sql) => {
    const seen: Pick<JobDeps, `notes` | `telegram` | `push`>[] = []
    const job = defineJob({
      kind: `reports.daily`,
      label: `Daily report`,
      handler: ({ notes, telegram, push }) => () => {
        seen.push({ notes, telegram, push })
        return Promise.resolve()
      },
    })
    const client = {
      sendMessage: () => Promise.resolve({ ok: true as const, value: {} }),
    } as unknown as NonNullable<JobDeps[`telegram`]>
    const push = { send: () => Promise.reject(new Error(`unused`)) }
    const run = async (processor: ReturnType<typeof createOutboxProcessor>) => {
      await enqueueJob(sql, job.kind, uuidV7(), { inMs: 0 })
      await processor.drainOnce()
    }

    await run(createOutboxProcessor({ sql, mail: mailOff(sql), jobs: [job] }))
    await run(
      createOutboxProcessor({
        sql,
        mail: mailOff(sql),
        jobs: [job],
        telegram: client,
        notes: NOTES_OFF,
        push,
      }),
    )

    expect(seen).toEqual([
      { notes: NOTES_ON, telegram: null, push: null },
      { notes: NOTES_OFF, telegram: client, push },
    ])
  })
})
