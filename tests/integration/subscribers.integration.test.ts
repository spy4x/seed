/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { confirmSubscription, type FlowDeps, unsubscribe } from "@spy4x/server/subscribers"
import {
  createPostgresSendLog,
  createPostgresSubscriberStore,
} from "@spy4x/server/subscribers/postgres"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import {
  enqueueSubscriberMail,
  rememberSubscriberLanguage,
  removeStaleSubscriptionRequests,
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_SEND_ISSUE_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
  subscriberConfirmMail,
  subscriberSendIssueJob,
} from "@server/jobs/subscriber-mail.ts"
import { queueSubscriberIssue, renderSubscriberIssue } from "@server/jobs/subscriber-issue.ts"
import {
  createListCrypto,
  subscriberConfirmLink,
  type SubscribersSetup,
  subscriberUnsubscribeLink,
} from "@server/subscribers/subscribers.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DEFAULT_LANGUAGE, isSiteLanguage, LANGUAGES } from "@domain/identity"
import { expectVersion7Ids } from "./ids.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/** A throwaway secret for this test only. */
const SETUP: SubscribersSetup = {
  secret: `integration-subscribers-secret-0123456789abcdef`,
  previousSecrets: [],
}
/** HTTPS, so the mails keep their `List-Unsubscribe` header. */
const BRAND = { webAppUrl: `https://app.example.com` }

/** Runs `body` on a fresh database built from schema.sql. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const connection = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...connection, max: 1 })
  const schema = `subscribers_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...connection,
    // The send log holds a session lock on one connection while it writes on another.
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

/** A sender that keeps what it is given, and refuses every address in `refuse`. */
function recordingSender(): EmailSender & { sent: EmailMessage[]; refuse: Set<string> } {
  const sender = {
    sent: [] as EmailMessage[],
    refuse: new Set<string>(),
    send(message: EmailMessage) {
      if (sender.refuse.has(String(message.to))) {
        return Promise.resolve({ ok: false as const, error: `refused ${message.to}` })
      }
      sender.sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sender.sent.length) })
    },
  }
  return sender as unknown as EmailSender & { sent: EmailMessage[]; refuse: Set<string> }
}

/** The one link in a mail's text that starts with `prefix`. */
function linkIn(mail: EmailMessage, prefix: string): URL {
  const found = mail.text!.split(/\s+/).find((word) => word.startsWith(prefix))
  if (!found) throw new Error(`no ${prefix} link in the mail`)
  return new URL(found)
}

/** Everything a console line, log callback or relay error wrote while `body` ran. */
async function captureLines(body: (log: (line: string) => void) => Promise<void>) {
  const lines: string[] = []
  const write = (...args: unknown[]) => void lines.push(args.map(String).join(` `))
  const original = { log: console.log, error: console.error, warn: console.warn }
  Object.assign(console, { log: write, error: write, warn: write })
  try {
    await body(write)
  } finally {
    Object.assign(console, original)
  }
  return lines
}

Deno.test(`a subscriber's mails are written in the language of the page they signed up on (#527)`, async (t) => {
  await withSchema(async (sql) => {
    const setup = { ...SETUP, siteUrl: `https://www.example.com` }
    const sender = recordingSender()
    const processor = createOutboxProcessor({
      sql,
      mail: { store: createPostgresAuthStore(sql), sender, brand: BRAND, log: () => {} },
      subscribers: setup,
    })

    await t.step(
      `an address that asked on an English page gets the English confirm mail`,
      async () => {
        await enqueueSubscriberMail(
          sql,
          SUBSCRIBER_CONFIRM_MAIL_JOB,
          `news`,
          `ann@example.com`,
          `en`,
        )
        await processor.drainOnce()

        expect(sender.sent.at(-1)?.subject).toBe(`Confirm your subscription to app.example.com`)
        linkIn(sender.sent.at(-1)!, `https://www.example.com/subscribe/confirm?`)
      },
    )

    await t.step(
      `a Spanish confirmation links to the Spanish page when served and the default page otherwise`,
      async () => {
        await enqueueSubscriberMail(
          sql,
          SUBSCRIBER_CONFIRM_MAIL_JOB,
          `news`,
          `eva@example.com`,
          `es`,
        )
        await processor.drainOnce()

        expect(sender.sent.at(-1)?.subject).toBe(`Confirma tu suscripción a app.example.com`)
        const prefix = isSiteLanguage(`es`) && DEFAULT_LANGUAGE !== `es` ? `/es` : ``
        linkIn(sender.sent.at(-1)!, `${setup.siteUrl}${prefix}/subscribe/confirm?`)
      },
    )

    await t.step(
      `the welcome follows the language it confirmed in, which the list keeps`,
      async () => {
        const crypto = await createListCrypto(setup, `news`)
        await sql`INSERT INTO subscribers (list_id, email, key, subscribed_at)
        VALUES ('news', 'eva@example.com', ${await crypto.subscriberKey(`eva@example.com`)}, now())`
        await rememberSubscriberLanguage(sql, `news`, `eva@example.com`, `de`)
        await enqueueSubscriberMail(
          sql,
          SUBSCRIBER_WELCOME_MAIL_JOB,
          `news`,
          `eva@example.com`,
          `de`,
        )
        await processor.drainOnce()

        expect(sender.sent.at(-1)?.subject).toBe(
          `Du hast den Newsletter von app.example.com abonniert`,
        )
        expect(await sql`SELECT language FROM subscribers WHERE email = 'eva@example.com'`)
          .toEqual([{ language: `de` }])
      },
    )
  })
})

Deno.test(`a confirm link opens a page the website serves, in every language (#2757)`, async () => {
  await withSchema(async (sql) => {
    const setup = { ...SETUP, siteUrl: `https://www.example.com` }
    const sender = recordingSender()
    const processor = createOutboxProcessor({
      sql,
      mail: { store: createPostgresAuthStore(sql), sender, brand: BRAND, log: () => {} },
      subscribers: setup,
    })
    for (const language of LANGUAGES) {
      const to = `${language.toLowerCase()}@example.com`
      await enqueueSubscriberMail(sql, SUBSCRIBER_CONFIRM_MAIL_JOB, `news`, to, language)
      await processor.drainOnce()

      const mail = sender.sent.at(-1)!
      expect(mail.to).toBe(to)
      // The words stay in the language asked for, whatever the website serves.
      expect(mail.subject).toBe(
        subscriberConfirmMail(BRAND, { to, link: setup.siteUrl, language }).subject,
      )
      const prefix = isSiteLanguage(language) && language !== DEFAULT_LANGUAGE ? `/${language}` : ``
      linkIn(mail, `${setup.siteUrl}${prefix}/subscribe/confirm?`)
    }
  })
})

Deno.test(`mail subscriptions go through the worker's queue and Postgres`, async (t) => {
  await withSchema(async (sql) => {
    const store = createPostgresSubscriberStore(sql, { listId: `news` })
    const crypto = await createListCrypto(SETUP, `news`)
    const sender = recordingSender()
    const logged: string[] = []
    const { lines: jobLines, log } = capturingLogger()
    const processor = loggingProcessor(
      sql,
      { store: createPostgresAuthStore(sql), sender, brand: BRAND, log: () => {} },
      log,
      undefined,
      { subscribers: SETUP },
    )
    const count = async (table: string) =>
      (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0].count
    const flows: FlowDeps = {
      crypto,
      store,
      links: {
        confirm: (token) => subscriberConfirmLink(BRAND.webAppUrl, `news`, token),
        unsubscribe: (token) => subscriberUnsubscribeLink(BRAND.webAppUrl, `news`, token),
      },
      sendMail: async (mail) => {
        if (mail.kind === `welcome`) {
          await enqueueSubscriberMail(sql, SUBSCRIBER_WELCOME_MAIL_JOB, `news`, mail.email)
        }
      },
      log: { error: (...args) => logged.push(args.join(` `)), warn: () => {} },
    }

    let welcome: EmailMessage
    await t.step(`the worker signs and mails a confirm link, then drops the request`, async () => {
      await enqueueSubscriberMail(sql, SUBSCRIBER_CONFIRM_MAIL_JOB, `news`, `ann@example.com`)
      expectVersion7Ids(await sql<{ id: string }[]>`SELECT id FROM subscription_requests`)

      expect((await processor.drainOnce()).published).toBe(1)

      expect(sender.sent.map((mail) => mail.to)).toEqual([`ann@example.com`])
      const link = linkIn(sender.sent[0], `${BRAND.webAppUrl}/subscribe/confirm`)
      expect(link.searchParams.get(`list`)).toBe(`news`)
      expect(await count(`subscription_requests`)).toBe(0)

      const outcome = await confirmSubscription(link.searchParams.get(`token`)!, flows)
      expect(outcome.state).toBe(`confirmed`)
      if (outcome.state === `confirmed`) await outcome.mails
      expect((await store.list()).map((row) => row.email)).toEqual([`ann@example.com`])
    })

    await t.step(
      `the welcome carries a one-click unsubscribe that removes the address`,
      async () => {
        expect((await processor.drainOnce()).published).toBe(1)

        welcome = sender.sent[1]
        expect(welcome.to).toBe(`ann@example.com`)
        const link = linkIn(welcome, `${BRAND.webAppUrl}/api/subscribers/unsubscribe`)
        expect(welcome.listUnsubscribe).toEqual({ url: link.href, oneClick: true })

        expect(await unsubscribe(link.searchParams.get(`token`)!, flows)).toEqual({ state: `done` })
        expect(await store.count()).toBe(0)
        expect(await count(`subscriber_unsubscribes`)).toBe(1)
      },
    )

    await t.step(`a welcome queued for an address that left is not sent`, async () => {
      await enqueueSubscriberMail(sql, SUBSCRIBER_WELCOME_MAIL_JOB, `news`, `ann@example.com`)

      expect((await processor.drainOnce()).published).toBe(1)

      expect(sender.sent.length).toBe(2)
      expect(await count(`subscription_requests`)).toBe(0)
    })

    await t.step(
      `a rerun of an issue mails only whom the first run missed, and an example address never`,
      async () => {
        // `.test` takes mail in tests; a domain reserved for examples is the demo's fake subscribers.
        for (const email of [`a@seed.test`, `b@seed.test`, `c@seed.test`, `fake@example.com`]) {
          await store.add({
            email,
            key: await crypto.subscriberKey(email),
            mark: await crypto.unsubscribeMark(email),
            issuedAt: Date.now(),
            at: new Date(),
          })
        }
        const issue = renderSubscriberIssue(BRAND, {
          id: `2026-10-first`,
          subject: `First issue`,
          blocks: [{ heading: `Hello` }, { paragraph: `The first issue.` }],
        })
        sender.sent.length = 0
        sender.refuse.add(`b@seed.test`)

        const lines = await captureLines(async () => {
          await queueSubscriberIssue(sql, `news`, issue)
          expectVersion7Ids(await sql<{ id: string }[]>`SELECT id FROM subscriber_issue_content`)
          expect((await processor.drainOnce()).failed).toBe(1)
          expect(sender.sent.map((mail) => mail.to)).toEqual([`a@seed.test`, `c@seed.test`])

          sender.refuse.clear()
          await queueSubscriberIssue(sql, `news`, issue)
          await processor.drainOnce()
        })

        expect(sender.sent.map((mail) => mail.to)).toEqual([
          `a@seed.test`,
          `c@seed.test`,
          `b@seed.test`,
        ])
        for (const mail of sender.sent) {
          const link = linkIn(mail, `${BRAND.webAppUrl}/api/subscribers/unsubscribe`)
          expect(mail.listUnsubscribe).toEqual({ url: link.href, oneClick: true })
        }
        const entry = await createPostgresSendLog(sql, { listId: `news` }).find(`2026-10-first`)
        expect(entry?.recipients?.length).toBe(3)
        expect(entry?.audience?.length).toBe(3)
        expect(jobLines.length).toBeGreaterThan(0)
        expect([...lines, ...logged, ...jobLines.map((line) => JSON.stringify(line))].join(`\n`))
          .not.toMatch(/[a-c]@seed\.test/)
      },
    )

    await t.step(`a request older than a day is removed by the cleanup`, async () => {
      await sql`
        INSERT INTO subscription_requests (id, list_id, email, created_at) VALUES
          (${uuidV7()}, 'news', 'old@example.com',
            now() - interval '25 hours'),
          (${uuidV7()}, 'news', 'new@example.com', now() - interval '23 hours')
      `

      expect(await removeStaleSubscriptionRequests(sql)).toBe(1)
      const left = await sql<{ email: string }[]>`SELECT email FROM subscription_requests`
      expect(left.map((row) => row.email)).toEqual([`new@example.com`])
    })

    await t.step(
      `a confirm mail that is refused keeps the request and is sent on the retry`,
      async () => {
        await sql`DELETE FROM subscription_requests`
        await sql`DELETE FROM outbox_events`
        const sentBefore = sender.sent.length
        sender.refuse.add(`bea@example.com`)
        await enqueueSubscriberMail(sql, SUBSCRIBER_CONFIRM_MAIL_JOB, `news`, `bea@example.com`)

        expect((await processor.drainOnce()).failed).toBe(1)

        expect(sender.sent.length).toBe(sentBefore)
        expect(await count(`subscription_requests`)).toBe(1)
        expect(jobLines).toContainEqual(
          expect.objectContaining({
            level: `error`,
            msg: `a ${SUBSCRIBER_CONFIRM_MAIL_JOB} mail was not sent and will be retried`,
          }),
        )

        sender.refuse.clear()
        await sql`UPDATE outbox_events SET available_at = now() WHERE processed_at IS NULL`
        expect((await processor.drainOnce()).published).toBe(1)
        expect(sender.sent.at(-1)?.to).toBe(`bea@example.com`)
        expect(await count(`subscription_requests`)).toBe(0)
      },
    )
  })
})

for (const job of [SUBSCRIBER_CONFIRM_MAIL_JOB, SUBSCRIBER_WELCOME_MAIL_JOB] as const) {
  Deno.test(`a failed ${job} enqueue rolls back the request`, async () => {
    await withSchema(async (sql) => {
      await sql`ALTER TABLE outbox_events ADD CONSTRAINT refuse_job CHECK (false) NOT VALID`
      await expect(enqueueSubscriberMail(sql, job, `news`, `ann@example.com`, `es`, {
        requestId: `req-mail`,
      })).rejects.toThrow(`refuse_job`)
      expect(await sql`SELECT id FROM subscription_requests`).toHaveLength(0)
    })
  })
}

/** Each run fits three attempts. Give the relay a reply for each attempt in order. */
async function slowIssue(
  sql: postgres.Sql,
  size: number,
  replies: (`permanent` | `temporary` | `ok`)[],
) {
  const store = createPostgresSubscriberStore(sql, { listId: `news` })
  const crypto = await createListCrypto(SETUP, `news`)
  const emails = Array.from({ length: size }, (_, i) => `s${i}@seed.test`)
  for (const email of emails) {
    await store.add({
      email,
      key: await crypto.subscriberKey(email),
      mark: await crypto.unsubscribeMark(email),
      issuedAt: Date.now(),
      at: new Date(),
    })
  }
  const attempts: string[] = []
  const lines: string[] = []
  const handler = subscriberSendIssueJob({
    sql,
    sender: {
      send(message) {
        const to = String(message.to)
        const kind = replies[attempts.length]
        attempts.push(to)
        return Promise.resolve(
          kind === `ok`
            ? { ok: true, accepted: [to], duplicates: [] }
            : { ok: false, kind, error: kind, accepted: [], rejected: [to], duplicates: [] },
        )
      },
    },
    brand: BRAND,
    setup: SETUP,
    log: (line) => lines.push(line),
    now: () => attempts.length * 15_000,
  })
  await queueSubscriberIssue(
    sql,
    `news`,
    renderSubscriberIssue(BRAND, {
      id: `refusals`,
      subject: `Refusals`,
      blocks: [{ paragraph: `Hello` }],
    }),
  )
  const jobs = () =>
    sql<{ id: string; aggregateId: string }[]>`
    SELECT id, aggregate_id FROM outbox_events
    WHERE event_kind = ${SUBSCRIBER_SEND_ISSUE_JOB} ORDER BY id
  `
  const run = async () => {
    const event = (await jobs()).at(-1)!
    await handler({
      ...event,
      eventKind: SUBSCRIBER_SEND_ISSUE_JOB,
      aggregateType: `subscriber_issue_content`,
      aggregateVersion: `1`,
      attemptCount: 1,
    })
  }
  return { run, jobs, attempts, emails, lines }
}

Deno.test(`permanent refusals let later subscribers through before temporary retries`, async () => {
  await withSchema(async (sql) => {
    const { run, jobs, attempts, emails, lines } = await slowIssue(sql, 7, [
      `permanent`,
      `permanent`,
      `permanent`,
      `temporary`,
      `permanent`,
      `permanent`,
      `ok`,
      `temporary`,
      `ok`,
    ])
    await expect(run()).resolves.toBeUndefined()
    expect(await jobs()).toHaveLength(2)
    expect(lines.at(-1)).toContain(`0 sent, 3 refused, 0 failed`)
    await run()
    expect(await jobs()).toHaveLength(3)
    expect(lines.at(-1)).toContain(`0 sent, 2 refused, 1 failed`)
    await expect(run()).rejects.toThrow(`1 mail(s) not sent`)
    expect(lines.at(-1)).toContain(`1 sent, 0 refused, 1 failed`)
    await run()
    expect(attempts.slice(0, 7).sort()).toEqual(emails)
    expect(attempts.slice(7)).toEqual([attempts[3], attempts[3]])
    expect(await jobs()).toHaveLength(3)
  })
})

Deno.test(`a delivery alongside temporary refusals queues one continuation`, async () => {
  await withSchema(async (sql) => {
    const { run, jobs, lines } = await slowIssue(sql, 4, [`temporary`, `ok`, `temporary`])
    await run()
    expect(await jobs()).toHaveLength(2)
    expect(lines.at(-1)).toContain(`1 sent, 0 refused, 2 failed`)
  })
})

Deno.test(`a final run with only permanent refusals finishes and reports them`, async () => {
  await withSchema(async (sql) => {
    const { run, jobs, attempts, lines } = await slowIssue(sql, 2, [`permanent`, `permanent`])
    await run()
    expect(lines.at(-1)).toContain(`0 sent, 2 refused, 0 failed`)
    await run()
    expect(attempts).toHaveLength(2)
    expect(await jobs()).toHaveLength(1)
  })
})

Deno.test(`a send that reaches its deadline queues the next run and mails everyone once`, async () => {
  await withSchema(async (sql) => {
    const store = createPostgresSubscriberStore(sql, { listId: `news` })
    const crypto = await createListCrypto(SETUP, `news`)
    const everyone = [1, 2, 3, 4, 5].map((n) => `s${n}@seed.test`)
    for (const email of everyone) {
      await store.add({
        email,
        key: await crypto.subscriberKey(email),
        mark: await crypto.unsubscribeMark(email),
        issuedAt: Date.now(),
        at: new Date(),
      })
    }
    // Each mail takes 15 s on the fake clock, so a run with 40 s fits three mails.
    let clock = 0
    const sender = recordingSender()
    const send = sender.send.bind(sender)
    Object.assign(sender, {
      send: (message: EmailMessage) => {
        clock += 15_000
        return send(message)
      },
    })
    const handler = subscriberSendIssueJob({
      sql,
      sender,
      brand: BRAND,
      setup: SETUP,
      log: () => {},
      now: () => clock,
    })
    await queueSubscriberIssue(
      sql,
      `news`,
      renderSubscriberIssue(BRAND, {
        id: `2026-12-long`,
        subject: `Long issue`,
        blocks: [{ paragraph: `A long send.` }],
      }),
    )
    await sql`UPDATE outbox_events SET request_id = 'req-long'`
    const rows = () =>
      sql<{ id: string; aggregateId: string; attemptCount: number; requestId: string | null }[]>`
        SELECT id, aggregate_id, attempt_count, request_id FROM outbox_events
        WHERE event_kind = ${SUBSCRIBER_SEND_ISSUE_JOB} AND processed_at IS NULL ORDER BY id
      `
    const eventOf = (row: Awaited<ReturnType<typeof rows>>[number]) => ({
      id: row.id,
      eventKind: SUBSCRIBER_SEND_ISSUE_JOB,
      aggregateType: `subscriber_issue_content`,
      aggregateId: row.aggregateId,
      aggregateVersion: `1`,
      attemptCount: 1,
    })
    const [first] = await rows()

    // A partial run returns: the worker would mark the row done, not count a failed attempt.
    await expect(handler(eventOf(first))).resolves.toBeUndefined()

    expect(sender.sent.length).toBe(3)
    const queued = (await rows()).filter((row) => row.id !== first.id)
    expect(queued.length).toBe(1)
    expect(queued[0].aggregateId).toBe(first.aggregateId)
    expect(queued[0].requestId).toBe(`req-long`)

    await handler(eventOf(queued[0]))

    expect(sender.sent.map((mail) => String(mail.to)).sort()).toEqual(everyone)
    expect((await rows()).length).toBe(2)
  })
})

Deno.test(`a send that reaches its deadline with no mail sent fails instead of queuing a run`, async () => {
  await withSchema(async (sql) => {
    const store = createPostgresSubscriberStore(sql, { listId: `news` })
    const crypto = await createListCrypto(SETUP, `news`)
    for (const n of [1, 2, 3, 4, 5]) {
      const email = `s${n}@seed.test`
      await store.add({
        email,
        key: await crypto.subscriberKey(email),
        mark: await crypto.unsubscribeMark(email),
        issuedAt: Date.now(),
        at: new Date(),
      })
    }
    // A slow relay: each refused mail takes 15 s on the fake clock.
    let clock = 0
    const sender = recordingSender()
    for (const n of [1, 2, 3, 4, 5]) sender.refuse.add(`s${n}@seed.test`)
    const send = sender.send.bind(sender)
    Object.assign(sender, {
      send: (message: EmailMessage) => {
        clock += 15_000
        return send(message)
      },
    })
    const handler = subscriberSendIssueJob({
      sql,
      sender,
      brand: BRAND,
      setup: SETUP,
      log: () => {},
      now: () => clock,
    })
    await queueSubscriberIssue(
      sql,
      `news`,
      renderSubscriberIssue(BRAND, {
        id: `2026-12-slow`,
        subject: `Slow issue`,
        blocks: [{ paragraph: `A slow relay.` }],
      }),
    )
    const pending = () =>
      sql<{ id: string; aggregateId: string }[]>`
        SELECT id, aggregate_id FROM outbox_events
        WHERE event_kind = ${SUBSCRIBER_SEND_ISSUE_JOB} AND processed_at IS NULL
      `
    const [first] = await pending()

    // The worker counts a thrown run as a failed attempt and backs off.
    await expect(handler({
      id: first.id,
      eventKind: SUBSCRIBER_SEND_ISSUE_JOB,
      aggregateType: `subscriber_issue_content`,
      aggregateId: first.aggregateId,
      aggregateVersion: `1`,
      attemptCount: 1,
    })).rejects.toThrow(`deadline reached with no mail sent`)

    expect(sender.sent.length).toBe(0)
    expect((await pending()).length).toBe(1)
  })
})

Deno.test(`the send lock taken on one connection is released on another, through a pooler`, async () => {
  await withSchema(async (sql) => {
    const one = await sql.reserve()
    const two = await sql.reserve()
    try {
      // A pooler hands each statement to any server connection, so the lock must not belong to one.
      let next = 0
      const servers = [one, two]
      const dispatch = ((strings: TemplateStringsArray, ...values: unknown[]) =>
        servers[next++ % servers.length](
          strings,
          ...(values as never[]),
        )) as unknown as postgres.Sql
      const pooled = Object.assign(dispatch, {
        reserve: () =>
          Promise.resolve(Object.assign(dispatch, { release: () => {} })),
      }) as unknown as postgres.Sql
      const log = createPostgresSendLog(pooled, { listId: `news`, lockTtlMs: 60_000 })

      const held = await log.lock(`post`)
      expect(held).toBeDefined()
      expect(await log.lock(`post`)).toBeUndefined()
      await held!.release()
      const again = await log.lock(`post`)
      expect(again).toBeDefined()
      await again!.release()
    } finally {
      one.release()
      two.release()
    }
  })
})
