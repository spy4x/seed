import type postgres from "postgres"
import type { EmailMessage, EmailTrace } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { button, paragraph, renderLetter } from "@spy4x/email/letter"
import { sendIssue, type SubscriberStore } from "@spy4x/server/subscribers"
import {
  createPostgresSendLog,
  createPostgresSubscriberStore,
} from "@spy4x/server/subscribers/postgres"
import { isSubscriberList, type SubscriberList } from "@domain/subscribers"
import { isExampleAddress } from "@spy4x/email/address"
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language,
  siteLanguage,
  sitePath,
} from "@domain/identity"
import {
  createListCrypto,
  subscriberConfirmLink,
  subscriberPagesUrl,
  type SubscribersSetup,
  subscriberUnsubscribeLink,
} from "../subscribers/subscribers.ts"
import { type MailBrand, translatorFor } from "../mail/mail.ts"
import { enqueueJob, type JobHandler, jobTrace } from "./jobs.ts"
import { JOB_RETRY } from "./job-failures.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { asPool } from "../db/as-pool.ts"

/** Mails a confirm link to an address that asked to join a list. */
export const SUBSCRIBER_CONFIRM_MAIL_JOB = `subscribers.confirm-mail`

/** Mails the welcome, with its one-click unsubscribe, after an address confirmed. */
export const SUBSCRIBER_WELCOME_MAIL_JOB = `subscribers.welcome-mail`

/** Mails one stored issue to a list. */
export const SUBSCRIBER_SEND_ISSUE_JOB = `subscribers.send-issue`

/** A request the worker never managed to handle is removed after this long. */
export const SUBSCRIPTION_REQUEST_RETENTION_HOURS = 24

/** The two jobs that mail one address, each from a `subscription_requests` row. */
export type SubscriberMailJob =
  | typeof SUBSCRIBER_CONFIRM_MAIL_JOB
  | typeof SUBSCRIBER_WELCOME_MAIL_JOB

/**
 * Queues one mail to `email` for `list`, written in `language` (`null`: the product's main
 * language). A subscribe request writes the same row and job for a listed address and a new one, so
 * neither the answer nor the writes tell which. The request and its job commit together.
 */
export async function enqueueSubscriberMail(
  sql: postgres.Sql,
  job: SubscriberMailJob,
  list: string,
  email: string,
  language: Language | null = null,
  trace?: EmailTrace,
): Promise<void> {
  const id = uuidV7()
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO subscription_requests (id, list_id, email, language)
      VALUES (${id}, ${list}, ${email}, ${isLanguage(language) ? language : null})
    `
    await enqueueJob(tx, job, id, { inMs: 0 }, trace)
  })
}

/**
 * The store of `list` behind the confirm route: `add` queues the welcome mail, in `language` and
 * with `trace`, in the transaction that adds the address, so neither is ever saved without the
 * other. An address already listed, or a replayed link, queues nothing.
 */
export function createWelcomingSubscriberStore(
  sql: postgres.Sql,
  list: string,
  language: Language | null = null,
  trace?: EmailTrace,
): SubscriberStore {
  return {
    ...createPostgresSubscriberStore(sql, { listId: list }),
    add: (input) =>
      sql.begin(async (tx) => {
        const pool = asPool(tx)
        const result = await createPostgresSubscriberStore(pool, { listId: list }).add(input)
        if (result === `added`) {
          const job = SUBSCRIBER_WELCOME_MAIL_JOB
          await enqueueSubscriberMail(pool, job, list, input.email, language, trace)
        }
        return result
      }),
  }
}

/**
 * Keeps `language` as the language of `email` on `list`: the page's the address confirmed
 * on. An address no longer on the list is left alone.
 */
export async function rememberSubscriberLanguage(
  sql: postgres.Sql,
  list: string,
  email: string,
  language: Language,
): Promise<void> {
  await sql`UPDATE subscribers SET language = ${language} WHERE list_id = ${list} AND email = ${email}`
}

/** What the subscriber jobs need. */
export interface SubscriberMailDeps {
  sql: postgres.Sql
  /** `null` when mail is off: a request is dropped, an issue is left for a later rerun. */
  sender: EmailSender | null
  brand: MailBrand
  /** `null` when subscriptions are off: the jobs drop what they find. */
  setup: SubscribersSetup | null
  /** Told what went wrong. Gets no address, token or link. */
  log: (line: string) => void
  /** The clock the send-issue job measures its deadline on; a test sets it. Default `Date.now`. */
  now?: () => number
}

interface RequestRow {
  listId: string
  email: string
  language: string | null
  createdAt: Date
}

/** A request row whose list the app still has, with the language its mail is written in. */
interface ListRequest {
  listId: SubscriberList
  email: string
  language: Language
  /** When the address asked, or, for a welcome, was added. */
  createdAt: Date
}

/**
 * The confirm mail job: signs a confirm token here, next to the send, so the API never holds one
 * and no token is stored. The mail is in the request's language. On the public website its link
 * opens that language's page, or the main language's when the website does not serve it, and the
 * address then confirms in the main language. A failed send throws, so the job is retried. Every
 * try signs the time of the request, so an unsubscribe after it voids the link of any retry.
 */
export function subscriberConfirmMailJob(deps: SubscriberMailDeps): JobHandler {
  return requestJob(deps, async (request, setup) => {
    const askedAt = () => request.createdAt.getTime()
    const crypto = await createListCrypto(setup, request.listId, askedAt)
    // The app's own confirm page has no address per language; the website's has.
    const pagesUrl = setup.siteUrl === undefined
      ? subscriberPagesUrl(setup, deps.brand.webAppUrl)
      : `${setup.siteUrl}${sitePath(siteLanguage(request.language), ``)}`
    const link = subscriberConfirmLink(
      pagesUrl,
      request.listId,
      await crypto.confirmToken(request.email),
    )
    return subscriberConfirmMail(deps.brand, {
      to: request.email,
      link,
      language: request.language,
    })
  })
}

/**
 * The welcome mail job: mails a subscriber who is still listed, with an unsubscribe link minted
 * from the stored key, in the body and as a one-click `List-Unsubscribe`. Nothing is sent to an
 * address that unsubscribed before the job ran, even one that has joined again since.
 */
export function subscriberWelcomeMailJob(deps: SubscriberMailDeps): JobHandler {
  return requestJob(deps, async (request, setup) => {
    const crypto = await createListCrypto(setup, request.listId)
    const store = createPostgresSubscriberStore(deps.sql, { listId: request.listId })
    const subscriber = await store.findByKey(await crypto.subscriberKey(request.email))
    if (!subscriber) return null
    const link = subscriberUnsubscribeLink(
      deps.brand.webAppUrl,
      request.listId,
      await crypto.unsubscribeToken(subscriber.email, subscriber.key),
    )
    return subscriberWelcomeMail(deps.brand, {
      to: subscriber.email,
      unsubscribeLink: link,
      language: request.language,
    })
  })
}

/**
 * Loads the job's request row, builds its mail, sends it and deletes the row. With mail or
 * subscriptions off, a list the app no longer has, or an unsubscribe at or after the request, the
 * row is deleted and nothing is sent. A send that did not succeed throws and keeps the row. Once
 * the mail is sent, a failing delete is only logged: the job completes, which records the delivery,
 * and {@link removeStaleSubscriptionRequests} removes the row.
 */
function requestJob(
  deps: SubscriberMailDeps,
  build: (request: ListRequest, setup: SubscribersSetup) => Promise<EmailMessage | null>,
): JobHandler {
  const { sql } = deps
  return async (event) => {
    const [request] = await sql<RequestRow[]>`
      SELECT list_id, email, language, created_at
      FROM subscription_requests WHERE id = ${event.aggregateId}
    `
    if (!request) return
    const { listId, email, createdAt } = request
    const language = isLanguage(request.language) ? request.language : DEFAULT_LANGUAGE
    let sent = false
    if (
      deps.sender && deps.setup && isSubscriberList(listId) &&
      !await leftSince(sql, deps.setup, listId, email, createdAt)
    ) {
      const message = await build({ listId, email, language, createdAt }, deps.setup)
      if (message) {
        const result = await sendable(deps.sender, deps.brand).send(message)
        if (!result.ok) {
          deps.log(`error: a ${event.eventKind} mail was not sent and will be retried`)
          throw new Error(`${event.eventKind} mail not sent`)
        }
        sent = true
      }
    }
    try {
      await sql`DELETE FROM subscription_requests WHERE id = ${event.aggregateId}`
    } catch (error) {
      if (!sent) throw error
      deps.log(`error: a ${event.eventKind} mail was sent, but its request could not be deleted`)
    }
  }
}

/**
 * Whether `email` unsubscribed from `list` at or after `since`, compared in milliseconds as the
 * library compares a confirm link with the unsubscribe mark.
 */
async function leftSince(
  sql: postgres.Sql,
  setup: SubscribersSetup,
  list: SubscriberList,
  email: string,
  since: Date,
): Promise<boolean> {
  const mark = await (await createListCrypto(setup, list)).unsubscribeMark(email)
  const [left] = await sql<{ unsubscribedAt: Date }[]>`
    SELECT unsubscribed_at FROM subscriber_unsubscribes
    WHERE list_id = ${list} AND mark = ${mark}
  `
  return left !== undefined && left.unsubscribedAt.getTime() >= since.getTime()
}

interface IssueRow {
  listId: string
  issueId: string
  subject: string
  html: string
  text: string
  language: Language | null
}

/**
 * The addresses on `list` whose language is `language`. A subscriber with no language (an old
 * one, or one whose page named none) counts as the main language's.
 */
export async function subscribersInLanguage(
  sql: postgres.Sql | postgres.TransactionSql,
  list: string,
  language: Language,
): Promise<Set<string>> {
  const rows = await sql<{ email: string }[]>`
    SELECT email FROM subscribers
    WHERE list_id = ${list} AND COALESCE(language, ${DEFAULT_LANGUAGE}) = ${language}
  `
  return new Set(rows.map((row) => row.email))
}

/** The job's lease, in milliseconds: how long a claim hides its row from other workers. */
const SEND_LEASE_MS = JOB_RETRY.leaseSeconds * 1000

/**
 * How long a send-issue run mails before it stops and queues the next run: the lease less a margin
 * of 20 seconds, so the last mail, started just before the deadline, still ends inside the lease
 * and no second worker claims the row while this one sends.
 */
const SEND_RUN_MS = SEND_LEASE_MS - 20_000

/**
 * The send-issue job: mails the stored issue to everyone on its list, or, for an issue with a
 * language, to the subscribers of that language only, except addresses on domains reserved
 * for examples (`isExampleAddress`), through `sendIssue`, which records
 * each recipient in the Postgres send log. Reruns skip deliveries and permanent refusals.
 * A run that reaches {@link SEND_RUN_MS} queues the next run at once if it recorded any new
 * deliveries or permanent refusals. Otherwise it throws so the worker backs off.
 * Throws when a finished pass has retryable failures or another run holds the send lock
 * (which frees after one lease if its holder died), so the job is retried; the issue row stays for
 * that rerun.
 */
export function subscriberSendIssueJob(deps: SubscriberMailDeps): JobHandler {
  const { sql } = deps
  const now = deps.now ?? Date.now
  return async (event) => {
    const deadline = now() + SEND_RUN_MS
    const [issue] = await sql<IssueRow[]>`
      SELECT list_id, issue_id, subject, html, text, language
      FROM subscriber_issue_content WHERE id = ${event.aggregateId}
    `
    if (!issue) return
    if (!deps.sender || !deps.setup || !isSubscriberList(issue.listId)) {
      deps.log(`warning: issue ${issue.issueId} not sent: mail or subscriptions are off`)
      return
    }
    const crypto = await createListCrypto(deps.setup, issue.listId)
    const store = createPostgresSubscriberStore(sql, { listId: issue.listId })
    // An address on a domain reserved for examples takes no mail: the demo's fake subscribers.
    const everyone = (await store.list()).filter((subscriber) =>
      !isExampleAddress(subscriber.email)
    )
    const readers = issue.language === null
      ? null
      : await subscribersInLanguage(sql, issue.listId, issue.language)
    const result = await sendIssue({
      issue: issue.issueId,
      subject: issue.subject,
      letter: { html: issue.html, text: issue.text },
      subscribers: readers === null
        ? everyone
        : everyone.filter((subscriber) => readers.has(subscriber.email)),
      crypto,
      unsubscribeLink: (token) =>
        subscriberUnsubscribeLink(deps.brand.webAppUrl, issue.listId, token),
      sender: sendable(deps.sender, deps.brand),
      log: { info: () => {}, error: (...args) => deps.log(`error: ${args.join(` `)}`) },
      deadline,
      now,
    }, createPostgresSendLog(sql, { listId: issue.listId, lockTtlMs: SEND_LEASE_MS }))
    if (result.status === `partial`) {
      const refused = result.refused ?? 0
      deps.log(
        `Issue ${issue.issueId}: deadline reached, ${result.sent} sent, ${refused} refused, ${result.failed} failed, ${result.skipped} skipped, ${result.remaining} remaining`,
      )
      if (result.sent === 0 && refused === 0) {
        throw new Error(
          `issue ${issue.issueId}: deadline reached with no mail sent, ${result.failed} failed`,
        )
      }
      await enqueueJob(
        sql,
        SUBSCRIBER_SEND_ISSUE_JOB,
        event.aggregateId,
        { inMs: 0 },
        await jobTrace(sql, event.id),
      )
      return
    }
    if (result.status === `sent`) {
      const refused = result.refused ?? 0
      deps.log(
        `Issue ${issue.issueId}: ${result.sent} sent, ${refused} refused, ${result.failed} failed, ${result.skipped} skipped`,
      )
      if (result.failed > 0) {
        throw new Error(`issue ${issue.issueId}: ${result.failed} mail(s) not sent`)
      }
      return
    }
    if (result.status === `in-progress`) {
      throw new Error(`issue ${issue.issueId}: another run is sending it`)
    }
    deps.log(`Issue ${issue.issueId}: ${result.status}, nothing sent`)
  }
}

/**
 * `List-Unsubscribe` takes only an `https:` link, and a development stack serves plain HTTP. There
 * the header is left off, so the mail still goes out (to `dev_mail`) with its link in the body.
 * Production always serves HTTPS and keeps the header.
 */
function sendable(sender: EmailSender, brand: MailBrand): EmailSender {
  if (brand.webAppUrl.startsWith(`https:`)) return sender
  return {
    send: ({ listUnsubscribe: _dropped, ...message }) => sender.send(message),
  }
}

/**
 * Deletes requests older than {@link SUBSCRIPTION_REQUEST_RETENTION_HOURS}: ones whose job gave up
 * after its last retry, or sent the mail and could not delete the row. Returns how many.
 */
export async function removeStaleSubscriptionRequests(sql: postgres.Sql): Promise<number> {
  const removed = await sql`
    DELETE FROM subscription_requests
    WHERE created_at < now() - make_interval(hours => ${SUBSCRIPTION_REQUEST_RETENTION_HOURS})
  `
  return removed.count
}

/** The double opt-in mail, in `language`. */
export function subscriberConfirmMail(
  brand: MailBrand,
  { to, link, language }: { to: string; link: string; language: Language },
): EmailMessage {
  const host = new URL(brand.webAppUrl).host
  const t = translatorFor(language)
  const letter = renderLetter({
    blocks: [
      paragraph(t.t(`SubscriberConfirmMail.asked`, { host })),
      paragraph(t.t(`SubscriberConfirmMail.within`)),
      button(link, t.t(`SubscriberConfirmMail.button`)),
    ],
    footer: { reason: t.t(`SubscriberConfirmMail.ignore`) },
  })
  return { to, subject: t.t(`SubscriberConfirmMail.subject`, { host }), ...letter }
}

/**
 * The mail a new subscriber gets, in `language`, with the one-click unsubscribe every list mail
 * carries.
 */
export function subscriberWelcomeMail(
  brand: MailBrand,
  { to, unsubscribeLink, language }: { to: string; unsubscribeLink: string; language: Language },
): EmailMessage {
  const host = new URL(brand.webAppUrl).host
  const t = translatorFor(language)
  const letter = renderLetter({
    blocks: [paragraph(t.t(`SubscriberWelcomeMail.subscribed`, { host }))],
    footer: {
      reason: t.t(`SubscriberWelcomeMail.reason`, { host }),
      unsubscribeLink,
      unsubscribeLabel: t.t(`SubscriberWelcomeMail.unsubscribe`),
    },
  })
  return {
    to,
    subject: t.t(`SubscriberWelcomeMail.subject`, { host }),
    ...letter,
    listUnsubscribe: { url: unsubscribeLink, oneClick: true },
  }
}
