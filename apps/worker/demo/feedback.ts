/**
 * The demo's feedback: a few messages the fake people sent from the app, so the admin
 * Feedback list has something under New and under Done, and one person agreed to be quoted.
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
  page: string
  /** Minutes ago it was sent. */
  ago: number
  /** Minutes ago an operator marked it done; `null` while it is new. */
  doneAgo: number | null
}

export const FAKE_FEEDBACK: readonly FakeFeedback[] = [
  {
    sender: 0,
    message: `The shortcuts are great. I barely touch the mouse now.\nCould g t open tags?`,
    rating: 5,
    mayQuote: true,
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
    const done = item.doneAgo === null ? null : at(item.doneAgo)
    await sql`
      INSERT INTO feedback (id, user_id, message, rating, may_quote, page, created_at, done_at,
        done_by, seeded)
      VALUES (${uuidV7()}, ${userId}, ${item.message}, ${item.rating}, ${item.mayQuote},
        ${item.page}, ${at(item.ago)}, ${done}, ${done && operatorId}, true)
    `
  }
}
