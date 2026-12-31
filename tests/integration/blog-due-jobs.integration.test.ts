/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { BLOG_CROSSPOST_JOB, BLOG_PUBLISH_JOB } from "@domain/blog"
import { type BlogActor, PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { blogPublishJob, queueDueBlogJobs } from "@server/blog/blog-publish-job.ts"
import { type JobDeps, JOBS } from "@server/jobs/registry.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import { withSchema } from "./demo.ts"

/**
 * When a blog post gets another `blog.publish` job: from the hourly `blog.publish-due` job and from
 * the worker's start, and when a late newsletter is held (docs/blog.md).
 */

const SITE = `https://www.example.com`
const SETUP: SubscribersSetup = {
  secret: `integration-blog-secret-0123456789abcdef`,
  previousSecrets: [],
  siteUrl: SITE,
}
const BRAND = { webAppUrl: `https://app.example.com` }
const DAY_MINUTES = 24 * 60
const LATER = () => new Date(Date.now() + 3_600_000)

async function operator(sql: postgres.Sql): Promise<BlogActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH account AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, role) SELECT id, 'Maya', 3 FROM account RETURNING id
  `
  return { userId: id, requestId: uuidV7() }
}

/** A database with a migrated schema, an operator and one confirmed subscriber of `news`. */
async function scenario(
  body: (sql: postgres.Sql, blog: PostgresBlogRepository, maya: BlogActor) => Promise<void>,
): Promise<void> {
  await withSchema(async (sql) => {
    await sql`INSERT INTO subscribers (list_id, email, key, subscribed_at)
      VALUES ('news', 'ada@example.com', 'k1', now())`
    await body(sql, new PostgresBlogRepository(sql), await operator(sql))
  })
}

/** A post published now, emailed to `list` when given; its publish job waits. */
async function publishPost(
  blog: PostgresBlogRepository,
  maya: BlogActor,
  list: string | null,
  at: Date | null = null,
): Promise<string> {
  const id = uuidV7()
  await blog.create(id, {
    title: `Post ${id}`,
    slug: id,
    description: `About it.`,
    seoTitle: null,
    tldr: [`One`, `Two`],
    topic: `Product`,
    coverUrl: null,
    coverAlt: null,
    authorUrl: null,
    intro: null,
    relatedFeature: null,
    bodyMd: `Hello.`,
    language: `en`,
    translationOf: null,
  }, maya)
  await blog.publish(id, 1, at, list, maya)
  return id
}

/** Closes the post's waiting publish job: given up with `error`, or a success with `null`. */
async function closeRun(sql: postgres.Sql, id: string, error: string | null): Promise<void> {
  await sql`
    UPDATE outbox_events SET processed_at = now(), last_error_code = ${error}
    WHERE aggregate_id = ${id} AND event_kind = ${BLOG_PUBLISH_JOB} AND processed_at IS NULL
  `
}

const giveUp = (sql: postgres.Sql, id: string) => closeRun(sql, id, `BlogPostNotLiveError`)

/** Moves the post's publish time `minutes` into the past. */
async function age(sql: postgres.Sql, id: string, minutes: number): Promise<void> {
  await sql`
    UPDATE blog_posts SET publish_at = now() - make_interval(mins => ${minutes}) WHERE id = ${id}
  `
}

async function waiting(sql: postgres.Sql, id: string, kind = BLOG_PUBLISH_JOB) {
  return await sql<{ id: string; availableAt: Date }[]>`
    SELECT id, available_at FROM outbox_events
    WHERE event_kind = ${kind} AND aggregate_id = ${id} AND processed_at IS NULL
  `
}

async function post(sql: postgres.Sql, id: string) {
  const [row] = await sql<
    {
      status: string
      newsletterList: string | null
      newsletterSentAt: Date | null
      newsletterSkipped: boolean
    }[]
  >`
    SELECT status, newsletter_list, newsletter_sent_at, newsletter_skipped
    FROM blog_posts WHERE id = ${id}
  `
  return row!
}

/** The newsletter issues queued for post `id`. */
async function issues(sql: postgres.Sql, id: string): Promise<number> {
  const rows = await sql`SELECT 1 FROM subscriber_issue_content WHERE issue_id = ${id}`
  return rows.length
}

async function shares(sql: postgres.Sql, id: string): Promise<number> {
  const rows = await sql`SELECT 1 FROM blog_post_shares WHERE post_id = ${id} AND automatic`
  return rows.length
}

async function channel(sql: postgres.Sql, kind: `devto` | `telegram`): Promise<void> {
  const address = kind === `devto` ? `https://dev.to/seed` : `https://t.me/seednews`
  await sql`
    INSERT INTO blog_channels (id, name, kind, address, utm_source, languages, auto_post)
    VALUES (${uuidV7()}, ${kind}, ${kind}, ${address}, ${kind}, '{en}', true)
  `
}

/** Runs the `blog.publish` job about post `id`, with a website that shows it. Answers its log. */
async function run(
  sql: postgres.Sql,
  id: string,
  setup: SubscribersSetup | null = SETUP,
): Promise<string[]> {
  const log: string[] = []
  const unused = () => Promise.reject(new Error(`the publish job calls no Dev.to`))
  await blogPublishJob({
    sql,
    brand: BRAND,
    setup,
    log: (line) => log.push(line),
    crosspost: { siteUrl: SITE, client: { find: unused, create: unused } },
    siteUrl: SITE,
    fetch: async (input) => {
      const slug = String(input).split(`/`).pop()!
      const [row] = await sql<
        { title: string }[]
      >`SELECT title FROM blog_posts WHERE slug = ${slug}`
      return new Response(`<h1>${row?.title}</h1>`)
    },
  })({ id: uuidV7(), aggregateId: id, eventKind: BLOG_PUBLISH_JOB } as OutboxEvent)
  return log
}

/** Runs the repeating job the registry holds, as the worker does each hour. */
async function hourly(sql: postgres.Sql): Promise<void> {
  const job = JOBS.find((entry) => entry.kind === `blog.publish-due`)
  expect(job).toBeDefined()
  await job!.handler({ sql } as JobDeps)({ id: uuidV7() } as OutboxEvent)
}

Deno.test(`blog due: a given-up newsletter gets one new job, which mails once (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`)
    await giveUp(sql, id)

    await hourly(sql)

    expect(await waiting(sql, id)).toHaveLength(1)
    await run(sql, id)
    await run(sql, id)
    expect(await issues(sql, id)).toBe(1)
  })
})

Deno.test(`blog due: a job that waits or retries gets no second one (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`)
    await giveUp(sql, id)
    await hourly(sql)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(1)

    await sql`
      UPDATE outbox_events SET claimed_at = now(), attempt_count = 1,
        available_at = now() + interval '1 hour', last_error_code = 'BlogPostNotLiveError'
      WHERE aggregate_id = ${id} AND processed_at IS NULL
    `
    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(1)
  })
})

Deno.test(`blog due: only automatic posts left, one job queues them once (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    await channel(sql, `telegram`)
    const id = await publishPost(blog, maya, null)
    await sql`UPDATE blog_posts SET crossposted_at = now() WHERE id = ${id}`
    await age(sql, id, DAY_MINUTES)
    await giveUp(sql, id)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(1)
    await run(sql, id)
    await closeRun(sql, id, null)
    expect(await shares(sql, id)).toBe(1)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
  })
})

Deno.test(`blog due: a given-up run of a post live for 8 days gets no job (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    await channel(sql, `telegram`)
    const id = await publishPost(blog, maya, null)
    await age(sql, id, 8 * DAY_MINUTES)
    await giveUp(sql, id)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
  })
})

Deno.test(`blog due: a channel switched on after a run that succeeded posts nothing`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, null)
    await closeRun(sql, id, null)
    await channel(sql, `telegram`)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
    expect(await shares(sql, id)).toBe(0)
  })
})

Deno.test(`blog due: a given-up run followed by a success gets no job (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, null)
    await giveUp(sql, id)
    await enqueueJob(sql, BLOG_PUBLISH_JOB, id, { inMs: 0 })
    await closeRun(sql, id, null)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
  })
})

Deno.test(`blog due: the hourly run leaves a failed Dev.to copy alone (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, null)
    await closeRun(sql, id, null)
    await enqueueJob(sql, BLOG_CROSSPOST_JOB, id, { inMs: 0 })
    await sql`
      UPDATE outbox_events SET processed_at = now(), last_error_code = 'DevtoCrosspostError'
      WHERE aggregate_id = ${id} AND event_kind = ${BLOG_CROSSPOST_JOB}
    `

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
    await channel(sql, `telegram`)
    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
    expect(await shares(sql, id)).toBe(0)
  })
})

Deno.test(`blog due: a given-up run with newsletter and copy pending sends both (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    await channel(sql, `devto`)
    const id = await publishPost(blog, maya, `news`)
    await age(sql, id, DAY_MINUTES)
    await giveUp(sql, id)

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(1)
    await run(sql, id)
    expect(await issues(sql, id)).toBe(1)
    expect(await waiting(sql, id, BLOG_CROSSPOST_JOB)).toHaveLength(1)
  })
})

Deno.test(`blog due: at start an 8 day old post sends its copy, not its newsletter`, async () => {
  await scenario(async (sql, blog, maya) => {
    await channel(sql, `devto`)
    const id = await publishPost(blog, maya, `news`)
    await age(sql, id, 8 * DAY_MINUTES)
    await sql`DELETE FROM outbox_events`

    await hourly(sql)
    expect(await waiting(sql, id)).toHaveLength(0)
    expect(await queueDueBlogJobs(sql)).toBe(1)
    const log = await run(sql, id)

    expect(await waiting(sql, id, BLOG_CROSSPOST_JOB)).toHaveLength(1)
    expect(await issues(sql, id)).toBe(0)
    expect(await post(sql, id)).toMatchObject({ newsletterList: `news`, newsletterSentAt: null })
    expect(log.filter((line) => line.includes(`held`))).toHaveLength(1)
    await closeRun(sql, id, null)
    await sql`UPDATE blog_posts SET crossposted_at = now() WHERE id = ${id}`
    expect(await queueDueBlogJobs(sql)).toBe(0)
  })
})

Deno.test(`blog due: a given-up scheduled post gets a new run time, not an error (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const first = await publishPost(blog, maya, null, LATER())
    const second = await publishPost(blog, maya, null, LATER())
    await sql`
      UPDATE blog_posts SET publish_at = date_trunc('milliseconds', now()) - interval '1 hour'
      WHERE id = ${first}
    `
    await sql`
      UPDATE outbox_events o SET available_at = p.publish_at,
        aggregate_version = (extract(epoch FROM p.publish_at) * 1000)::bigint
      FROM blog_posts p WHERE p.id = o.aggregate_id AND p.id = ${first}
    `
    await giveUp(sql, first)
    await sql`DELETE FROM outbox_events WHERE aggregate_id = ${second}`

    expect(await queueDueBlogJobs(sql, { givenUpOnly: true })).toBe(2)
    expect(await waiting(sql, first)).toHaveLength(1)
    expect(await waiting(sql, second)).toHaveLength(1)
  })
})

Deno.test(`blog due: a future time a closed run holds gets one job at that time`, async () => {
  await scenario(async (sql, blog, maya) => {
    const at = LATER()
    const id = await publishPost(blog, maya, null, at)
    await giveUp(sql, id)

    expect(await queueDueBlogJobs(sql)).toBe(1)
    const [job] = await waiting(sql, id)
    expect(job?.availableAt).toEqual(at)
    expect(await queueDueBlogJobs(sql)).toBe(0)

    // A run before the time with none waiting (Run now) queues one past the held key too.
    await sql`DELETE FROM outbox_events WHERE aggregate_id = ${id} AND processed_at IS NULL`
    await run(sql, id)
    expect((await waiting(sql, id)).map((row) => row.availableAt)).toEqual([at])
  })
})

Deno.test(`blog due: two callers at once leave one job and no error (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`)
    await giveUp(sql, id)
    const calls: Promise<number>[] = []

    // Holds back every new job until both callers wait on a lock, so they overlap.
    await sql.begin(async (tx) => {
      await tx`LOCK TABLE outbox_events IN SHARE ROW EXCLUSIVE MODE`
      calls.push(queueDueBlogJobs(sql), queueDueBlogJobs(sql))
      for (let poll = 0; poll < 40; poll++) {
        const [{ blocked }] = await tx<{ blocked: number }[]>`
          SELECT COUNT(*)::int AS blocked FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
        `
        if (blocked === 2) break
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    })
    const queued = await Promise.all(calls)

    expect(await waiting(sql, id)).toHaveLength(1)
    expect(queued.sort()).toEqual([0, 1])
  })
})

Deno.test(`blog due: a newsletter is sent up to 7 days late and held after (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const sent = await publishPost(blog, maya, `news`)
    const held = await publishPost(blog, maya, `news`)
    await age(sql, sent, 7 * DAY_MINUTES - 1)
    await age(sql, held, 7 * DAY_MINUTES + 1)

    await run(sql, sent)
    await run(sql, held)

    expect(await issues(sql, sent)).toBe(1)
    expect(await issues(sql, held)).toBe(0)
  })
})

Deno.test(`blog due: a scheduled post published over 7 days late holds its newsletter`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`, LATER())
    await age(sql, id, 8 * DAY_MINUTES)

    await run(sql, id)

    expect(await issues(sql, id)).toBe(0)
    expect(await post(sql, id)).toMatchObject({
      status: `published`,
      newsletterList: `news`,
      newsletterSentAt: null,
    })
  })
})

Deno.test(`blog due: a held newsletter is not marked skipped while mail is off (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`)
    await age(sql, id, 8 * DAY_MINUTES)

    await run(sql, id, null)

    expect(await post(sql, id)).toMatchObject({
      newsletterList: `news`,
      newsletterSentAt: null,
      newsletterSkipped: false,
    })
  })
})

Deno.test(`blog due: publishing a held post again mails it once (#2669)`, async () => {
  await scenario(async (sql, blog, maya) => {
    const id = await publishPost(blog, maya, `news`)
    await age(sql, id, 8 * DAY_MINUTES)
    await run(sql, id)
    expect(await issues(sql, id)).toBe(0)
    const { version } = (await blog.get(id))!

    const draft = await blog.unpublish(id, version, maya)
    await blog.publish(id, draft.version, null, `news`, maya)
    await run(sql, id)
    await run(sql, id)

    expect(await issues(sql, id)).toBe(1)
  })
})
