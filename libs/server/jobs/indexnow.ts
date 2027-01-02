/**
 * What the IndexNow jobs share (docs/blog.md#indexnow, docs/catalog.md#indexnow): the setup, the
 * deduplicated queueing in the write's transaction, and one fail-open ping.
 *
 * @module
 */
import type postgres from "postgres"
import { submitIndexNow } from "@spy4x/integrations/indexnow"
import { readIndexNowKey } from "@domain/blog"
import { readSiteUrl } from "../subscribers/subscribers.ts"
import { enqueueJob, JOB_AGGREGATE } from "./jobs.ts"

/** What IndexNow needs: the site's key and the public website's origin, such as `https://www.example.com`. */
export interface IndexNowSetup {
  key: string
  siteUrl: string
}

/**
 * IndexNow's setup from `INDEXNOW_KEY` and `MPA_DOMAIN`, or `null` when either is unset: then the
 * IndexNow jobs send nothing. Plain HTTP only in development, as for the website itself.
 *
 * @throws Error when `INDEXNOW_KEY` is not a key IndexNow takes, or `MPA_DOMAIN` carries a scheme.
 */
export function readIndexNowSetup(
  env: { get(name: string): string | undefined },
  mode: `dev` | `prod`,
): IndexNowSetup | null {
  const key = readIndexNowKey(env)
  const siteUrl = readSiteUrl(env, mode)
  return key === null || siteUrl === null ? null : { key, siteUrl }
}

/**
 * Queues the IndexNow job `kind` about `aboutId` in the write's transaction, unless one waits that
 * no worker has taken yet: that one reads its row when it runs, so it sends this change too.
 *
 * The waiting row is locked until the write's transaction ends. The worker claims with
 * `FOR UPDATE SKIP LOCKED`, so it skips the row until the write has committed and then reads the
 * new data; a worker that claimed first leaves no waiting row, and a new job is queued.
 *
 * A job's version is its run time in epoch milliseconds, unique per kind and aggregate, so the new
 * job runs at the later of now and one millisecond after the newest job of any state: two writes in
 * the same millisecond never collide.
 */
export async function queueIndexNow(
  sql: postgres.Sql | postgres.TransactionSql,
  kind: string,
  aboutId: string,
): Promise<void> {
  const [waiting] = await sql`
    SELECT 1 FROM outbox_events
    WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${aboutId}
      AND event_kind = ${kind} AND processed_at IS NULL AND claimed_at IS NULL
    FOR UPDATE
  `
  if (waiting) return
  const [{ at }] = await sql<{ at: Date }[]>`
    SELECT greatest(
      now(), timestamptz 'epoch' + (max(aggregate_version) + 1) * INTERVAL '1 millisecond'
    ) AS at
    FROM outbox_events
    WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${aboutId} AND event_kind = ${kind}
  `
  await enqueueJob(sql, kind, aboutId, { at })
}

/**
 * Sends `urls` to IndexNow. A failure is logged once as a warning about `about` (such as
 * `blog post <id>`), with the key redacted, and never thrown. Answers whether IndexNow took them.
 */
export async function pingIndexNow(
  setup: IndexNowSetup,
  urls: string[],
  about: string,
  deps: { log: (line: string) => void; fetch?: typeof fetch },
): Promise<boolean> {
  const { key, siteUrl } = setup
  const result = await submitIndexNow({
    host: new URL(siteUrl).hostname,
    key,
    urls,
    fetch: deps.fetch,
  })
  if (!result.success) {
    deps.log(
      `warning: IndexNow was not told about ${about}: ` +
        result.error.replaceAll(key, `<REDACTED:KEY>`),
    )
  }
  return result.success
}
