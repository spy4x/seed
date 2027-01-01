import type postgres from "postgres"
import { isSubscriberList } from "@domain/subscribers"
import {
  BLOG_CROSSPOST_JOB,
  BLOG_PUBLISH_JOB,
  blogPostPath,
  isNewsletterHeld,
  NEWSLETTER_HOLD_AFTER_MS,
} from "@domain/blog"
import { type MailBrand, translatorFor } from "../mail/mail.ts"
import { subscribersInLanguage } from "../jobs/subscriber-mail.ts"
import type { SubscribersSetup } from "../subscribers/subscribers.ts"
import {
  queueSubscriberIssue,
  renderSubscriberIssue,
  type SubscriberIssue,
  subscriberIssueSchema,
} from "../jobs/subscriber-issue.ts"
import { enqueueJob, JOB_AGGREGATE, type JobHandler } from "../jobs/jobs.ts"
import type { BlogPostRow } from "./postgres-blog-repository.ts"
import { queueBlogIndexNow } from "./blog-indexnow-job.ts"
import type { BlogCrosspostSetup } from "./blog-crosspost-job.ts"
import {
  autoPostTargets,
  blogCoverUrl,
  copyDueAt,
  enqueueCopyJob,
  queueAutoPosts,
} from "./auto-post.ts"

/** What the `blog.publish` job needs. */
export interface BlogPublishJobDeps {
  sql: postgres.Sql
  /** The app's address, for the issue's footer. */
  brand: MailBrand
  /** `null` when mail subscriptions are off: the post goes live and nothing is emailed. */
  setup: SubscribersSetup | null
  /** Told why a newsletter was not queued. Gets no address. */
  log: (line: string) => void
  /** `null` while the Dev.to cross-post is off (`DEVTO_API_KEY` unset): it is skipped. */
  crosspost?: BlogCrosspostSetup | null
  /** The website's origin for the automatic posts' live check, `null` without `MPA_DOMAIN`. */
  siteUrl?: string | null
  /** Defaults to `globalThis.fetch`; tests pass a fake. */
  fetch?: typeof fetch
}

/** How long the live check waits for the public website. */
const LIVE_CHECK_TIMEOUT_MS = 10_000

/**
 * The public website does not show the post yet: its page did not answer 200 with the title. The
 * job fails, and the job system tries again later (docs/jobs.md), so nothing is sent before then.
 */
export class BlogPostNotLiveError extends Error {
  constructor(postId: string, status: number) {
    super(`blog post ${postId} is not live on the website yet (answered ${status})`)
    this.name = `BlogPostNotLiveError`
  }
}

/** `html` with the entities Preact and the browser write for text decoded, for a plain search. */
function decodeEntities(html: string): string {
  return html.replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g, (entity) =>
    ({
      "&amp;": `&`,
      "&lt;": `<`,
      "&gt;": `>`,
      "&quot;": `"`,
      "&apos;": `'`,
      "&#39;": `'`,
      "&#x27;": `'`,
    })[entity]!)
}

/**
 * Checks that the post is live on the public website: a GET of its address answers 200,
 * without a redirect, and the page carries its title. Throws {@link BlogPostNotLiveError}
 * otherwise, also when the website does not answer in time.
 */
export async function checkBlogPostLive(
  post: Pick<BlogPostRow, `id` | `slug` | `title` | `language`>,
  siteUrl: string,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<void> {
  let response: Response
  try {
    response = await fetcher(`${siteUrl}${blogPostPath(post)}`, {
      redirect: `manual`,
      signal: AbortSignal.timeout(LIVE_CHECK_TIMEOUT_MS),
    })
  } catch {
    throw new BlogPostNotLiveError(post.id, 0)
  }
  const html = await response.text().catch(() => ``)
  if (response.status !== 200 || !decodeEntities(html).includes(post.title)) {
    throw new BlogPostNotLiveError(post.id, response.status)
  }
}

/** The longest preheader an issue takes (`subscriberIssueSchema`). */
const PREHEADER_MAX_LENGTH = 200

/**
 * The newsletter issue of a post, in the post's language: its cover linked to the post, its intro
 * (or, without one, its description), "In short" with its key points, and a "Read the post" button
 * to the post on the public website at its language's address. The subject is the title, so the
 * body does not repeat it. The issue id is the post's id, so the send log knows it as one issue
 * whatever happens to the post.
 */
export function blogTeaserIssue(
  post: Pick<
    BlogPostRow,
    | `id`
    | `slug`
    | `title`
    | `description`
    | `intro`
    | `tldr`
    | `language`
    | `coverFile`
    | `coverUrl`
    | `coverAlt`
  >,
  siteUrl: string,
): SubscriberIssue {
  const t = translatorFor(post.language)
  const href = `${siteUrl}${blogPostPath(post)}`
  const cover = blogCoverUrl(post, siteUrl)
  return subscriberIssueSchema.assert({
    id: post.id,
    subject: post.title,
    preheader: Array.from(post.description).slice(0, PREHEADER_MAX_LENGTH).join(``),
    blocks: [
      ...(cover ? [{ image: { src: cover, alt: post.coverAlt ?? ``, href } }] : []),
      { paragraph: post.intro ?? post.description },
      ...(post.tldr.length > 0
        ? [{ heading: t.t(`SubscriberIssue.inShort`) }, { list: [...post.tldr] }]
        : []),
      { button: { href, label: t.t(`SubscriberIssue.readPost`) } },
    ],
  })
}

/**
 * Whether the waiting job `o` of post `p` makes another one needless: it runs by the post's time
 * (or now, for a post already due), or a worker has taken it, so a retry's delay is kept. "Now" is
 * the statement's time, not the transaction's: a job queued while we waited for a lock counts.
 */
function runsInTime(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`
    (o.available_at <= GREATEST(p.publish_at, statement_timestamp()) OR o.claimed_at IS NOT NULL)
  `
}

/**
 * Queues the post's `blog.publish` job to run at `at`. A closed run can still hold that time's key
 * (post, kind and run time in milliseconds): then the key is the next free millisecond, and the
 * run time stays `at`.
 */
async function enqueuePublishRun(
  tx: postgres.TransactionSql,
  postId: string,
  at: Date,
): Promise<void> {
  let key = at.getTime()
  while (
    (await tx`
      SELECT 1 FROM outbox_events
      WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${postId}
        AND event_kind = ${BLOG_PUBLISH_JOB} AND aggregate_version = ${key}
    `).length > 0
  ) key++
  const id = await enqueueJob(tx, BLOG_PUBLISH_JOB, postId, { at: new Date(key) })
  if (key !== at.getTime()) {
    await tx`UPDATE outbox_events SET available_at = ${at} WHERE id = ${id}`
  }
}

/**
 * The `blog.publish` job, about one post. It:
 *
 * 1. publishes a scheduled post whose time has come, in a transaction that locks the post. A post
 *    unscheduled, deleted or moved to a later time since the job was queued is left alone: the job
 *    of its new time publishes it. A run before the post's time with no other run waiting that
 *    would run by then, or that a worker has taken (the admin's Run now), queues one for that
 *    time, so the post still goes live then. A post it publishes gets its `blog.indexnow` job,
 *    which tells the search engines.
 * 2. when the live post still has a newsletter or a cross-post to send, checks that the public
 *    website shows it ({@link checkBlogPostLive}), outside any transaction. A post the website
 *    does not show yet fails the run, and the job system tries again later, so a subscriber never
 *    gets a link to a page that is not there.
 * 3. in a second transaction that locks the post, queues the post's newsletter issue when the post
 *    is still live, has a list and has never been emailed, and records when and to how many
 *    confirmed subscribers. The issue goes only to the subscribers of the post's language.
 *    That record is written in the same transaction as the issue's job, so a retried, repeated or
 *    concurrent run, or publishing again after unpublishing, never queues a second issue.
 * 4. in that transaction, queues the post's `blog.crosspost` job when its cross-post was never
 *    settled; that job posts it to Dev.to once ever. A translation, or a post while the cross-post
 *    is off, is settled as never cross-posted, so turning it on later posts only newer posts.
 * 5. in that transaction, queues one automatic post job per channel that posts the post by itself
 *    (`queueAutoPosts`): Telegram, Mastodon, Bluesky, Hashnode or LinkedIn with "Post
 *    automatically" on, listing the post, and with its row still to do.
 *
 * A newsletter more than 7 days late ({@link isNewsletterHeld}) is held: step 3 leaves the post's
 * record untouched and logs a line, and steps 4 and 5 still run. Publishing the post again sends it.
 *
 * With mail subscriptions off, without the public website's address (`MPA_DOMAIN`) or with a list
 * the app no longer has, the post still goes live and is settled as never emailed: its list is
 * cleared and `newsletter_sent_at` set. A skipped request also sets `newsletter_skipped`.
 * Turning the newsletter on later then emails only posts that go live after that, never a post
 * that went live months before.
 */
export function blogPublishJob(deps: BlogPublishJobDeps): JobHandler {
  return async (event) => {
    const post = await deps.sql.begin(async (tx) => {
      const [post] = await tx<(BlogPostRow & { due: boolean })[]>`
        SELECT *, publish_at <= now() AS due FROM blog_posts
        WHERE id = ${event.aggregateId}
        FOR UPDATE
      `
      if (!post) return null
      if (post.status === `scheduled` && !post.due && post.publishAt) {
        // Run early (the admin's Run now): queue a run at the post's time unless one waits for it.
        const [waiting] = await tx`
          SELECT 1 FROM outbox_events o JOIN blog_posts p ON p.id = o.aggregate_id
          WHERE o.aggregate_type = ${JOB_AGGREGATE} AND o.aggregate_id = ${post.id}
            AND o.event_kind = ${BLOG_PUBLISH_JOB} AND o.processed_at IS NULL
            AND o.id <> ${event.id} AND ${runsInTime(tx)}
        `
        if (!waiting) await enqueuePublishRun(tx, post.id, post.publishAt)
        return null
      }
      if (post.status === `scheduled` && post.due) {
        await tx`
          UPDATE blog_posts
          SET status = 'published', published_at = COALESCE(published_at, now()),
            updated_at = now(), version = version + 1
          WHERE id = ${post.id}
        `
        await queueBlogIndexNow(tx, post.id)
        return post
      }
      return post.status === `published` ? post : null
    })
    if (!post) return
    // The row is as read before the publish above, so its status can still say scheduled.
    const held = isNewsletterHeld({ ...post, status: `published` }, Date.now())
    if (held) {
      deps.log(`blog post ${post.id}: newsletter held, the post has been live for over 7 days`)
    }
    if (!hasSomethingToSend(post, held) && (await autoPostTargets(deps.sql, post)).length === 0) {
      return
    }
    const siteUrl = deps.setup?.siteUrl ?? deps.crosspost?.siteUrl ?? deps.siteUrl ?? null
    if (siteUrl !== null) await checkBlogPostLive(post, siteUrl, deps.fetch)
    await deps.sql.begin(async (tx) => {
      const [now] = await tx<BlogPostRow[]>`
        SELECT * FROM blog_posts WHERE id = ${post.id} FOR UPDATE
      `
      // Taken back or deleted while the website was asked: the next publish runs this again.
      if (!now || now.status !== `published`) return
      await queueNewsletter(tx, deps, now)
      await settleCrosspost(tx, deps, now)
      await queueAutoPosts(tx, now)
    })
  }
}

/** Whether a live post still has its newsletter (unless `held`) or its cross-post ahead. */
function hasSomethingToSend(post: BlogPostRow, held: boolean): boolean {
  return (!held && post.newsletterList !== null && post.newsletterSentAt === null) ||
    post.crosspostedAt === null
}

/** Step 3 of {@link blogPublishJob}, in its second transaction. */
async function queueNewsletter(
  tx: postgres.TransactionSql,
  deps: BlogPublishJobDeps,
  post: BlogPostRow,
): Promise<void> {
  const list = post.newsletterList
  if (list === null || post.newsletterSentAt !== null) return
  if (isNewsletterHeld(post, Date.now())) return
  const siteUrl = deps.setup?.siteUrl
  if (!siteUrl || !isSubscriberList(list)) {
    await tx`
      UPDATE blog_posts
      SET newsletter_list = NULL, newsletter_sent_at = now(), newsletter_skipped = true
      WHERE id = ${post.id}
    `
    deps.log(
      `warning: blog post ${post.id} went live, but its newsletter was not queued and never ` +
        `will be: mail subscriptions, MPA_DOMAIN or the list ${list} are off`,
    )
    return
  }
  const { size: confirmed } = await subscribersInLanguage(tx, list, post.language)
  // Not a new version: the operator's open editor keeps saving; only the record changes.
  await tx`
    UPDATE blog_posts SET newsletter_sent_at = now(), newsletter_recipients = ${confirmed}
    WHERE id = ${post.id}
  `
  const issue = renderSubscriberIssue(deps.brand, blogTeaserIssue(post, siteUrl), post.language)
  await queueSubscriberIssue(tx, list, issue)
}

/** Step 4 of {@link blogPublishJob}, in its second transaction. */
async function settleCrosspost(
  tx: postgres.TransactionSql,
  deps: BlogPublishJobDeps,
  post: BlogPostRow,
): Promise<void> {
  if (post.crosspostedAt !== null) return
  if (!deps.crosspost || post.translationOf !== null) {
    // Not a new version either: only the record changes.
    await tx`UPDATE blog_posts SET crossposted_at = now() WHERE id = ${post.id}`
    if (post.translationOf === null) {
      deps.log(`blog post ${post.id} went live; no Dev.to cross-post: DEVTO_API_KEY is unset`)
    }
    return
  }
  const [waiting] = await tx`
    SELECT 1 FROM outbox_events
    WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${post.id}
      AND event_kind = ${BLOG_CROSSPOST_JOB} AND processed_at IS NULL
  `
  if (!waiting) {
    const [channel] = await autoPostTargets(tx, post, [`devto`])
    const dueAt = channel ? copyDueAt(post.publishedAt, channel.copyDelayDays) : null
    await enqueueCopyJob(tx, BLOG_CROSSPOST_JOB, post.id, dueAt)
  }
}

/**
 * Whether post `p` needs a `blog.publish` job and has none waiting in time ({@link runsInTime}).
 * It needs one when it is scheduled, or went live at most {@link NEWSLETTER_HOLD_AFTER_MS} ago and
 * its publish job was given up with no success since. Without `givenUpOnly` it also needs one when
 * it is live with a newsletter (not held) or a cross-post never settled.
 */
function needsPublishJob(sql: postgres.Sql | postgres.TransactionSql, givenUpOnly: boolean) {
  const recent = sql`
    p.publish_at >= statement_timestamp() - make_interval(secs => ${
    NEWSLETTER_HOLD_AFTER_MS / 1000
  })
  `
  const pending = givenUpOnly ? sql`` : sql`
    OR (p.status = 'published' AND p.newsletter_list IS NOT NULL
      AND p.newsletter_sent_at IS NULL AND ${recent})
    OR (p.status = 'published' AND p.crossposted_at IS NULL)
  `
  // A closed run with an error code was given up: a success clears the code.
  return sql`
    (p.status = 'scheduled'
      OR (p.status = 'published' AND ${recent} AND EXISTS (
        SELECT 1 FROM outbox_events g
        WHERE g.aggregate_type = ${JOB_AGGREGATE} AND g.aggregate_id = p.id
          AND g.event_kind = ${BLOG_PUBLISH_JOB} AND g.processed_at IS NOT NULL
          AND g.last_error_code IS NOT NULL AND g.cancelled_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM outbox_events s
            WHERE s.aggregate_type = g.aggregate_type AND s.aggregate_id = g.aggregate_id
              AND s.event_kind = g.event_kind AND s.processed_at > g.processed_at
              AND s.last_error_code IS NULL AND s.cancelled_at IS NULL
          )
      ))
      ${pending})
    AND NOT EXISTS (
      SELECT 1 FROM outbox_events o
      WHERE o.processed_at IS NULL AND o.event_kind = ${BLOG_PUBLISH_JOB}
        AND o.aggregate_type = ${JOB_AGGREGATE} AND o.aggregate_id = p.id
        AND ${runsInTime(sql)}
    )
  `
}

/**
 * Queues a `blog.publish` job for every post that needs one ({@link needsPublishJob}): at the
 * post's time when that is ahead, else at once. The worker calls it at start and after the public
 * demo's nightly wipe (docs/demo.md), and so does a load of post files. The hourly
 * `blog.publish-due` job passes `givenUpOnly`, which leaves a failed cross-post alone and never
 * posts an old post to a channel switched on later. Running it again, or twice at once, queues
 * nothing more. Answers how many it queued.
 */
export async function queueDueBlogJobs(
  sql: postgres.Sql,
  { givenUpOnly = false }: { givenUpOnly?: boolean } = {},
): Promise<number> {
  const posts = await sql<{ id: string }[]>`
    SELECT p.id FROM blog_posts p WHERE ${needsPublishJob(sql, givenUpOnly)}
  `
  let queued = 0
  for (const { id } of posts) {
    queued += await sql.begin(async (tx) => {
      // Publish, unschedule and the job lock the row too. The check is a statement of its own:
      // one that waited for the lock would still read the jobs as they were before the wait.
      await tx`SELECT 1 FROM blog_posts WHERE id = ${id} FOR UPDATE`
      const [due] = await tx<{ runAt: Date }[]>`
        SELECT GREATEST(p.publish_at, statement_timestamp()) AS run_at FROM blog_posts p
        WHERE p.id = ${id} AND ${needsPublishJob(tx, givenUpOnly)}
      `
      if (!due) return 0
      await enqueuePublishRun(tx, id, due.runAt)
      return 1
    })
  }
  return queued
}
