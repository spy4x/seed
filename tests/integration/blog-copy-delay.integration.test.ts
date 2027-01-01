/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { OutboxEvent } from "@spy4x/server/outbox"
import {
  BLOG_CROSSPOST_JOB,
  BLOG_POST_JOBS,
  BLOG_PUBLISH_JOB,
  type BlogChannelFields,
  type BlogPostFields,
} from "@domain/blog"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import {
  PostgresSharingRepository,
  type SharingActor,
} from "@server/blog/postgres-sharing-repository.ts"
import { type AutoPoster, autoPostJob } from "@server/blog/auto-post.ts"
import { type HashnodePostClient, hashnodePoster } from "@server/blog/blog-post-hashnode-job.ts"
import { blogCrosspostJob, type BlogCrosspostSetup } from "@server/blog/blog-crosspost-job.ts"
import { blogPublishJob } from "@server/blog/blog-publish-job.ts"
import type postgres from "postgres"
import { withSchema } from "./demo.ts"

/**
 * Delayed full-copy scheduling (`copy_delay_days`) for Dev.to (`blog.crosspost`) and Hashnode
 * (`blog.post-hashnode`), plus `scheduledAt` on `PostgresSharingRepository.postSharing`.
 */

const SITE = `https://www.example.com`
const TOKEN = `fake-token-0123456789abcdef`
const DAY_MS = 24 * 60 * 60 * 1000

async function operator(sql: postgres.Sql): Promise<SharingActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
  `
  return { userId: id, requestId: `req-${id}` }
}

function postFields(slug: string, extra: Partial<BlogPostFields> = {}): BlogPostFields {
  return {
    title: `Post ${slug}`,
    slug,
    description: `About ${slug}.`,
    seoTitle: null,
    tldr: [],
    topic: null,
    coverUrl: null,
    coverAlt: null,
    authorUrl: null,
    intro: null,
    relatedFeature: null,
    bodyMd: `Hello.`,
    language: `en`,
    translationOf: null,
    ...extra,
  }
}

function channelFields(name: string, extra: Partial<BlogChannelFields> = {}): BlogChannelFields {
  return {
    name,
    kind: `devto`,
    address: `https://example.com/${name}`,
    utmSource: name,
    addUtm: true,
    autoPost: true,
    languages: [`en`, `de`],
    startsAt: null,
    ...extra,
  }
}

async function livePost(
  sql: postgres.Sql,
  actor: SharingActor,
  slug: string,
  publishedAt: Date,
  extra: Partial<BlogPostFields> = {},
): Promise<string> {
  const blog = new PostgresBlogRepository(sql)
  const id = uuidV7()
  await blog.create(id, postFields(slug, extra), actor)
  await blog.publish(id, 1, null, null, actor)
  await sql`UPDATE blog_posts SET published_at = ${publishedAt} WHERE id = ${id}`
  return id
}

async function runPublish(
  sql: postgres.Sql,
  postId: string,
  crosspost: BlogCrosspostSetup,
): Promise<void> {
  await blogPublishJob({
    sql,
    brand: { webAppUrl: `https://app.example.com` },
    setup: null,
    log: () => {},
    crosspost,
    siteUrl: SITE,
    fetch: async (input) => {
      const slug = String(input).split(`/`).pop()!
      const [row] = await sql<{ title: string }[]>`
        SELECT title FROM blog_posts WHERE slug = ${slug}
      `
      return new Response(`<h1>${row?.title}</h1>`)
    },
  })({ id: uuidV7(), aggregateId: postId, eventKind: BLOG_PUBLISH_JOB } as OutboxEvent)
}

function fakeDevto() {
  let finds = 0
  let creates = 0
  const setup: BlogCrosspostSetup = {
    siteUrl: SITE,
    client: {
      find: () => {
        finds++
        return Promise.resolve({ success: true as const, output: null, error: `` as const })
      },
      create: () => {
        creates++
        return Promise.resolve({
          success: true as const,
          output: { id: 1, url: `https://dev.to/seed/1` },
          error: `` as const,
        })
      },
    },
  }
  return { setup, finds: () => finds, creates: () => creates }
}

function fakeHashnode(
  failOnce = false,
): { poster: AutoPoster; finds: () => number; posts: () => number } {
  let finds = 0
  let posts = 0
  let shouldFail = failOnce
  const client: HashnodePostClient = {
    find: () => {
      finds++
      return Promise.resolve({ success: true as const, output: null })
    },
    publish: () => {
      posts++
      if (shouldFail) {
        shouldFail = false
        return Promise.resolve({ success: false as const, error: `Hashnode answered 503` })
      }
      return Promise.resolve({
        success: true as const,
        output: { url: `https://seed.hashnode.dev/1` },
      })
    },
  }
  return { poster: hashnodePoster(client, TOKEN), finds: () => finds, posts: () => posts }
}

function expectClose(actual: Date, expectedMs: number, toleranceMs = 2000): void {
  expect(Math.abs(actual.getTime() - expectedMs)).toBeLessThan(toleranceMs)
}

Deno.test(`copy delay: Dev.to and Hashnode wait from published_at while Telegram stays immediate`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const devtoCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`devto`, { kind: `devto`, copyDelayDays: 2 }),
      maya,
    )
    const hashnodeCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`hashnode`, { kind: `hashnode`, copyDelayDays: 5 }),
      maya,
    )
    const telegramCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`telegram`, { kind: `telegram`, address: `https://t.me/seednews` }),
      maya,
    )
    const publishedAt = new Date(Date.now() - 60_000)
    const postId = await livePost(sql, maya, `separate-delays`, publishedAt)
    const devto = fakeDevto()
    await runPublish(sql, postId, devto.setup)

    const [devtoJob] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${postId}
        AND processed_at IS NULL
    `
    const [hashnodeShare] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${postId} AND channel_id = ${hashnodeCh.id}
    `
    const [hashnodeJob] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hashnodeShare.id}
        AND processed_at IS NULL
    `
    const [telegramShare] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${postId} AND channel_id = ${telegramCh.id}
    `
    const [telegramJob] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.telegram} AND aggregate_id = ${telegramShare.id}
        AND processed_at IS NULL
    `
    expectClose(devtoJob.availableAt, publishedAt.getTime() + 2 * DAY_MS)
    expectClose(hashnodeJob.availableAt, publishedAt.getTime() + 5 * DAY_MS)
    expectClose(telegramJob.availableAt, Date.now(), 10_000)

    const read = await sharing.postSharing(postId)
    expect(read?.scheduled.get(devtoCh.id)).toBe(devtoJob.availableAt.toISOString())
    expect(read?.scheduled.get(hashnodeCh.id)).toBe(hashnodeJob.availableAt.toISOString())
    expect(read?.scheduled.get(telegramCh.id)).toBeUndefined()
  })
})

Deno.test(`copy delay: early runs on Dev.to and Hashnode do not post and re-queue for due time`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    await sharing.createChannel(
      uuidV7(),
      channelFields(`devto`, { kind: `devto`, copyDelayDays: 3 }),
      maya,
    )
    const hashnodeCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`hashnode`, { kind: `hashnode`, copyDelayDays: 3 }),
      maya,
    )
    const publishedAt = new Date(Date.now() - 60_000)
    const postId = await livePost(sql, maya, `early-runs`, publishedAt)
    const devto = fakeDevto()
    await runPublish(sql, postId, devto.setup)

    const [devtoJob] = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${postId}
        AND processed_at IS NULL
    `
    const [hashnodeShare] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${postId} AND channel_id = ${hashnodeCh.id}
    `
    const [hashnodeJob] = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hashnodeShare.id}
        AND processed_at IS NULL
    `

    await sql`UPDATE outbox_events SET available_at = now() WHERE id IN ${
      sql([devtoJob.id, hashnodeJob.id])
    }`
    await blogCrosspostJob({ sql, setup: devto.setup, log: () => {} })({
      id: devtoJob.id,
      aggregateId: postId,
      eventKind: BLOG_CROSSPOST_JOB,
    } as OutboxEvent)
    const hashnode = fakeHashnode()
    await autoPostJob(`hashnode`, { sql, siteUrl: SITE, poster: hashnode.poster, log: () => {} })({
      id: hashnodeJob.id,
      aggregateId: hashnodeShare.id,
      eventKind: BLOG_POST_JOBS.hashnode,
    } as OutboxEvent)
    await sql`UPDATE outbox_events SET processed_at = now() WHERE id IN ${
      sql([devtoJob.id, hashnodeJob.id])
    }`

    expect(devto.finds()).toBe(0)
    expect(devto.creates()).toBe(0)
    expect(hashnode.posts()).toBe(0)
    const [p] = await sql<{ crosspostedAt: Date | null }[]>`
      SELECT crossposted_at FROM blog_posts WHERE id = ${postId}
    `
    expect(p.crosspostedAt).toBeNull()
    const [hs] = await sql<{ status: string; attempted: boolean; error: string | null }[]>`
      SELECT status, post_attempted_at IS NOT NULL AS attempted, error
      FROM blog_post_shares WHERE id = ${hashnodeShare.id}
    `
    expect(hs).toEqual({ status: `todo`, attempted: false, error: null })

    const [requeuedDevto] = await sql<{ id: string; availableAt: Date }[]>`
      SELECT id, available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${postId}
        AND processed_at IS NULL
    `
    const [requeuedHashnode] = await sql<{ id: string; availableAt: Date }[]>`
      SELECT id, available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hashnodeShare.id}
        AND processed_at IS NULL
    `
    expect(requeuedDevto.id).not.toBe(devtoJob.id)
    expect(requeuedHashnode.id).not.toBe(hashnodeJob.id)
    expectClose(requeuedDevto.availableAt, publishedAt.getTime() + 3 * DAY_MS)
    expectClose(requeuedHashnode.availableAt, publishedAt.getTime() + 3 * DAY_MS)

    // Once due, both send once.
    await sql`UPDATE blog_posts SET published_at = now() - interval '4 days' WHERE id = ${postId}`
    await blogCrosspostJob({ sql, setup: devto.setup, log: () => {} })({
      id: requeuedDevto.id,
      aggregateId: postId,
      eventKind: BLOG_CROSSPOST_JOB,
    } as OutboxEvent)
    await autoPostJob(`hashnode`, { sql, siteUrl: SITE, poster: hashnode.poster, log: () => {} })({
      id: requeuedHashnode.id,
      aggregateId: hashnodeShare.id,
      eventKind: BLOG_POST_JOBS.hashnode,
    } as OutboxEvent)
    expect(devto.finds()).toBe(1)
    expect(devto.creates()).toBe(1)
    expect(hashnode.posts()).toBe(1)
  })
})

Deno.test(`copy delay: late queueing uses published_at and zero or past-due queues immediately`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const hashnodeCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`hashnode`, { kind: `hashnode`, copyDelayDays: 3 }),
      maya,
    )
    const devtoCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`devto`, { kind: `devto`, copyDelayDays: 3 }),
      maya,
    )
    const devto = fakeDevto()

    // 1 day late on 3-day delay → 2 days ahead.
    const pub1 = new Date(Date.now() - DAY_MS)
    const post1 = await livePost(sql, maya, `late-1d`, pub1)
    await runPublish(sql, post1, devto.setup)
    const [d1] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${post1}
        AND processed_at IS NULL
    `
    const [hs1] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${post1} AND channel_id = ${hashnodeCh.id}
    `
    const [h1] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hs1.id}
        AND processed_at IS NULL
    `
    expectClose(d1.availableAt, pub1.getTime() + 3 * DAY_MS)
    expectClose(h1.availableAt, pub1.getTime() + 3 * DAY_MS)

    // 4 days late on 3-day delay → immediate.
    const pub4 = new Date(Date.now() - 4 * DAY_MS)
    const post4 = await livePost(sql, maya, `late-4d`, pub4)
    await runPublish(sql, post4, devto.setup)
    const [d4] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${post4}
        AND processed_at IS NULL
    `
    const [hs4] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${post4} AND channel_id = ${hashnodeCh.id}
    `
    const [h4] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hs4.id}
        AND processed_at IS NULL
    `
    expectClose(d4.availableAt, Date.now(), 10_000)
    expectClose(h4.availableAt, Date.now(), 10_000)

    // retryShare before due holds the delay on both Dev.to and Hashnode.
    await sql`UPDATE outbox_events SET processed_at = now() WHERE aggregate_id IN ${
      sql([post1, hs1.id])
    }`
    await sharing.retryShare(post1, devtoCh.id, maya)
    await sharing.retryShare(post1, hashnodeCh.id, maya)
    const [rd1] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${post1}
        AND processed_at IS NULL
    `
    const [rh1] = await sql<{ availableAt: Date }[]>`
      SELECT available_at FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hs1.id}
        AND processed_at IS NULL
    `
    expectClose(rd1.availableAt, pub1.getTime() + 3 * DAY_MS)
    expectClose(rh1.availableAt, pub1.getTime() + 3 * DAY_MS)
  })
})

Deno.test(`copy delay: retry after failure once due sends once with lookup protection`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const hashnodeCh = await sharing.createChannel(
      uuidV7(),
      channelFields(`hashnode`, { kind: `hashnode`, copyDelayDays: 3 }),
      maya,
    )
    const postId = await livePost(sql, maya, `retry-after-due`, new Date(Date.now() - 4 * DAY_MS))
    const devto = fakeDevto()
    await runPublish(sql, postId, devto.setup)
    const [hs] = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${postId} AND channel_id = ${hashnodeCh.id}
    `
    const [job] = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE event_kind = ${BLOG_POST_JOBS.hashnode} AND aggregate_id = ${hs.id}
        AND processed_at IS NULL
    `
    const hashnode = fakeHashnode(true)
    const handler = autoPostJob(`hashnode`, {
      sql,
      siteUrl: SITE,
      poster: hashnode.poster,
      log: () => {},
    })
    await expect(handler({
      id: job.id,
      aggregateId: hs.id,
      eventKind: BLOG_POST_JOBS.hashnode,
    } as OutboxEvent)).rejects.toThrow()
    // Second try succeeds.
    await handler({
      id: uuidV7(),
      aggregateId: hs.id,
      eventKind: BLOG_POST_JOBS.hashnode,
    } as OutboxEvent)
    expect(hashnode.posts()).toBe(2)
    const [after] = await sql<{ status: string }[]>`
      SELECT status FROM blog_post_shares WHERE id = ${hs.id}
    `
    expect(after.status).toBe(`posted`)
  })
})

Deno.test(`copy delay: scheduledAt only matches the single waiting copy and clears on cancel, claim, retry or error`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    // "z-first" sorts after "a-second" by lower(name), but created_at puts z-first first.
    const firstDevto = await sharing.createChannel(
      uuidV7(),
      channelFields(`z-first`, { kind: `devto`, copyDelayDays: 3 }),
      maya,
    )
    const secondDevto = await sharing.createChannel(
      uuidV7(),
      channelFields(`a-second`, { kind: `devto`, copyDelayDays: 3 }),
      maya,
    )
    const zeroDevto = await sharing.createChannel(
      uuidV7(),
      channelFields(`zero`, { kind: `devto`, copyDelayDays: 0 }),
      maya,
    )
    const publishedAt = new Date(Date.now() - 60_000)
    const postId = await livePost(sql, maya, `sched-check`, publishedAt)
    const devto = fakeDevto()
    await runPublish(sql, postId, devto.setup)

    const [job] = await sql<{ id: string; availableAt: Date }[]>`
      SELECT id, available_at FROM outbox_events
      WHERE event_kind = ${BLOG_CROSSPOST_JOB} AND aggregate_id = ${postId}
        AND processed_at IS NULL
    `
    const read = await sharing.postSharing(postId)
    expect(read?.scheduled.get(firstDevto.id)).toBe(job.availableAt.toISOString())
    expect(read?.scheduled.get(secondDevto.id)).toBeUndefined()
    expect(read?.scheduled.get(zeroDevto.id)).toBeUndefined()

    // Translation never gets Dev.to scheduledAt.
    const translationId = await livePost(
      sql,
      maya,
      `sched-check-de`,
      publishedAt,
      { language: `de`, translationOf: postId },
    )
    expect((await sharing.postSharing(translationId))?.scheduled.size).toBe(0)

    // Claimed (running) clears scheduledAt.
    await sql`UPDATE outbox_events SET claimed_at = now() WHERE id = ${job.id}`
    expect((await sharing.postSharing(postId))?.scheduled.get(firstDevto.id)).toBeUndefined()
    await sql`UPDATE outbox_events SET claimed_at = NULL WHERE id = ${job.id}`

    // Retrying failure clears scheduledAt.
    await sql`UPDATE outbox_events SET attempt_count = 1, last_error_code = 'ERR' WHERE id = ${job.id}`
    expect((await sharing.postSharing(postId))?.scheduled.get(firstDevto.id)).toBeUndefined()
    await sql`UPDATE outbox_events SET attempt_count = 0, last_error_code = NULL WHERE id = ${job.id}`

    // Cancelled clears scheduledAt.
    await sql`UPDATE outbox_events SET processed_at = now(), cancelled_at = now() WHERE id = ${job.id}`
    expect((await sharing.postSharing(postId))?.scheduled.get(firstDevto.id)).toBeUndefined()

    // Due-now clears scheduledAt.
    await sql`
      UPDATE outbox_events
      SET processed_at = NULL, cancelled_at = NULL, available_at = now() - interval '1 second'
      WHERE id = ${job.id}
    `
    expect((await sharing.postSharing(postId))?.scheduled.get(firstDevto.id)).toBeUndefined()
    await sql`UPDATE outbox_events SET processed_at = now() WHERE id = ${job.id}`
  })
})
