/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { CommandBus } from "@spy4x/platform/cqrs"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { createIdempotencyMiddleware, PostgresIdempotencyStore } from "@spy4x/server/idempotency"
import { UserMFAStatus } from "@domain/identity"
import { FEEDBACK_AUDIT_KINDS, FeedbackError, type FeedbackFields } from "@domain/feedback"
import { PostgresFeedback } from "@server/feedback/postgres-feedback.ts"
import { DEV_ADMIN_EMAIL, PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import { FAKE_FEEDBACK, writeFeedback } from "../../apps/worker/demo/feedback.ts"
import { FeedbackSendCommand } from "../../apps/api/cqrs/commands.ts"
import { createFeedbackSendHandler } from "../../apps/api/features/feedback/handlers.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * In-app feedback against a real Postgres with every migration applied: the send with its
 * idempotency key, the admin list by status, marking done and new with their audit rows, the
 * column checks, and what a deleted account takes with it.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `feedback_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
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

/** A person with a name and a password key on `email`. */
async function person(sql: postgres.Sql, first: string, email: string): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name)
    SELECT id, ${first}, 'Chen' FROM auth_user RETURNING id
  `
  await sql`
    INSERT INTO auth_keys (user_id, method, subject, email)
    VALUES (${id}, 'password', ${email}, ${email})
  `
  return id
}

const fields = (message: string, more: Partial<FeedbackFields> = {}): FeedbackFields => ({
  message,
  rating: null,
  mayQuote: false,
  page: `/notes`,
  ...more,
})

/** Stores `message` from `userId`, `minutesAgo` minutes back, and answers its id. */
async function add(
  sql: postgres.Sql,
  userId: number,
  message: string,
  minutesAgo: number,
): Promise<string> {
  const id = uuidV7()
  await new PostgresFeedback(sql).add(id, userId, fields(message))
  await sql`
    UPDATE feedback SET created_at = now() - make_interval(mins => ${minutesAgo}) WHERE id = ${id}
  `
  return id
}

async function auditRows(sql: postgres.Sql) {
  return await sql<{ eventKind: string; actorUserId: number; entityId: string }[]>`
    SELECT event_kind, actor_user_id, entity_id FROM audit_events
    WHERE entity_type = 'feedback' ORDER BY id
  `
}

Deno.test(`stores one row for a send retried with the same idempotency key`, async () => {
  await withSchema(async (sql) => {
    const userId = await person(sql, `Maya`, `maya@example.com`)
    const bus = new CommandBus()
    bus.use(createIdempotencyMiddleware({ store: new PostgresIdempotencyStore(sql) }))
    bus.register(
      FeedbackSendCommand,
      createFeedbackSendHandler({
        feedback: new PostgresFeedback(sql),
        allow: () => Promise.resolve(true),
      }),
    )
    const actor = {
      userId,
      userMfa: UserMFAStatus.NOT_CONFIGURED,
      sessionSecondFactor: SecondFactorStatus.NotRequired,
    }
    const key = uuidV7()
    const send = () =>
      bus.execute(
        new FeedbackSendCommand({ actor, fields: fields(`Hi`), idempotencyKey: key }),
      )
    const first = await send()
    const second = await send()

    expect(second).toEqual(first)
    const rows = await sql`SELECT id, user_id, may_quote, rating FROM feedback`
    expect(rows).toEqual([{ id: first.id, userId, mayQuote: false, rating: null }])
  })
})

Deno.test(`lists new or done items only, newest first, with the sender's name and address`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const operator = await person(sql, `Olga`, `olga@example.com`)
    const repository = new PostgresFeedback(sql)
    const old = await add(sql, maya, `Old`, 30)
    const recent = await add(sql, maya, `Recent`, 5)
    const handled = await add(sql, maya, `Handled`, 10)
    await repository.mark(handled, true, { userId: operator, requestId: null })

    const fresh = await repository.list(`new`, 1)
    expect(fresh.items.map((item) => item.id)).toEqual([recent, old])
    expect(fresh.total).toBe(2)
    expect(fresh.items[0].sender).toEqual({
      id: maya,
      name: `Maya Chen`,
      email: `maya@example.com`,
    })

    const done = await repository.list(`done`, 1)
    expect(done.items.map((item) => item.id)).toEqual([handled])
    expect(done.items[0].doneAt).not.toBeNull()

    // A page past the last is empty but still counts the items, so the app can step back to them.
    const past = await repository.list(`new`, 2)
    expect(past.items).toEqual([])
    expect(past.total).toBe(2)
  })
})

Deno.test(`lists and counts only seeded feedback for the public demo administrator`, async () => {
  await withSchema(async (sql) => {
    const fake = await person(sql, `Maya`, `maya@example.com`)
    const owner = await person(sql, `Owner`, DEV_ADMIN_EMAIL)
    const visitor = await person(sql, `Visitor`, PUBLIC_DEMO_ADMIN.email)
    const real = await person(sql, `Rita`, `rita@example.com`)
    const repository = new PostgresFeedback(sql)
    await writeFeedback(sql, [fake], null, () => new Date(0))
    await add(sql, fake, `Unseeded`, 4)
    await add(sql, owner, `Private`, 3)
    await add(sql, visitor, `Visitor`, 2)
    await add(sql, real, `Real`, 1)

    const shown = await repository.list(`new`, 1, true)
    expect(shown.items.map((item) => item.message)).toEqual([FAKE_FEEDBACK[0].message])
    expect(shown.total).toBe(1)
    expect((await repository.list(`new`, 2, true)).total).toBe(1)
    expect((await repository.list(`new`, 1)).items).toHaveLength(5)
  })
})

Deno.test(`marks done with the operator and an audit row, once, and new again`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const operator = await person(sql, `Olga`, `olga@example.com`)
    const repository = new PostgresFeedback(sql)
    const id = await add(sql, maya, `Hi`, 1)
    const actor = { userId: operator, requestId: `req-1` }

    expect(await repository.mark(id, true, actor)).toEqual({ changed: true })
    const [done] = await sql`SELECT done_at, done_by FROM feedback WHERE id = ${id}`
    expect(done.doneAt).toBeInstanceOf(Date)
    expect(done.doneBy).toBe(operator)

    // Marking a done item done again changes nothing and writes no second audit row.
    expect(await repository.mark(id, true, actor)).toEqual({ changed: false })
    const [again] = await sql`SELECT done_at FROM feedback WHERE id = ${id}`
    expect(again.doneAt).toEqual(done.doneAt)

    expect(await repository.mark(id, false, actor)).toEqual({ changed: true })
    const [cleared] = await sql`SELECT done_at, done_by FROM feedback WHERE id = ${id}`
    expect(cleared).toEqual({ doneAt: null, doneBy: null })

    expect(await auditRows(sql)).toEqual([
      { eventKind: FEEDBACK_AUDIT_KINDS.markedDone, actorUserId: operator, entityId: id },
      { eventKind: FEEDBACK_AUDIT_KINDS.markedNew, actorUserId: operator, entityId: id },
    ])
  })
})

Deno.test(`refuses to mark an unknown id as not found, writing nothing`, async () => {
  await withSchema(async (sql) => {
    const operator = await person(sql, `Olga`, `olga@example.com`)
    const error = await new PostgresFeedback(sql)
      .mark(uuidV7(), true, { userId: operator, requestId: null })
      .catch((caught) => caught)
    expect(error).toBeInstanceOf(FeedbackError)
    expect((error as FeedbackError).code).toBe(`FEEDBACK_NOT_FOUND`)
    expect(await auditRows(sql)).toEqual([])
  })
})

Deno.test(`refuses a row the send would refuse, in the columns themselves`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const repository = new PostgresFeedback(sql)
    const refused = [
      fields(` padded `),
      fields(``),
      fields(`a`.repeat(2001)),
      fields(`Hi`, { rating: 6 }),
      fields(`Hi`, { page: `notes` }),
      fields(`Hi`, { page: `/notes?q=1` }),
      fields(`Hi`, { page: `/${`a`.repeat(300)}` }),
    ]
    for (const row of refused) {
      await expect(repository.add(uuidV7(), maya, row)).rejects.toThrow()
    }
    await repository.add(uuidV7(), maya, fields(`a`.repeat(2000), { rating: 5 }))
    const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM feedback`
    expect(count).toBe(1)
  })
})

Deno.test(`deletes a person's feedback with them, and keeps what they marked done`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const rita = await person(sql, `Rita`, `rita@example.com`)
    const operator = await person(sql, `Olga`, `olga@example.com`)
    const repository = new PostgresFeedback(sql)
    await add(sql, maya, `Gone`, 2)
    const kept = await add(sql, rita, `Kept`, 1)
    await repository.mark(kept, true, { userId: operator, requestId: null })

    await sql`DELETE FROM users WHERE id IN (${maya}, ${operator})`

    const rows = await sql`SELECT id, done_by FROM feedback`
    expect(rows).toEqual([{ id: kept, doneBy: null }])
  })
})
