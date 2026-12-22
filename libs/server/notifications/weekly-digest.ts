/**
 * The weekly digest setting and its signed unsubscribe link (docs/weekly-digest.md). The
 * scheduler and the mail are jobs: `libs/server/jobs/weekly-digest-mail.ts`.
 *
 * @module
 */

import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
  type WeeklyDigestSetting,
  type WeeklyDigestState,
} from "@domain/notifications"
import { enqueueJob } from "../jobs/jobs.ts"
import type { SubscribersSetup } from "../subscribers/subscribers.ts"
import {
  createUnsubscribeTokens,
  unsubscribeLink,
  type UnsubscribeTokens,
} from "./unsubscribe-tokens.ts"

/** The job that mails one digest. Its aggregate id is a `weekly_digests` row's `id`. */
export const WEEKLY_DIGEST_MAIL_JOB = `notifications.weekly-digest-mail`

interface DigestRow extends postgres.Row {
  weekday: number
  hour: number
  timeZone: string
  nextAt: Date
}

const toState = (row: DigestRow | undefined): WeeklyDigestState =>
  row
    ? {
      on: true,
      weekday: row.weekday,
      hour: row.hour,
      timeZone: row.timeZone,
      nextAt: row.nextAt.toISOString(),
    }
    : { on: false }

/** The person's digest setting; off when they never turned it on. */
export async function readWeeklyDigest(
  sql: postgres.Sql,
  userId: number,
): Promise<WeeklyDigestState> {
  const [row] = await sql<DigestRow[]>`
    SELECT weekday, hour, time_zone, next_at FROM weekly_digests WHERE user_id = ${userId}
  `
  return toState(row)
}

/**
 * Saves the person's digest setting, already checked against `weeklyDigestSettingSchema`. Off
 * deletes the row, so a mail job queued before it sends nothing. On computes the next send after
 * `now`; turning it on starts the first digest's window at `now`, and a change while on keeps the
 * window and the row's id. A row already due, not yet queued by the scheduler, is queued here in
 * the same transaction, so saving at the wrong minute does not skip that week's digest.
 */
export async function saveWeeklyDigest(
  sql: postgres.Sql,
  userId: number,
  setting: WeeklyDigestSetting,
  now: Date = new Date(),
): Promise<WeeklyDigestState> {
  if (!setting.on) {
    await sql`DELETE FROM weekly_digests WHERE user_id = ${userId}`
    return { on: false }
  }
  const { weekday, hour, timeZone } = setting
  const row = await sql.begin(async (tx) => {
    const [old] = await tx<{ id: string; nextAt: Date }[]>`
      SELECT id, next_at FROM weekly_digests WHERE user_id = ${userId} FOR UPDATE
    `
    const [saved] = await tx<DigestRow[]>`
      INSERT INTO weekly_digests (user_id, id, weekday, hour, time_zone, next_at, window_from)
      VALUES (
        ${userId}, ${uuidV7()}, ${weekday}, ${hour}, ${timeZone},
        weekly_digest_next_at(${now}, ${weekday}::int2, ${hour}::int2, ${timeZone}), ${now}
      )
      ON CONFLICT (user_id) DO UPDATE SET
        weekday = EXCLUDED.weekday,
        hour = EXCLUDED.hour,
        time_zone = EXCLUDED.time_zone,
        next_at = EXCLUDED.next_at,
        updated_at = ${now}
      RETURNING weekday, hour, time_zone, next_at
    `
    // Due but not yet queued by the scheduler: the new `next_at` would skip this week's digest.
    if (old && old.nextAt <= now) await enqueueJob(tx, WEEKLY_DIGEST_MAIL_JOB, old.id, { inMs: 0 })
    return saved
  })
  return toState(row)
}

/**
 * The signed-payload purpose of the unsubscribe token: no other token the template signs uses it.
 * It and the token's version never change, so the links in mails already sent keep working.
 */
const TOKEN_PURPOSE = `weekly-digest.unsubscribe`

/** The signer and checker of digest unsubscribe tokens. */
export type WeeklyDigestTokens = UnsubscribeTokens

/** The digest's unsubscribe tokens: {@link createUnsubscribeTokens} of the digest's purpose. */
export function createWeeklyDigestTokens(setup: SubscribersSetup): WeeklyDigestTokens {
  return createUnsubscribeTokens({
    setup,
    purpose: TOKEN_PURPOSE,
    maxLength: WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
  })
}

/**
 * The unsubscribe link a digest carries, in its body and in `List-Unsubscribe`: the API, at the
 * app's address. A mail client's one-click POST (RFC 8058) lands there; a person's GET is sent on
 * to the app's page {@link WEEKLY_DIGEST_UNSUBSCRIBE_PAGE}.
 */
export function weeklyDigestUnsubscribeLink(webAppUrl: string, token: string): string {
  return unsubscribeLink(webAppUrl, `/api/weekly-digest/unsubscribe`, token)
}

/** The app's page that confirms an unsubscribe, with the token in its query (spy4x/seed#1172). */
export const WEEKLY_DIGEST_UNSUBSCRIBE_PAGE = `/digest/unsubscribe`
