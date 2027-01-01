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
import { DATA_EXPORT_SECTIONS } from "@server/jobs/data-export-sections.ts"
import { FEEDBACK_REPLY_MAIL_JOB, feedbackReplyMailJob } from "@server/jobs/feedback-reply-mail.ts"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { DEV_ADMIN_EMAIL, PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import { FAKE_FEEDBACK, writeFeedback } from "../../apps/worker/demo/feedback.ts"
import { FeedbackSendCommand } from "../../apps/api/cqrs/commands.ts"
import { createFeedbackSendHandler } from "../../apps/api/features/feedback/handlers.ts"
import { anyPicture } from "@server/auth/profile-pictures.ts"
import { createPublicTestimonialsRoute } from "../../apps/api/routes/testimonials.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * In-app feedback against a real Postgres with every migration applied: the send with its
 * idempotency key, the admin list by status, marking done and new with their audit rows, the
 * column checks, what a deleted account takes with it, and an operator's reply with its mail job.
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
  quoteName: null,
  quotePictureId: null,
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

Deno.test(`testimonial pages count approved new and done feedback together`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const repository = new PostgresFeedback(sql)
    const done = await add(sql, maya, `Done`, 3)
    const fresh = await add(sql, maya, `Fresh`, 2)
    const pending = await add(sql, maya, `Pending`, 1)
    await sql`UPDATE feedback SET may_quote = true`
    await repository.mark(done, true, actor)
    expect(await repository.list(`approved`, 1)).toMatchObject({ items: [], total: 0 })
    await repository.setTestimonialApproval(done, true, actor)
    await repository.setTestimonialApproval(fresh, true, actor)
    const page = await repository.list(`approved`, 1)
    expect(page.status).toBe(`approved`)
    expect(page.total).toBe(2)
    expect(page.items.map((item) => item.id)).toEqual([fresh, done])
    expect(await repository.list(`approved`, 2)).toMatchObject({ items: [], total: 2 })
    expect(
      (await repository.list(`new`, 1)).items.map((item) => [item.id, item.testimonialApproved]),
    )
      .toEqual([[pending, false], [fresh, true]])
    expect((await repository.list(`done`, 1)).items[0].testimonialApproved).toBe(true)
  })
})

Deno.test(`public testimonials require real feedback, consent and current approval`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    expect(await feedback.publicTestimonials()).toEqual([])
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    await add(sql, maya, `Private`, 1)
    const id = uuidV7()
    await feedback.add(id, maya, fields(`Anonymous`, { mayQuote: true }))
    await writeFeedback(sql, [actor.userId], null, () => new Date(0))
    expect(await feedback.publicTestimonials()).toEqual([])

    await picture(sql, maya)
    await feedback.setTestimonialApproval(id, true, actor)
    expect(await feedback.publicTestimonials()).toEqual([
      { message: `Anonymous`, quoteName: null, quotePictureId: null },
    ])
    await feedback.setTestimonialApproval(id, false, actor)
    expect(await feedback.publicTestimonials()).toEqual([])
    await feedback.setTestimonialApproval(id, true, actor)
    await sql`DELETE FROM users WHERE id = ${maya}`
    expect(await feedback.publicTestimonials()).toEqual([])
  })
})

Deno.test(`public testimonials take the newest three new or done quotes, breaking ties by id`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const ids = [uuidV7(), uuidV7(), uuidV7(), uuidV7()].sort()
    for (const [i, id] of ids.entries()) {
      await feedback.add(id, maya, fields(`Quote ${i}`, { mayQuote: true }))
    }
    await sql`UPDATE feedback SET testimonial_approved = true, created_at = '2026-01-01'`
    await sql`UPDATE feedback SET created_at = '2026-01-02' WHERE id = ${ids[0]}`
    await feedback.mark(ids[3], true, actor)
    expect(await feedback.publicTestimonials()).toEqual([
      { message: `Quote 0`, quoteName: null, quotePictureId: null },
      { message: `Quote 3`, quoteName: null, quotePictureId: null },
      { message: `Quote 2`, quoteName: null, quotePictureId: null },
    ])
  })
})

Deno.test(`public testimonials show the agreed picture only while it is the sender's and ready`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const li = await person(sql, `Li`, `li@example.com`)
    const own = await picture(sql, maya)
    const id = uuidV7()
    const attribution = { quoteName: `M. C.`, quotePictureId: own }
    await feedback.add(id, maya, fields(`Hi`, { mayQuote: true, ...attribution }))
    await feedback.setTestimonialApproval(id, true, { userId: li, requestId: null })
    expect(await feedback.publicTestimonials()).toEqual([{ message: `Hi`, ...attribution }])

    const withoutPicture = [{ message: `Hi`, quoteName: `M. C.`, quotePictureId: null }]
    await sql`UPDATE users SET picture_state = 1 WHERE id = ${maya}`
    expect(await feedback.publicTestimonials()).toEqual(withoutPicture)
    await picture(sql, maya)
    expect(await feedback.publicTestimonials()).toEqual(withoutPicture)
    await sql`UPDATE feedback SET quote_picture_id = ${await picture(sql, li)}`
    expect(await feedback.publicTestimonials()).toEqual(withoutPicture)
    await sql`
      UPDATE users SET picture_id = NULL, picture_type = NULL, picture_state = NULL
      WHERE id = ${maya}
    `
    expect(await feedback.publicTestimonials()).toEqual(withoutPicture)
  })
})

Deno.test(`public testimonials serve a picture's bytes only while a listed quote shows it`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const own = await picture(sql, maya)
    const id = uuidV7()
    await feedback.add(id, maya, fields(`Hi`, { mayQuote: true, quotePictureId: own }))
    const app = createPublicTestimonialsRoute(
      () => feedback.publicTestimonials(),
      (_, next) => next(),
      {
        picture: (pictureId) => anyPicture(sql, pictureId),
        readFile: () => Promise.resolve(new Uint8Array([1])),
      },
    )
    const status = async () => (await app.request(`/pictures/${own}`)).status
    const setState = (state: number) =>
      sql`UPDATE users SET picture_state = ${state} WHERE id = ${maya}`

    expect(await status()).toBe(404)
    await feedback.setTestimonialApproval(id, true, actor)
    expect(await status()).toBe(200)
    await feedback.setTestimonialApproval(id, false, actor)
    expect(await status()).toBe(404)
    await feedback.setTestimonialApproval(id, true, actor)
    await setState(1)
    expect(await status()).toBe(404)
    await setState(2)
    expect(await status()).toBe(200)
    await picture(sql, maya)
    expect(await status()).toBe(404)
    await sql`UPDATE users SET picture_id = ${own} WHERE id = ${maya}`
    expect(await status()).toBe(200)
    await sql`DELETE FROM users WHERE id = ${maya}`
    expect(await status()).toBe(404)
  })
})

Deno.test(`public testimonials hide a deleted account's quote until the account is restored`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const li = await person(sql, `Li`, `li@example.com`)
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const own = await picture(sql, maya)
    const quote = { message: `Hi`, quoteName: `M. C.`, quotePictureId: own }
    const other = { message: `Hello`, quoteName: null, quotePictureId: null }
    for (const [userId, item] of [[li, other], [maya, quote]] as const) {
      const id = uuidV7()
      await feedback.add(id, userId, fields(item.message, { mayQuote: true, ...item }))
      await feedback.setTestimonialApproval(id, true, actor)
    }
    const app = createPublicTestimonialsRoute(
      () => feedback.publicTestimonials(),
      (_, next) => next(),
      {
        picture: (pictureId) => anyPicture(sql, pictureId),
        readFile: () => Promise.resolve(new Uint8Array([1])),
      },
    )
    const list = async () => await (await app.request(`/`)).json()
    const pictureStatus = async () => (await app.request(`/pictures/${own}`)).status
    expect(await list()).toEqual([quote, other])
    expect(await pictureStatus()).toBe(200)

    await sql`UPDATE users SET deleted_at = now() WHERE id = ${maya}`
    expect(await list()).toEqual([other])
    expect(await pictureStatus()).toBe(404)

    await sql`UPDATE users SET deleted_at = NULL WHERE id = ${maya}`
    expect(await list()).toEqual([quote, other])
    expect(await pictureStatus()).toBe(200)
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
    await sql`UPDATE feedback SET may_quote = true, testimonial_approved = true WHERE NOT seeded`
    const approved = await repository.list(`approved`, 1, true)
    expect(approved.items.map((item) => item.message)).toEqual([FAKE_FEEDBACK[0].message])
    expect(approved.total).toBe(1)
    expect((await repository.list(`approved`, 2, true)).total).toBe(1)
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

Deno.test(`testimonial approval and withdrawal reject missing feedback`, async () => {
  await withSchema(async (sql) => {
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const repository = new PostgresFeedback(sql)
    for (const approved of [true, false]) {
      await expect(repository.setTestimonialApproval(uuidV7(), approved, actor))
        .rejects.toMatchObject({ code: `FEEDBACK_NOT_FOUND` })
    }
    expect(await auditRows(sql)).toEqual([])
  })
})

Deno.test(`testimonial approval requires consent even for a direct write`, async () => {
  await withSchema(async (sql) => {
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    const repository = new PostgresFeedback(sql)
    const id = await add(sql, actor.userId, `Private`, 1)
    await expect(repository.setTestimonialApproval(id, true, actor))
      .rejects.toMatchObject({ code: `INVALID_REQUEST`, field: `mayQuote` })
    expect(await repository.setTestimonialApproval(id, false, actor)).toEqual({ changed: false })
    expect(await auditRows(sql)).toEqual([])
    await expect(sql`UPDATE feedback SET testimonial_approved = true WHERE id = ${id}`)
      .rejects.toThrow(`feedback_testimonial_consent_check`)
  })
})

Deno.test(`testimonial changes preserve done status and audit once even on concurrent retries`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresFeedback(sql)
    const id = uuidV7()
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const userId = await person(sql, `Olga`, `olga@example.com`)
    await repository.add(id, maya, fields(`Hi`, { mayQuote: true }))
    await repository.mark(id, true, { userId, requestId: null })
    const [before] = await sql`SELECT done_at, done_by, testimonial_approved FROM feedback`
    expect(before.testimonialApproved).toBe(false)
    for (const approved of [true, false]) {
      const actor = { userId, requestId: approved ? `approve` : `withdraw` }
      const change = () => repository.setTestimonialApproval(id, approved, actor)
      const results = await Promise.all([change(), change()])
      expect(results.map((result) => result.changed).sort()).toEqual([false, true])
      expect(await change()).toEqual({ changed: false })
      expect(await sql`SELECT done_at, done_by, testimonial_approved FROM feedback`)
        .toEqual([{ ...before, testimonialApproved: approved }])
    }
    const target = { actorUserId: userId, entityType: `feedback`, entityId: id }
    expect(
      await sql`
        SELECT event_kind, actor_user_id, request_id, entity_type, entity_id FROM audit_events
        WHERE event_kind <> 'feedback.marked_done' ORDER BY id
      `,
    ).toEqual([
      { ...target, eventKind: `feedback.testimonial_approved`, requestId: `approve` },
      { ...target, eventKind: `feedback.testimonial_withdrawn`, requestId: `withdraw` },
    ])
  })
})

Deno.test(`testimonial approval rolls back when its audit fails`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresFeedback(sql)
    const id = uuidV7()
    const actor = { userId: await person(sql, `Olga`, `olga@example.com`), requestId: null }
    await repository.add(id, actor.userId, fields(`Hi`, { mayQuote: true }))
    await sql`ALTER TABLE audit_events ADD CONSTRAINT refuse_audit CHECK (false)`
    await expect(repository.setTestimonialApproval(id, true, actor)).rejects.toThrow(`refuse_audit`)
    expect(await sql`SELECT testimonial_approved FROM feedback`).toEqual([{
      testimonialApproved: false,
    }])
  })
})

/** Gives `userId` a picture in `state` and answers its id. */
async function picture(sql: postgres.Sql, userId: number, state = 2): Promise<string> {
  const id = uuidV7()
  await sql`
    UPDATE users SET picture_id = ${id}, picture_type = 'image/webp', picture_state = ${state}
    WHERE id = ${userId}
  `
  return id
}

Deno.test(`keeps the agreed picture only while it is the sender's own ready picture`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const li = await person(sql, `Li`, `li@example.com`)
    const others = await picture(sql, li)
    const preparing = await picture(sql, maya, 1)
    const send = async (quotePictureId: string) => {
      const id = uuidV7()
      await feedback.add(id, maya, fields(`Hi`, { mayQuote: true, quotePictureId }))
      return id
    }
    const stored = async (id: string) =>
      (await sql`SELECT quote_picture_id FROM feedback WHERE id = ${id}`)[0].quotePictureId
    const listed = async (id: string) =>
      (await feedback.list(`new`, 1)).items.find((item) => item.id === id)!.quotePictureId

    expect(await stored(await send(others))).toBeNull()
    expect(await stored(await send(preparing))).toBeNull()
    const own = await picture(sql, maya)
    expect(await stored(await send(preparing))).toBeNull()
    const agreed = await send(own)
    expect([await stored(agreed), await listed(agreed)]).toEqual([own, own])
    await feedback.setTestimonialApproval(agreed, true, { userId: li, requestId: null })
    const approvedPicture = async () => (await feedback.list(`approved`, 1)).items[0].quotePictureId
    expect(await approvedPicture()).toBe(own)
    await sql`UPDATE users SET picture_state = 1 WHERE id = ${maya}`
    expect(await approvedPicture()).toBeNull()
    await picture(sql, maya)
    expect(await approvedPicture()).toBeNull()
    expect([await stored(agreed), await listed(agreed)]).toEqual([own, null])
    await sql`
      UPDATE users SET picture_id = NULL, picture_type = NULL, picture_state = NULL
      WHERE id = ${maya}
    `
    expect(await listed(agreed)).toBeNull()
  })
})

Deno.test(`lists and exports the name and picture agreed to, and none when none was`, async () => {
  await withSchema(async (sql) => {
    const feedback = new PostgresFeedback(sql)
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const own = await picture(sql, maya)
    await feedback.add(uuidV7(), maya, fields(`Old`, { mayQuote: true }))
    await feedback.add(
      uuidV7(),
      maya,
      fields(`New`, { mayQuote: true, quoteName: `Maya C.`, quotePictureId: own }),
    )
    expect((await feedback.list(`new`, 1)).items.map((item) => [item.message, item.quoteName]))
      .toEqual([[`New`, `Maya C.`], [`Old`, null]])
    const exported = DATA_EXPORT_SECTIONS.find((section) => section.name === `feedback`)!
    expect((await exported.rows(sql, maya)).map((row) => [row.quoteName, row.quotePictureId]))
      .toEqual([[null, null], [`Maya C.`, own]])
  })
})

Deno.test(`refuses a name or a picture without the consent, and a bad name, in the columns`, async () => {
  await withSchema(async (sql) => {
    const maya = await person(sql, `Maya`, `maya@example.com`)
    const insert = (mayQuote: boolean, name: string | null, pictureId: string | null) =>
      sql`
        INSERT INTO feedback (id, user_id, message, may_quote, quote_name, quote_picture_id, page)
        VALUES (${uuidV7()}, ${maya}, 'Hi', ${mayQuote}, ${name}, ${pictureId}, '/')
      `
    await expect(insert(false, `Maya`, null)).rejects.toThrow(`feedback_quote_consent_check`)
    await expect(insert(false, null, uuidV7())).rejects.toThrow(`feedback_quote_consent_check`)
    for (const name of [``, ` Maya `, `a`.repeat(102)]) {
      await expect(insert(true, name, null)).rejects.toThrow(`feedback_quote_name_check`)
    }
    await insert(true, `a`.repeat(101), uuidV7())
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

/** Marks the address `email` of the account proven, as the emailed code does. */
async function prove(sql: postgres.Sql, userId: number, email: string): Promise<void> {
  await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${userId})`
  await sql`UPDATE auth_keys SET proven_at = now() WHERE user_id = ${userId}`
}

/** Maya, whose address is proven, one message of hers, and an operator to answer it. */
async function answerable(sql: postgres.Sql) {
  const maya = await person(sql, `Maya`, `maya@example.com`)
  await prove(sql, maya, `maya@example.com`)
  const operator = await person(sql, `Olga`, `olga@example.com`)
  const id = await add(sql, maya, `It is slow\n<b>very</b>`, 5)
  const actor = { userId: operator, requestId: `req-1` }
  return { maya, operator, id, actor, repository: new PostgresFeedback(sql) }
}

/** The code `run` is refused with. */
async function refusal(run: Promise<unknown>): Promise<string> {
  const error = await run.then(() => null, (caught) => caught)
  expect(error).toBeInstanceOf(FeedbackError)
  return (error as FeedbackError).code
}

async function mailJobs(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ aggregateId: string }[]>`
    SELECT aggregate_id FROM outbox_events WHERE event_kind = ${FEEDBACK_REPLY_MAIL_JOB}
    ORDER BY created_at, id
  `
  return rows.map((row) => row.aggregateId)
}

Deno.test(`a reply sent twice with one id is stored, audited and mailed once`, async () => {
  await withSchema(async (sql) => {
    const { id, actor, operator, repository } = await answerable(sql)
    const reply = { id: uuidV7(), message: `Fixed.` }

    await Promise.all([repository.reply(id, reply, actor), repository.reply(id, reply, actor)])
    await repository.reply(id, reply, actor)

    expect(await sql`SELECT id, message, sent_by, sent_at FROM feedback_replies`).toEqual([
      { ...reply, sentBy: operator, sentAt: null },
    ])
    expect(await auditRows(sql)).toEqual([
      { eventKind: FEEDBACK_AUDIT_KINDS.replied, actorUserId: operator, entityId: id },
    ])
    expect(await mailJobs(sql)).toEqual([reply.id])
    // The item stays where it was: replying does not mark it done.
    expect((await repository.list(`new`, 1)).total).toBe(1)
  })
})

Deno.test(`refuses a reply to unknown feedback, to an unproven address or with another item's id`, async () => {
  await withSchema(async (sql) => {
    const { maya, id, actor, repository } = await answerable(sql)
    const rita = await person(sql, `Rita`, `rita@example.com`)
    const unproven = await add(sql, rita, `Hi`, 1)
    const other = await add(sql, maya, `Other`, 1)
    const reply = { id: uuidV7(), message: `Fixed.` }

    expect(await refusal(repository.reply(uuidV7(), reply, actor))).toBe(`FEEDBACK_NOT_FOUND`)
    expect(await refusal(repository.reply(unproven, reply, actor))).toBe(`FEEDBACK_NO_ADDRESS`)
    expect(await sql`SELECT id FROM feedback_replies`).toEqual([])

    await repository.reply(id, reply, actor)
    expect(await refusal(repository.reply(other, reply, actor))).toBe(`FEEDBACK_REPLY_ID_TAKEN`)
    expect(await mailJobs(sql)).toEqual([reply.id])

    const { items } = await repository.list(`new`, 1)
    expect(items.map((item) => [item.id, item.replyTo, item.replies.length])).toEqual([
      [other, `maya@example.com`, 0],
      [unproven, null, 0],
      [id, `maya@example.com`, 1],
    ])
  })
})

Deno.test(`a reply whose mail cannot be queued leaves no reply and no audit row`, async () => {
  await withSchema(async (sql) => {
    const { id, actor, repository } = await answerable(sql)
    await sql.unsafe(`ALTER TABLE outbox_events ADD CHECK (event_kind <> 'feedback.reply-mail')`)

    await expect(repository.reply(id, { id: uuidV7(), message: `Hi` }, actor)).rejects.toThrow()

    expect(await sql`SELECT id FROM feedback_replies`).toEqual([])
    expect(await auditRows(sql)).toEqual([])
  })
})

Deno.test(`lists an item's replies oldest first, with who sent each until their account goes`, async () => {
  await withSchema(async (sql) => {
    const { maya, id, actor, operator, repository } = await answerable(sql)
    const first = { id: uuidV7(), message: `Looking.` }
    const second = { id: uuidV7(), message: `😀`.repeat(2000) }
    await repository.reply(id, first, actor)
    await repository.reply(id, second, actor)
    await sql`UPDATE feedback_replies SET sent_at = now() WHERE id = ${first.id}`

    const replies = async () => (await repository.list(`new`, 1)).items[0].replies
    const sender = { name: `Olga Chen`, email: `olga@example.com` }
    expect(await replies()).toEqual([
      { ...first, sender, createdAt: expect.any(String), sentAt: expect.any(String) },
      { ...second, sender, createdAt: expect.any(String), sentAt: null },
    ])

    await sql`DELETE FROM users WHERE id = ${operator}`
    expect((await replies()).map((reply) => reply.sender)).toEqual([null, null])
    await sql`DELETE FROM users WHERE id = ${maya}`
    expect(await sql`SELECT id FROM feedback_replies`).toEqual([])
  })
})

/** The mail job of the reply `id`, run with a sender that records what it is given. */
function mailRun(sql: postgres.Sql, id: string) {
  const sent: EmailMessage[] = []
  const logged: string[] = []
  const run = (sender: "ok" | "refuses" | "off" = `ok`) =>
    feedbackReplyMailJob({
      sql,
      sender: sender === `off` ? null : {
        send: (message: EmailMessage) => {
          if (sender === `refuses`) return Promise.resolve({ ok: false })
          sent.push(message)
          return Promise.resolve({ ok: true, accepted: [message.to], duplicates: [] })
        },
      } as unknown as EmailSender,
      brand: { webAppUrl: `https://app.example.com` },
      log: (line) => void logged.push(line),
    })({ aggregateId: id } as OutboxEvent)
  const sentAt = async () =>
    (await sql`SELECT sent_at FROM feedback_replies WHERE id = ${id}`)[0].sentAt
  return { run, sent, logged, sentAt }
}

Deno.test(`the reply mail goes to the proven address once, however often its job runs`, async () => {
  await withSchema(async (sql) => {
    const { id, actor, repository } = await answerable(sql)
    const reply = { id: uuidV7(), message: `Fixed.\nThanks!` }
    await repository.reply(id, reply, actor)
    const { run, sent, sentAt } = mailRun(sql, reply.id)

    await run()
    const marked = await sentAt()
    expect(marked).toBeInstanceOf(Date)
    await run()

    expect(sent.map((mail) => mail.to)).toEqual([`maya@example.com`])
    expect(sent[0].text).toContain(`Fixed.\nThanks!`)
    expect(sent[0].text).toContain(`> It is slow\n> <b>very</b>`)
    expect(await sentAt()).toEqual(marked)

    await mailRun(sql, uuidV7()).run()
  })
})

Deno.test(`a reply mail that cannot go out stays unsent and says so without a text or an address`, async () => {
  await withSchema(async (sql) => {
    const { maya, id, actor, repository } = await answerable(sql)
    const reply = { id: uuidV7(), message: `Fixed.` }
    await repository.reply(id, reply, actor)
    const { run, sent, logged, sentAt } = mailRun(sql, reply.id)

    await expect(run(`off`)).rejects.toThrow(`Feedback reply not sent: mail is off`)
    await expect(run(`refuses`)).rejects.toThrow(`Feedback reply not sent`)
    await sql`UPDATE auth_keys SET proven_at = NULL WHERE user_id = ${maya}`
    await run()

    expect(sent).toEqual([])
    expect(await sentAt()).toBeNull()
    expect(logged).toEqual([
      `error: feedback reply ${reply.id} was not sent and will be retried`,
      `warn: feedback reply ${reply.id} was not sent: user ${maya} has no proven address`,
    ])
  })
})
