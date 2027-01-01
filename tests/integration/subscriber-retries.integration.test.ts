/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailTrace } from "@spy4x/email/message"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { confirmSubscription, type FlowDeps, unsubscribe } from "@spy4x/server/subscribers"
import {
  createWelcomingSubscriberStore,
  enqueueSubscriberMail,
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
  type SubscriberMailJob,
} from "@server/jobs/subscriber-mail.ts"
import {
  createListCrypto,
  subscriberConfirmLink,
  subscriberUnsubscribeLink,
} from "@server/subscribers/subscribers.ts"
import type { Language } from "@domain/identity"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import { BRAND, linkIn, recordingSender, SETUP, withSchema } from "./subscriber-fixtures.ts"

const ANN = `ann@example.com`

/** The `news` list of one fresh database, with the worker over it and a reader's two links. */
async function news(sql: postgres.Sql, sender = recordingSender()) {
  const crypto = await createListCrypto(SETUP, `news`)
  const { lines, log } = capturingLogger()
  const processor = loggingProcessor(
    sql,
    {
      store: createPostgresAuthStore(sql),
      sender: sender as EmailSender,
      brand: BRAND,
      log: () => {},
    },
    log,
    undefined,
    { subscribers: SETUP },
  )
  const flows = (language: Language | null = null, trace?: EmailTrace): FlowDeps => ({
    crypto,
    store: createWelcomingSubscriberStore(sql, `news`, language, trace),
    links: {
      confirm: (token) => subscriberConfirmLink(BRAND.webAppUrl, `news`, token),
      unsubscribe: (token) => subscriberUnsubscribeLink(BRAND.webAppUrl, `news`, token),
    },
    sendMail: () => Promise.resolve(),
    log: { error: () => {}, warn: () => {} },
  })
  const confirm = async (token: string) => (await confirmSubscription(token, flows())).state
  const leave = async () => {
    const token = await crypto.unsubscribeToken(ANN, await crypto.subscriberKey(ANN))
    expect(await unsubscribe(token, flows())).toEqual({ state: `done` })
  }
  const ask = (job: SubscriberMailJob = SUBSCRIBER_CONFIRM_MAIL_JOB) =>
    enqueueSubscriberMail(sql, job, `news`, ANN)
  /** Makes every waiting job due, then runs what is due. */
  const retry = async () => {
    await sql`UPDATE outbox_events SET available_at = now() WHERE processed_at IS NULL`
    return await processor.drainOnce()
  }
  const tokenIn = (index: number) =>
    linkIn(sender.sent[index], `${BRAND.webAppUrl}/subscribe/confirm`).searchParams.get(`token`)!
  return { sender, crypto, processor, lines, flows, confirm, leave, ask, retry, tokenIn }
}

async function counts(sql: postgres.Sql) {
  const [row] = await sql`
    SELECT
      (SELECT count(*)::int FROM subscribers) AS subscribers,
      (SELECT count(*)::int FROM subscription_requests) AS requests,
      (SELECT count(*)::int FROM outbox_events WHERE processed_at IS NULL) AS jobs
  `
  return { subscribers: row.subscribers, requests: row.requests, jobs: row.jobs }
}

Deno.test(`a confirm whose welcome cannot be queued adds nobody, and the link then works`, async () => {
  await withSchema(async (sql) => {
    const { crypto, confirm } = await news(sql)
    const token = await crypto.confirmToken(ANN)
    await sql`ALTER TABLE outbox_events ADD CONSTRAINT refuse_job CHECK (false) NOT VALID`

    expect(await confirm(token)).toBe(`error`)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 0, jobs: 0 })

    await sql`ALTER TABLE outbox_events DROP CONSTRAINT refuse_job`
    expect(await confirm(token)).toBe(`confirmed`)
    expect(await counts(sql)).toEqual({ subscribers: 1, requests: 1, jobs: 1 })

    expect(await confirm(token)).toBe(`confirmed`)
    expect(await counts(sql)).toEqual({ subscribers: 1, requests: 1, jobs: 1 })
  })
})

Deno.test(`two confirms of one link at once queue one welcome, and none after the reader left`, async () => {
  await withSchema(async (sql) => {
    const { crypto, confirm, leave } = await news(sql)
    const token = await crypto.confirmToken(ANN)

    expect(await Promise.all([confirm(token), confirm(token)])).toEqual([`confirmed`, `confirmed`])
    expect(await counts(sql)).toEqual({ subscribers: 1, requests: 1, jobs: 1 })

    await leave()
    expect(await confirm(token)).toBe(`invalid`)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 1, jobs: 1 })
  })
})

Deno.test(`a retried confirm mail is not sent to a reader who left, and a new sign-up is`, async () => {
  await withSchema(async (sql) => {
    const { sender, processor, confirm, leave, ask, retry, tokenIn } = await news(sql)
    sender.refuse.add(ANN)
    await ask()
    expect((await processor.drainOnce()).failed).toBe(1)
    sender.refuse.clear()
    await ask()
    expect((await processor.drainOnce()).published).toBe(1)
    expect(await confirm(tokenIn(0))).toBe(`confirmed`)
    expect((await processor.drainOnce()).published).toBe(1)
    await leave()

    expect((await retry()).published).toBe(1)

    expect(sender.sent).toHaveLength(2)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 0, jobs: 0 })

    // A request made in the unsubscribe's own millisecond counts as older than it.
    await sql`UPDATE subscriber_unsubscribes SET unsubscribed_at = now() - interval '1 second'`

    await ask()
    expect((await processor.drainOnce()).published).toBe(1)
    expect(sender.sent).toHaveLength(3)
    expect(await confirm(tokenIn(2))).toBe(`confirmed`)
  })
})

Deno.test(`a retried confirm mail signs the time of its request`, async () => {
  await withSchema(async (sql) => {
    const { sender, crypto, processor, ask, retry, tokenIn } = await news(sql)
    sender.refuse.add(ANN)
    await ask()
    await sql`UPDATE subscription_requests SET created_at = now() - interval '2 hours'`
    const [{ createdAt }] = await sql<{ createdAt: Date }[]>`
      SELECT created_at FROM subscription_requests
    `
    expect((await processor.drainOnce()).failed).toBe(1)
    sender.refuse.clear()

    expect((await retry()).published).toBe(1)

    expect(await crypto.verifyConfirmToken(tokenIn(0))).toEqual({
      ok: true,
      email: ANN,
      issuedAt: createdAt.getTime(),
    })
  })
})

Deno.test(`a welcome from an earlier membership is not sent after a new one`, async () => {
  await withSchema(async (sql) => {
    const { sender, crypto, processor, confirm, leave, retry } = await news(sql)
    sender.refuse.add(ANN)
    expect(await confirm(await crypto.confirmToken(ANN))).toBe(`confirmed`)
    expect((await processor.drainOnce()).failed).toBe(1)
    await sql`UPDATE subscription_requests SET created_at = now() - interval '1 minute'`
    await leave()
    sender.refuse.clear()
    // A token signed in the unsubscribe's own millisecond counts as a replay.
    await sql`UPDATE subscriber_unsubscribes SET unsubscribed_at = now() - interval '1 second'`
    expect(await confirm(await crypto.confirmToken(ANN))).toBe(`confirmed`)

    expect((await retry()).published).toBe(2)

    expect(sender.sent).toHaveLength(1)
    expect(await counts(sql)).toEqual({ subscribers: 1, requests: 0, jobs: 0 })
  })
})

/** Makes every delete of a request row fail. */
async function refuseDeletes(sql: postgres.Sql): Promise<void> {
  await sql`
    CREATE FUNCTION refuse_delete() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'refused delete'; END $$
  `
  await sql`
    CREATE TRIGGER refuse_delete BEFORE DELETE ON subscription_requests
    FOR EACH ROW EXECUTE FUNCTION refuse_delete()
  `
}

Deno.test(`a sent mail is not sent again when its request cannot be deleted`, async () => {
  await withSchema(async (sql) => {
    const { sender, processor, lines, ask, retry } = await news(sql)
    await refuseDeletes(sql)
    await ask()

    expect((await processor.drainOnce()).published).toBe(1)
    await retry()

    expect(sender.sent).toHaveLength(1)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 1, jobs: 0 })
    const text = JSON.stringify(lines)
    expect(text).toContain(`was sent, but its request could not be deleted`)
    expect(text).not.toContain(ANN)

    // Nothing was sent for a welcome to an unlisted address, so its failed delete is retried.
    await ask(SUBSCRIBER_WELCOME_MAIL_JOB)
    expect((await processor.drainOnce()).failed).toBe(1)
    expect(sender.sent).toHaveLength(1)
  })
})

Deno.test(`a mail whose send fails after the relay took it is kept and sent again`, async () => {
  await withSchema(async (sql) => {
    const sender = recordingSender()
    const take = sender.send
    let lost = true
    sender.send = async (message) => {
      const result = await take(message)
      if (lost) {
        lost = false
        throw new Error(`connection lost`)
      }
      return result
    }
    const { processor, ask, retry } = await news(sql, sender)
    await ask()

    expect((await processor.drainOnce()).failed).toBe(1)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 1, jobs: 1 })

    expect((await retry()).published).toBe(1)
    expect(sender.sent).toHaveLength(2)
    expect(await counts(sql)).toEqual({ subscribers: 0, requests: 0, jobs: 0 })
  })
})

Deno.test(`the welcome is queued in the confirm's language with its request's trace`, async () => {
  await withSchema(async (sql) => {
    const { crypto, flows } = await news(sql)
    const trace = { requestId: uuidV7(), ip: `192.0.2.44` }

    await confirmSubscription(await crypto.confirmToken(ANN), flows(`es`, trace))

    const rows = await sql`
      SELECT r.language, o.event_kind, o.request_id, o.client_ip
      FROM subscription_requests r JOIN outbox_events o ON o.aggregate_id = r.id
    `
    expect([...rows]).toEqual([{
      language: `es`,
      eventKind: SUBSCRIBER_WELCOME_MAIL_JOB,
      requestId: trace.requestId,
      clientIp: trace.ip,
    }])
  })
})
