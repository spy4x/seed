/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailMessage } from "@spy4x/email/message"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { signInCodeExpiry, signInCodeRequests } from "@server/auth/sign-in-codes.ts"
import { signUpExpiry, signUpRequests } from "@server/auth/sign-up-requests.ts"
import { enqueueSignInCodeMail } from "@server/jobs/sign-in-code-mail.ts"
import { enqueueSignUpCodeMail } from "@server/jobs/sign-up-code-mail.ts"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Sign-in and sign-up code mails the worker reaches late, against a real Postgres: the mail says how
 * long its code still works, and a request that expired first leaves a warning. Password reset's
 * are in `jobs.integration.test.ts`.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const EMAIL = "ann@example.com"

const KINDS = [
  {
    name: "sign-in",
    requests: "sign_in_code_requests",
    async ask(sql: postgres.Sql) {
      const id = uuidV7()
      const expiresAt = signInCodeExpiry(new Date())
      await signInCodeRequests(sql)
        .create({ id, email: EMAIL, next: null, requestedBy: null, expiresAt })
      await enqueueSignInCodeMail(sql, id)
    },
  },
  {
    name: "sign-up",
    requests: "sign_up_requests",
    async ask(sql: postgres.Sql) {
      const id = uuidV7()
      const expiresAt = signUpExpiry(new Date())
      await signUpRequests(sql).create({ id, email: EMAIL, secret: "hash", expiresAt })
      await enqueueSignUpCodeMail(sql, id)
    },
  },
]

interface Worker {
  sql: postgres.Sql
  sent: EmailMessage[]
  /** Makes every send fail while set. */
  mailServer: { down: boolean }
  /** The worker's log lines, parsed. */
  lines: Record<string, unknown>[]
  /** What the jobs logged as warnings, without the worker's own failed-attempt lines. */
  warnings(): unknown[]
  /** Runs the worker once and answers how many jobs ended and how many failed. */
  run(): Promise<{ published: number; failed: number }>
  count(table: string): Promise<number>
}

/** Runs `body` on a fresh database with a worker, whose mail is off when `mailOn` is `false`. */
async function withWorker(body: (worker: Worker) => Promise<void>, mailOn = true): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `late_code_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  const sent: EmailMessage[] = []
  const mailServer = { down: false }
  const sender = {
    send(message: EmailMessage) {
      if (mailServer.down) return Promise.resolve({ ok: false as const, error: "refused" })
      sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sent.length) })
    },
  } as unknown as EmailSender
  const { lines, log } = capturingLogger()
  const processor = loggingProcessor(sql, {
    store: createPostgresAuthStore(sql),
    sender: mailOn ? sender : null,
    brand: { webAppUrl: "http://app.localhost" },
    log: () => {},
  }, log)
  try {
    await createTestDatabase(admin, database)
    await body({
      sql,
      sent,
      mailServer,
      lines,
      warnings: () =>
        lines.filter((line) => line.level === "warn" && !String(line.msg).startsWith("outbox row "))
          .map((line) => line.msg),
      async run() {
        const { published, failed } = await processor.drainOnce()
        return { published, failed }
      },
      count: async (table) =>
        (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0]
          .count,
    })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

for (const { name, requests, ask } of KINDS) {
  /** Moves the end of every request `minutes` closer, as if its mail had waited that long. */
  const wait = async (sql: postgres.Sql, minutes: number) => {
    await sql`
      UPDATE ${sql(requests)} SET expires_at = expires_at - make_interval(mins => ${minutes})
    `
  }

  Deno.test(`a ${name} code mailed on time says it works for 10 minutes`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)

      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.sent).toHaveLength(1)
      expect(worker.sent[0].text).toContain("for 10 minutes.")
      expect(worker.warnings()).toEqual([])
    })
  })

  Deno.test(`a ${name} code mailed 8 minutes late says it works for 2 minutes`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)
      await wait(worker.sql, 8)

      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.sent).toHaveLength(1)
      expect(worker.sent[0].text).toContain("for 2 minutes.")
    })
  })

  Deno.test(`a ${name} request that expired before its mail sends nothing and logs one warning`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)
      await wait(worker.sql, 10)
      const [{ id }] = await worker.sql<{ id: string }[]>`SELECT id FROM ${worker.sql(requests)}`

      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.sent).toHaveLength(0)
      expect(await worker.count("auth_challenges")).toBe(0)
      expect(await worker.count("sign_up_code_requests")).toBe(0)
      expect(worker.warnings()).toEqual([`a ${name} code was not sent: its request expired first`])
      expect(JSON.stringify(worker.lines)).not.toContain(EMAIL)
      expect(JSON.stringify(worker.lines)).not.toContain(id)
    })
  })

  Deno.test(`a ${name} request already gone sends nothing and logs no warning`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)
      await worker.sql`DELETE FROM ${worker.sql(requests)}`

      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.sent).toHaveLength(0)
      expect(worker.warnings()).toEqual([])
    })
  })

  Deno.test(`with mail off an expired ${name} request logs no warning`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)
      await wait(worker.sql, 10)

      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.warnings()).toEqual([])
    }, false)
  })

  Deno.test(`a ${name} code whose send failed logs an error and is mailed on the retry`, async () => {
    await withWorker(async (worker) => {
      await ask(worker.sql)
      worker.mailServer.down = true

      expect(await worker.run()).toEqual({ published: 0, failed: 1 })
      expect(worker.lines).toContainEqual(expect.objectContaining({
        level: "error",
        msg: `a ${name} code was not sent and will be retried`,
      }))
      expect(worker.warnings()).toEqual([])

      worker.mailServer.down = false
      await worker.sql`UPDATE outbox_events SET available_at = now() WHERE processed_at IS NULL`
      expect(await worker.run()).toEqual({ published: 1, failed: 0 })
      expect(worker.sent).toHaveLength(1)
    })
  })
}
