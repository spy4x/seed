import type postgres from "postgres"
import { entitlementsOf, groupPlans, type Plan, PlanError } from "@domain/billing"
import type { Language } from "@domain/identity"
import { NoteError } from "@domain/notes"
import { PostgresBillingRepository } from "../billing/postgres-billing-repository.ts"
import { translatorFor } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { PostgresNoteRepository } from "../notes/postgres-note-repository.ts"
import { NOTES_ON, type NotesSetup } from "../notes/setup.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** The job that gives a new account its starter data. Its aggregate id is the request's id. */
export const STARTER_DATA_JOB = "onboarding.starter-data"

/**
 * The note every new account starts with, in `language`: what the app is and the things to try
 * first, naming `groupName`, the group it is written in.
 */
export function welcomeNote(
  language: Language,
  groupName: string,
): { title: string; body: string } {
  const t = translatorFor(language)
  return {
    title: t.t(`WelcomeNote.title`),
    body: t.t(`WelcomeNote.body`, { group: groupName }),
  }
}

/**
 * Records that a new account is owed its starter data and queues the job that gives it, both in the
 * caller's transaction, the sign-up's own. The job runs in the worker, so a slow or failing job
 * never holds up or undoes a sign-up. The outbox names a job by a UUID, so the job points at this
 * row rather than at the user.
 */
export async function scheduleStarterData(
  tx: postgres.Sql | postgres.TransactionSql,
  userId: number,
  language?: Language,
): Promise<void> {
  const id = uuidV7()
  await tx`INSERT INTO starter_data_requests (id, user_id, language)
    VALUES (${id}, ${userId}, ${language ?? null})`
  await enqueueJob(tx, STARTER_DATA_JOB, id, { inMs: 0 })
}

/** What the job needs to find a group's note cap; the defaults are a deployment without billing. */
export interface StarterDataPlan {
  /** `true` when the deployment takes payments, so the free plan's cap applies. */
  billingEnabled?: boolean
  /** The billing setup's grace period, which `groupPlans` counts. */
  graceDays?: number
  /**
   * More starter data for the account, written before the welcome note: the public demo's sample
   * groups (docs/demo.md). It must add nothing when it runs again for the same account.
   */
  sampleData?: ((userId: number) => Promise<void>) | null
  /**
   * The plan catalog the cap is read from, `PLANS` unless a test passes its own. A free plan that
   * allows no note gives a new group nothing, so it starts empty.
   */
  plans?: readonly Plan[]
  /** The notes example's switch (`readNotesSetup`), left out on. Off, there is no welcome note. */
  notes?: NotesSetup
}

/**
 * Writes `plan.sampleData`, if any, and creates the welcome note in the first group the person
 * owns, never a team they joined, then sets `done_at`. The note names that group and is in the
 * language {@link readMailReader} resolves when the job runs: the saved one, else the sign-up's,
 * else the first device's, else English. With the notes off it writes
 * `plan.sampleData` and sets `done_at`, no note. The note's id is the request's id, so a job that
 * runs twice (a forced retry, a crash between the note and the marker) adds one note: the second
 * insert finds the first and does nothing. Once `done_at` is set the job does not look at the notes
 * again, so a note the person deleted stays deleted. A person who owns no active group, or whose
 * group is at its combined plan's note cap, gets nothing, and the request is closed.
 */
export function starterDataJob(sql: postgres.Sql, plan: StarterDataPlan = {}): JobHandler {
  const billing = new PostgresBillingRepository(sql)
  return async (event) => {
    const [request] = await sql<
      { userId: number; doneAt: Date | null; language: string | null }[]
    >`
      SELECT user_id AS "userId", done_at AS "doneAt", language
      FROM starter_data_requests
      WHERE id = ${event.aggregateId}
    `
    if (!request || request.doneAt) return
    await plan.sampleData?.(request.userId)
    // With the notes off there is no welcome note, so no group is looked up.
    const [group] = (plan.notes ?? NOTES_ON).on
      ? await sql<{ id: string; name: string }[]>`
      SELECT groups.id, groups.name
      FROM group_members
      INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE group_members.user_id = ${request.userId}
        AND groups.owner_user_id = ${request.userId}
      ORDER BY groups.created_at, groups.id
      LIMIT 1
    `
      : []
    if (group) {
      try {
        // The cap the API's gate would apply: none while billing is off.
        let allowance: number | null = null
        if (plan.billingEnabled) {
          const { planId, ownerPlanId } = await groupPlans(
            billing,
            group.id,
            new Date(),
            plan.graceDays ?? 0,
            plan.plans,
          )
          allowance = entitlementsOf(planId, true, plan.plans, ownerPlanId).limits.maxNotes
        }
        const { language } = await readMailReader(sql, request.userId, request.language)
        await new PostgresNoteRepository(sql).create(
          { groupId: group.id, id: event.aggregateId, ...welcomeNote(language, group.name) },
          request.userId,
          allowance,
        )
      } catch (error) {
        // The group was deleted, the person was removed, or the group is at its plan's note cap:
        // nothing to seed, and a retry would only meet the same answer.
        if (!(error instanceof NoteError || error instanceof PlanError)) throw error
      }
    }
    await sql`UPDATE starter_data_requests SET done_at = now() WHERE id = ${event.aggregateId}`
  }
}
