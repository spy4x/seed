/**
 * The demo's feedback: a few messages the fake people sent from the app, so the admin
 * Feedback list has something under New and under Done, one person agreed to be quoted, and one item
 * shows a reply. The reply is written as sent, with no job: the demo mails nobody.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { At } from "./history.ts"

interface FakeFeedback {
  /** Which fake person sent it, by their place in the population. */
  sender: number
  message: string
  rating: number | null
  mayQuote: boolean
  testimonialApproved?: boolean
  page: string
  /** Minutes ago it was sent. */
  ago: number
  /** Minutes ago an operator marked it done; `null` while it is new. */
  doneAgo: number | null
  /** What an operator answered when they marked it done. */
  reply?: string
}

export const FAKE_FEEDBACK: readonly FakeFeedback[] = [
  {
    sender: 0,
    message: `The shortcuts are great. I barely touch the mouse now.\nCould g t open tags?`,
    rating: 5,
    mayQuote: true,
    testimonialApproved: true,
    page: `/`,
    ago: 60 * 5,
    doneAgo: null,
  },
  {
    sender: 1,
    message: `Pasting a long checklist into a note loses the empty lines between sections.`,
    rating: 3,
    mayQuote: false,
    page: `/notes`,
    ago: 60 * 26,
    doneAgo: null,
  },
  {
    sender: 2,
    message: `Where do I change the language? Took me a while to find it in settings.`,
    rating: null,
    mayQuote: false,
    page: `/settings`,
    ago: 60 * 24 * 3,
    doneAgo: 60 * 24 * 2,
    reply: `Thanks for telling us! It is in your profile, under Language and region.`,
  },
  {
    sender: 3,
    message: `Sync between my phone and laptop is instant. Nice work.`,
    rating: 4,
    mayQuote: false,
    page: `/`,
    ago: 60 * 24 * 9,
    doneAgo: 60 * 24 * 8,
  },
]

/**
 * Writes {@link FAKE_FEEDBACK} for the population's `userIds`; an item marked done names
 * `operatorId`. The public demo passes a null adminPassword and creates its administrators
 * separately, so done_by stays null. A sender beyond the population is skipped.
 */
export async function writeFeedback(
  sql: postgres.Sql,
  userIds: readonly number[],
  operatorId: number | null,
  at: At,
): Promise<void> {
  for (const item of FAKE_FEEDBACK) {
    const userId = userIds[item.sender]
    if (userId === undefined) continue
    const id = uuidV7()
    const done = item.doneAgo === null ? null : at(item.doneAgo)
    await sql`
      INSERT INTO feedback (id, user_id, message, rating, may_quote, quote_name, page, created_at,
        done_at, done_by, seeded, testimonial_approved)
      VALUES (${id}, ${userId}, ${item.message}, ${item.rating}, ${item.mayQuote},
        (SELECT NULLIF(btrim(concat_ws(' ', first_name, last_name)), '') FROM users
          WHERE id = ${userId} AND ${item.mayQuote}),
        ${item.page}, ${at(item.ago)}, ${done}, ${done && operatorId}, true,
        ${item.testimonialApproved ?? false})
    `
    if (!item.reply) continue
    await sql`
      INSERT INTO feedback_replies (id, feedback_id, message, sent_by, created_at, sent_at)
      VALUES (${uuidV7()}, ${id}, ${item.reply}, ${operatorId}, ${done}, ${done})
    `
  }
}
