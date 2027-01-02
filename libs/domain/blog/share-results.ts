import { type } from "arktype"
import type { BlogChannelKind } from "./sharing.ts"

/** Result fields, records and manual-entry schema for shared blog copies. @module */

/** The numbers a shared copy can show. */
export type BlogShareResultField = `views` | `reactions` | `comments` | `score`

/** The numbers each kind shows, in the order the results dialog asks for them. */
export const BLOG_RESULT_FIELDS: Record<BlogChannelKind, readonly BlogShareResultField[]> = {
  devto: [`views`, `reactions`, `comments`],
  telegram: [`views`, `reactions`, `comments`],
  mastodon: [`reactions`, `comments`],
  bluesky: [`reactions`, `comments`],
  hashnode: [`views`, `reactions`, `comments`],
  linkedin: [`views`, `reactions`, `comments`],
  youtube: [`views`, `reactions`, `comments`],
  x: [`views`, `reactions`, `comments`],
  reddit: [`score`, `comments`],
  hackernews: [`score`, `comments`],
  newsletter: [`views`],
  other: [`views`, `reactions`, `comments`],
}

/** Views attributed to one traffic source on a shared video. */
export interface BlogShareTrafficSource {
  /** Source code such as YouTube's `insightTrafficSourceType` (`YT_SEARCH`). */
  source: string
  views: number
}

/** The numbers one shared copy got, as read at {@link readAt}. `null` is a number not shown. */
export interface BlogShareResult {
  readAt: string
  source: `job` | `hand`
  views: number | null
  reactions: number | null
  comments: number | null
  score: number | null
  minutesWatched: number | null
  averageViewDurationSeconds: number | null
  subscribersGained: number | null
  trafficSources: BlogShareTrafficSource[] | null
}

/** The largest count a result holds: the top of a Postgres `integer`. */
export const BLOG_SHARE_RESULT_MAX = 2147483647

const count = `0 <= number.integer <= ${BLOG_SHARE_RESULT_MAX} | null` as const

/** `POST /api/admin/blog/posts/:id/shares/:channelId/results`: numbers typed by hand. */
export const blogShareResultsSchema = type({
  views: count,
  reactions: count,
  comments: count,
  score: count,
  "+": `reject`,
})
export type BlogShareResultsRequest = typeof blogShareResultsSchema.infer
