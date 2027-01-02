import type postgres from "postgres"
import type { EmailSender } from "@spy4x/email/sender"
import {
  accessEndsAt,
  BillingNoticeKind,
  billingNoticeKindOf,
  BillingStatus,
  effectivePlanId,
  FREE_PLAN_ID,
  giftIsActive,
  graceEndsAt,
  isEnding,
  personalPlanId,
  type Plan,
  type Product,
  type StoredPersonalSubscription,
} from "@domain/billing"
import { closeExpiredGifts, queueGiftEndingMails } from "../billing/billing-gifts.ts"
import { ownsCovering } from "../billing/owned-plans.ts"
import { trialNoticeAt } from "../billing/billing-notices.ts"
import { giftEndingMail } from "../mail/gift-ending-mail.ts"
import { PostgresBillingRepository } from "../billing/postgres-billing-repository.ts"
import { billingNoticeMail, type MailBrand } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import type { JobHandler } from "./jobs.ts"

/** What a billing notice mail job needs. */
export interface BillingNoticeMailDeps {
  sql: postgres.Sql
  /** `null` when mail is off: nothing is sent. */
  sender: EmailSender | null
  brand: MailBrand
  /** Told when a send fails or the owner has no address; gets no address. */
  log: (line: string) => void
  /** The current time; tests pass a fixed one. */
  now?: () => Date
  /** `BILLING_GRACE_DAYS`: how long a failed payment keeps the plan. Unset: no grace. */
  graceDays?: number
  /** `BILLING_TRIAL_REQUIRES_CARD`: whether a trial was started with a card. Unset: it was. */
  trialRequiresCard?: boolean
  /** The plan catalog that names the subscription's plan, `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
  /** The products that say what a group bought, `PRODUCTS` unless a test passes its own. */
  products?: readonly Product[]
}

interface OwnerRow extends postgres.Row {
  name: string
  email: string | null
  userId: number
  handedOver: boolean
}

/** What a personal billing notice mail job needs. */
export type PersonalBillingNoticeMailDeps = Omit<BillingNoticeMailDeps, "products">

interface PersonMailRow extends postgres.Row {
  userId: number
  email: string | null
}

interface PersonalSubscriptionRow extends StoredPersonalSubscription {
  userId: number
}

/** The person a personal billing mail goes to, with their first proven address, or `null`. */
async function readMailPerson(
  sql: postgres.Sql,
  userId: number,
): Promise<PersonMailRow | null> {
  const [person] = await sql<PersonMailRow[]>`
    SELECT users.id AS "userId", (
      SELECT auth_keys.proven_email FROM auth_keys
      WHERE auth_keys.user_id = users.id AND auth_keys.proven_email IS NOT NULL
      ORDER BY auth_keys.id
      LIMIT 1
    ) AS email
    FROM users
    WHERE users.id = ${userId} AND users.deleted_at IS NULL
  `
  return person ?? null
}

/**
 * The group's name and the owner a billing mail goes to, with their first proven address, or
 * `null` when the group is gone or in the trash. With `payer`, the owner who pays: after a transfer
 * of ownership, the previous owner while their subscription runs out. Without it, the owner now.
 */
async function readMailOwner(
  sql: postgres.Sql,
  groupId: string,
  payer: boolean,
): Promise<OwnerRow | null> {
  const [owner] = await sql<OwnerRow[]>`
    WITH payer AS (
      SELECT groups.name, handed.provider_customer_id IS NOT NULL AS handed_over,
        CASE WHEN ${payer}::boolean AND handed.provider_customer_id IS NOT NULL
          THEN handed.previous_owner_user_id ELSE groups.owner_user_id END AS user_id
      FROM groups
      LEFT JOIN subscriptions ON subscriptions.group_id = groups.id
      LEFT JOIN billing_handed_over_customers AS handed
        ON handed.provider_customer_id = subscriptions.provider_customer_id
      WHERE groups.id = ${groupId} AND groups.deleted_at IS NULL
    )
    SELECT payer.name, payer.user_id AS "userId", payer.handed_over AS "handedOver", (
      SELECT auth_keys.proven_email FROM auth_keys
      WHERE auth_keys.user_id = payer.user_id AND auth_keys.proven_email IS NOT NULL
      ORDER BY auth_keys.id
      LIMIT 1
    ) AS email
    FROM payer
  `
  return owner ?? null
}

/**
 * Mails one notice of `kind` to the owner who pays for the group the job names (after a transfer of
 * ownership, the previous owner while their subscription runs out), when that notice is still in
 * force as the job runs: a trial that was converted, a payment that went through or a cancellation
 * that was undone sends nothing, and so does any notice while the group has an active gift or owns
 * its plan. A
 * trial's notice is sent only by the job queued for the trial's current end, so a trial whose end
 * moved is told once. The owner's first proven address gets it.
 * A failed send throws, so the job is retried.
 *
 * The notice is judged at the job's run time, or later when it runs late, so a worker whose clock
 * is a little behind the database's still sends it.
 */
export function billingNoticeMailJob(
  kind: BillingNoticeKind,
  {
    sql,
    sender,
    brand,
    log,
    now = () => new Date(),
    graceDays = 0,
    trialRequiresCard = true,
    plans,
    products,
  }: BillingNoticeMailDeps,
): JobHandler {
  const billing = new PostgresBillingRepository(sql)
  return async (event) => {
    if (!sender) return
    const groupId = event.aggregateId
    const runAt = Number(event.aggregateVersion)
    // Serialize a skipped reminder with resumption. If we win, the webhook can reuse the date.
    // If it wins, this job sees the resumed trial. Release the lock before sending any mail.
    const subscription = await sql.begin(async (tx) => {
      const current = await billing.get(groupId, tx)
      if (kind !== BillingNoticeKind.TrialEnding) {
        // A later change may have cancelled this job after the worker claimed it.
        const [pending] = await tx`
          SELECT 1 FROM outbox_events WHERE id = ${event.id} AND processed_at IS NULL
        `
        return pending ? current : null
      }
      if (
        current?.status === BillingStatus.Trialing && isEnding(current) &&
        current.trialEnd && trialNoticeAt(current.trialEnd).getTime() === runAt
      ) {
        await tx`DELETE FROM outbox_events WHERE id = ${event.id} AND processed_at IS NULL`
        return null
      }
      return current
    })
    const judgedAt = new Date(Math.max(now().getTime(), runAt))
    if (!inForce(kind, subscription, judgedAt, runAt)) return
    // A gift keeps the plan whatever the subscription does, so a notice that the plan ends, or is
    // kept until a date, would be untrue while it is active.
    if (giftIsActive(await billing.giftOf(groupId), judgedAt)) return
    // An owned plan never renews, lapses or needs a card.
    if (await ownsCovering(sql, groupId, subscription.planId, plans, products)) return
    // The owner who pays: after a transfer of ownership the old owner's subscription stays
    // theirs until it ends, so its notices go to them and never to the new owner.
    const owner = await readMailOwner(sql, groupId, true)
    if (!owner) return
    if (!owner.email) {
      log("warn: a billing notice was not sent: the group's owner has no proven address")
      return
    }
    const result = await sender.send(billingNoticeMail(brand, {
      to: owner.email,
      kind,
      groupName: owner.name,
      planId: subscription.planId,
      at: noticeDate(subscription, runAt),
      link: kind === BillingNoticeKind.PlanEnding && owner.handedOver
        ? null
        : new URL(`/groups/${encodeURIComponent(groupId)}/billing`, brand.webAppUrl).href,
      planKeptUntil: planKeptUntil(
        subscription,
        graceDays,
        effectivePlanId(subscription, judgedAt, graceDays, plans) !== FREE_PLAN_ID,
      ),
      trialHasCard: trialRequiresCard,
      reader: await readMailReader(sql, owner.userId),
      plans,
    }))
    if (!result.ok) {
      log("error: a billing notice mail was not sent and will be retried")
      throw new Error("billing notice mail not sent")
    }
  }
}

/**
 * Mails one personal notice of `kind` to the person holding the subscription `event.aggregateId`,
 * when that notice is still in force as the job runs. Uses the person's first proven address and
 * saved mail settings, and links to `/profile`. A skipped trial reminder deletes its pending outbox
 * row under `FOR UPDATE` so resumption can re-insert that date. A failed send throws for retry.
 */
export function personalBillingNoticeMailJob(
  kind: BillingNoticeKind,
  {
    sql,
    sender,
    brand,
    log,
    now = () => new Date(),
    graceDays = 0,
    trialRequiresCard = true,
    plans,
  }: PersonalBillingNoticeMailDeps,
): JobHandler {
  return async (event) => {
    if (!sender) return
    const subscriptionId = event.aggregateId
    const runAt = Number(event.aggregateVersion)
    const subscription = await sql.begin(async (tx) => {
      const [row] = await tx<PersonalSubscriptionRow[]>`
        SELECT
          user_id,
          provider_subscription_id,
          plan_id,
          status,
          current_period_end,
          cancel_at_period_end,
          cancel_at,
          past_due_since,
          trial_end,
          quantity,
          billing_period AS period,
          ever_active
        FROM user_subscriptions
        WHERE id = ${subscriptionId}
        FOR UPDATE
      `
      const current = row ?? null
      if (kind !== BillingNoticeKind.TrialEnding) {
        const [pending] = await tx`
          SELECT 1 FROM outbox_events WHERE id = ${event.id} AND processed_at IS NULL
        `
        return pending ? current : null
      }
      if (
        current?.status === BillingStatus.Trialing && isEnding(current) &&
        current.trialEnd && trialNoticeAt(current.trialEnd).getTime() === runAt
      ) {
        await tx`DELETE FROM outbox_events WHERE id = ${event.id} AND processed_at IS NULL`
        return null
      }
      return current
    })
    const judgedAt = new Date(Math.max(now().getTime(), runAt))
    if (!inForce(kind, subscription, judgedAt, runAt)) return
    const person = await readMailPerson(sql, subscription.userId)
    if (!person) return
    if (!person.email) {
      log("warn: a personal billing notice was not sent: the person has no proven address")
      return
    }
    const result = await sender.send(billingNoticeMail(brand, {
      to: person.email,
      kind,
      groupName: null,
      planId: subscription.planId,
      at: noticeDate(subscription, runAt),
      link: new URL(`/profile`, brand.webAppUrl).href,
      planKeptUntil: planKeptUntil(
        subscription,
        graceDays,
        personalPlanId(subscription, judgedAt, graceDays, plans) !== null,
      ),
      trialHasCard: trialRequiresCard,
      reader: await readMailReader(sql, person.userId),
      plans,
    }))
    if (!result.ok) {
      log("error: a personal billing notice mail was not sent and will be retried")
      throw new Error("personal billing notice mail not sent")
    }
  }
}

/** What the gift ending mail job needs. */
export interface GiftEndingMailDeps
  extends Pick<BillingNoticeMailDeps, "sql" | "sender" | "brand" | "log" | "now" | "products"> {
  /** The plan catalog that names the gift's plan, `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
}

/**
 * Mails the group's owner now, at their first proven address, that the group's gift ends on the
 * date the job names (its version, set by `queueGiftEndingMails`). Sends nothing when that gift no
 * longer gives its plan or now ends on another date, when the group owns that plan, or when the
 * group is gone or in the trash. A failed send throws, so the job is retried.
 */
export function giftEndingMailJob(
  { sql, sender, brand, log, now = () => new Date(), plans, products }: GiftEndingMailDeps,
): JobHandler {
  const billing = new PostgresBillingRepository(sql)
  return async (event) => {
    if (!sender) return
    const groupId = event.aggregateId
    const endsAt = Number(event.aggregateVersion)
    const gift = await billing.giftOf(groupId)
    if (!giftIsActive(gift, now()) || gift.endsAt?.getTime() !== endsAt) return
    if (await ownsCovering(sql, groupId, gift.planId, plans, products)) return
    const owner = await readMailOwner(sql, groupId, false)
    if (!owner) return
    if (!owner.email) {
      log("warn: a gift ending mail was not sent: the group's owner has no proven address")
      return
    }
    const result = await sender.send(giftEndingMail(brand, {
      to: owner.email,
      groupName: owner.name,
      planId: gift.planId,
      endsAt: gift.endsAt,
      link: new URL(`/groups/${encodeURIComponent(groupId)}/billing`, brand.webAppUrl).href,
      reader: await readMailReader(sql, owner.userId),
      plans,
    }))
    if (!result.ok) {
      log("error: a gift ending mail was not sent and will be retried")
      throw new Error("gift ending mail not sent")
    }
  }
}

/**
 * The daily gift endings job: closes every gift past its end date with its audit row, then queues
 * the mail for every gift that ends within a week. Each step marks the gift, so a rerun does
 * nothing twice.
 */
export function giftEndingsJob(
  { sql, now = () => new Date() }: { sql: postgres.Sql; now?: () => Date },
): JobHandler {
  return async () => {
    const at = now()
    await sql.begin((tx) => closeExpiredGifts(tx, at))
    await queueGiftEndingMails(sql, at)
  }
}

function noticeDate(subscription: StoredPersonalSubscription, runAt: number): Date {
  return !subscription.cancelAtPeriodEnd && subscription.cancelAt !== null
    ? subscription.cancelAt
    : accessEndsAt(subscription) ?? new Date(runAt)
}

/**
 * Until when a past-due subscription keeps its plan: the end of its grace, or the end of a
 * cancelled period when that comes first. `null` when the subscription is not on a paid plan.
 */
function planKeptUntil(
  subscription: StoredPersonalSubscription,
  graceDays: number,
  isPaid: boolean,
): Date | null {
  if (!isPaid) return null
  const ends = [graceEndsAt(subscription, graceDays), accessEndsAt(subscription)]
    .filter((date): date is Date => date !== null)
  return ends.length === 0 ? null : new Date(Math.min(...ends.map((date) => date.getTime())))
}

function inForce<S extends StoredPersonalSubscription>(
  kind: BillingNoticeKind,
  subscription: S | null,
  at: Date,
  runAt: number,
): subscription is S {
  if (billingNoticeKindOf(subscription, at) !== kind) return false
  if (kind !== BillingNoticeKind.TrialEnding) return true
  const trialEnd = subscription?.trialEnd ?? null
  return trialEnd !== null && trialNoticeAt(trialEnd).getTime() === runAt
}
