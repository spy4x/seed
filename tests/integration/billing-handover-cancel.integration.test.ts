/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { BillingProvider, CancelAtPeriodEndRequest } from "@spy4x/billing"
import { BillingStatus } from "@domain/billing"
import { handOverBilling } from "@server/billing/handover.ts"
import { HANDOVER_CANCEL_JOB, queueHandoverCancel } from "@server/billing/handover-cancel.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { team, withSchema } from "./group-team.ts"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"

/**
 * The cancel a transfer of ownership queues for the previous owner's subscription, against
 * a real Postgres built from schema.sql: what `handOverBilling` queues, and what the worker's job
 * asks the provider. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

/** Gives the group a subscription billed to `customerId`, renewing unless told otherwise. */
async function subscribe(
  sql: postgres.Sql,
  groupId: string,
  input: { status?: BillingStatus; cancelAtPeriodEnd?: boolean; customerId?: string } = {},
): Promise<void> {
  await sql`
    INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
      cancel_at_period_end, provider_event_at, provider_event_rank, provider_customer_id)
    VALUES (${groupId}, ${`sub_${groupId}`}, 'pro', ${input.status ?? BillingStatus.Active},
      ${input.cancelAtPeriodEnd ?? false}, now(), 1, ${input.customerId ?? `cus_${groupId}`})
  `
}

/** A group of its own, owned by a fresh team's owner. */
async function newGroup(sql: postgres.Sql): Promise<string> {
  return (await team(sql)).groupId
}

async function handOver(sql: postgres.Sql, groupId: string): Promise<void> {
  await sql.begin((tx) => handOverBilling(tx, groupId))
}

/** The group's queued cancels, done or not. */
async function cancelJobs(sql: postgres.Sql, groupId: string) {
  return await sql<{ id: string; attemptCount: number; processed: boolean }[]>`
    SELECT id, attempt_count, processed_at IS NOT NULL AS processed FROM outbox_events
    WHERE event_kind = ${HANDOVER_CANCEL_JOB} AND aggregate_id = ${groupId}
  `
}

async function handedOverCustomers(sql: postgres.Sql, groupId: string): Promise<string[]> {
  return (await sql<{ providerCustomerId: string }[]>`
    SELECT provider_customer_id FROM billing_handed_over_customers WHERE group_id = ${groupId}
  `).map((row) => row.providerCustomerId)
}

Deno.test("a transfer queues the cancel for every subscription that has not ended", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "a group with no subscription queues none, and its customer is handed over",
      async () => {
        const groupId = await newGroup(sql)
        await sql`
        INSERT INTO billing_customers (group_id, provider_customer_id) VALUES (${groupId}, 'cus_a')
      `

        await handOver(sql, groupId)

        expect(await cancelJobs(sql, groupId)).toEqual([])
        expect(await handedOverCustomers(sql, groupId)).toEqual([`cus_a`])
      },
    )

    await t.step("a subscription that has ended queues none", async () => {
      const groupId = await newGroup(sql)
      await subscribe(sql, groupId, { status: BillingStatus.Canceled })

      await handOver(sql, groupId)

      expect(await cancelJobs(sql, groupId)).toEqual([])
      expect(await handedOverCustomers(sql, groupId)).toEqual([`cus_${groupId}`])
    })

    await t.step(
      "a subscription stored as ending with its period queues the cancel too",
      async () => {
        const groupId = await newGroup(sql)
        await subscribe(sql, groupId, { cancelAtPeriodEnd: true })

        await handOver(sql, groupId)

        expect(await cancelJobs(sql, groupId)).toHaveLength(1)
      },
    )

    await t.step("a renewing subscription is transferred and its cancel queued", async () => {
      const { repository, groupId, owner, admin } = await team(sql)
      await subscribe(sql, groupId)

      expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)

      const [group] = await sql<{ ownerUserId: number }[]>`
        SELECT owner_user_id FROM groups WHERE id = ${groupId}
      `
      expect(group.ownerUserId).toBe(admin)
      expect(await cancelJobs(sql, groupId)).toHaveLength(1)
      expect(await handedOverCustomers(sql, groupId)).toEqual([`cus_${groupId}`])
    })

    await t.step("a transfer that rolls back leaves no cancel", async () => {
      const groupId = await newGroup(sql)
      await subscribe(sql, groupId)

      await expect(sql.begin(async (tx) => {
        await handOverBilling(tx, groupId)
        throw new Error(`the transfer failed after the handover`)
      })).rejects.toThrow(`the transfer failed after the handover`)

      expect(await cancelJobs(sql, groupId)).toEqual([])
      expect(await handedOverCustomers(sql, groupId)).toEqual([])
    })

    await t.step("two transfers in one millisecond queue one cancel", async () => {
      const groupId = await newGroup(sql)
      const at = new Date()

      await sql.begin(async (tx) => {
        await queueHandoverCancel(tx, groupId, at)
        await queueHandoverCancel(tx, groupId, at)
      })

      expect(await cancelJobs(sql, groupId)).toHaveLength(1)
    })
  })
})

/**
 * A provider that records every cancel it is asked for, answering a new key with `answers` in turn.
 * A repeated key gets its first answer again, a 500 included, as Stripe does for at least 24 hours.
 */
function cancelProvider(answers: boolean[] = []) {
  const calls: CancelAtPeriodEndRequest[] = []
  const stored = new Map<string, unknown>()
  const provider = {
    setCancelAtPeriodEnd(request: CancelAtPeriodEndRequest) {
      calls.push(request)
      if (!stored.has(request.idempotencyKey)) {
        stored.set(
          request.idempotencyKey,
          answers.shift() === false
            ? { ok: false, error: { code: `provider_error`, message: `Try later`, status: 500 } }
            : { ok: true, value: { id: request.subscriptionId, cancelAtPeriodEnd: true } },
        )
      }
      return Promise.resolve(stored.get(request.idempotencyKey))
    },
  } as unknown as BillingProvider
  return { provider, calls }
}

const mail = {
  store: {} as never,
  sender: { send: () => Promise.reject(new Error(`no mail in these tests`)) },
  brand: { webAppUrl: `http://app.localhost` },
  log: () => {},
}

/** The worker's processor over every job, with `provider`. */
function worker(sql: postgres.Sql, provider: BillingProvider) {
  return { processor: createOutboxProcessor({ sql, mail, provider }) }
}

/** A group whose renewing subscription was handed over, with its cancel queued. */
async function handedOverGroup(sql: postgres.Sql): Promise<string> {
  const groupId = await newGroup(sql)
  await subscribe(sql, groupId)
  await handOver(sql, groupId)
  return groupId
}

Deno.test("the worker cancels the handed-over subscription at its period's end", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "a renewing handed-over subscription gets one cancel, its key naming the job",
      async () => {
        const groupId = await handedOverGroup(sql)
        const { provider, calls } = cancelProvider()

        expect((await worker(sql, provider).processor.drainOnce()).failed).toBe(0)

        const [job] = await cancelJobs(sql, groupId)
        expect(job.processed).toBe(true)
        expect(calls).toEqual([{
          subscriptionId: `sub_${groupId}`,
          cancelAtPeriodEnd: true,
          idempotencyKey: expect.stringMatching(`^handover-cancel:${job.id}:`),
        }])
      },
    )

    // https://github.com/spy4x/seed/issues/2369
    await t.step("the job flags a renewing subscription without a customer and ends", async () => {
      const groupId = await newGroup(sql)
      await subscribe(sql, groupId)
      await sql`UPDATE subscriptions SET provider_customer_id = NULL WHERE group_id = ${groupId}`
      await handOver(sql, groupId)
      const { provider, calls } = cancelProvider()
      const { lines, log } = capturingLogger()
      const processor = loggingProcessor(sql, mail, log, undefined, { provider })

      expect((await processor.drainOnce()).failed).toBe(0)
      expect((await cancelJobs(sql, groupId))[0].processed).toBe(true)
      expect(calls).toEqual([])
      expect(lines).toContainEqual(expect.objectContaining({
        level: `error`,
        msg: `renewing subscription sub_${groupId} of group ${groupId} was not cancelled: ` +
          `the provider customer is missing`,
      }))
    })

    const leftAlone: [string, (groupId: string) => Promise<unknown>][] = [
      [
        `ending without a customer`,
        (groupId) =>
          sql`
            UPDATE subscriptions SET provider_customer_id = NULL, cancel_at_period_end = TRUE
            WHERE group_id = ${groupId}
          `,
      ],
      [`gone`, (groupId) => sql`DELETE FROM subscriptions WHERE group_id = ${groupId}`],
      [
        `ended`,
        (groupId) =>
          sql`UPDATE subscriptions SET status = ${BillingStatus.Canceled} WHERE group_id = ${groupId}`,
      ],
      [
        `replaced by the new owner's, on a customer never handed over`,
        (groupId) =>
          sql`
            UPDATE subscriptions SET provider_subscription_id = 'sub_new',
              provider_customer_id = 'cus_new'
            WHERE group_id = ${groupId}
          `,
      ],
    ]
    for (const [state, change] of leftAlone) {
      await t.step(`a subscription ${state} gets no call or error`, async () => {
        const groupId = await handedOverGroup(sql)
        await change(groupId)
        const { provider, calls } = cancelProvider()
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(sql, mail, log, undefined, { provider })

        expect((await processor.drainOnce()).failed).toBe(0)

        expect((await cancelJobs(sql, groupId))[0].processed).toBe(true)
        expect(calls).toEqual([])
        expect(lines.filter((line) => line.level === `error`)).toEqual([])
      })
    }

    // https://github.com/spy4x/seed/issues/2639
    await t.step(
      "one stored as ending is cancelled too: its renewal may be back on at the provider",
      async () => {
        const groupId = await newGroup(sql)
        await subscribe(sql, groupId, { cancelAtPeriodEnd: true })
        await handOver(sql, groupId)
        const { provider, calls } = cancelProvider()

        expect((await worker(sql, provider).processor.drainOnce()).failed).toBe(0)

        expect(calls).toMatchObject([{
          subscriptionId: `sub_${groupId}`,
          cancelAtPeriodEnd: true,
        }])
      },
    )

    // https://github.com/spy4x/seed/issues/2664: the same key got the first failure back each time.
    await t.step("a failed call is retried with a new key each time and succeeds", async () => {
      const groupId = await handedOverGroup(sql)
      const { provider, calls } = cancelProvider([false])
      const { processor } = worker(sql, provider)

      expect((await processor.drainOnce()).failed).toBe(1)
      expect(await cancelJobs(sql, groupId)).toMatchObject([{ attemptCount: 1, processed: false }])

      // The backoff's wait, skipped.
      await sql`UPDATE outbox_events SET available_at = now() WHERE aggregate_id = ${groupId}`
      expect((await processor.drainOnce()).failed).toBe(0)

      const [job] = await cancelJobs(sql, groupId)
      expect(job.processed).toBe(true)
      expect(new Set(calls.map((call) => call.idempotencyKey)).size).toBe(2)
    })

    for (
      const [reason, provider] of [
        [`billing off`, undefined],
        [`no cancellation support`, {} as BillingProvider],
      ] as const
    ) {
      await t.step(`with ${reason} the job logs an error and ends`, async () => {
        const groupId = await handedOverGroup(sql)
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(sql, mail, log, undefined, { provider })

        expect((await processor.drainOnce()).failed).toBe(0)

        expect((await cancelJobs(sql, groupId))[0].processed).toBe(true)
        expect(lines).toContainEqual(expect.objectContaining({
          level: `error`,
          msg: `the handed-over subscription sub_${groupId} of group ${groupId} was not ` +
            `cancelled: billing is off, or its provider cannot cancel at a period's end`,
        }))
      })
    }
  })
})
