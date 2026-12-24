/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BLOG_VIDEO_AUDIT_KINDS,
  type BlogChannelKind,
  type BlogPostFields,
  PostVideoKind,
  PostVideoSendStatus,
  PostVideoStatus,
} from "@domain/blog"
import { UserRole } from "@domain/identity"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { postVideoRows } from "@server/blog/post-videos.ts"
import { blogVideoSendJob, type VideoSendInput } from "@server/blog/blog-video-send-job.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createBlogVideoApproval } from "../../apps/api/services/blog-video-approval.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * A cut's captions and thumbnail against a real Postgres: which cut states take a new
 * file, what a replace does to an approval, which stored objects are kept, queued for deletion or
 * deleted, and that the `blog.video-send` job hands the kept keys to the sender. The file store is
 * an in-memory fake. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in
 * docs/handoff.md); it fails when they are missing rather than skipping.
 */

const VIDEO = PostVideoKind.VIDEO
const KINDS = {
  [VIDEO]: new Set<BlogChannelKind>([`telegram`]),
  [PostVideoKind.SHORT]: new Set<BlogChannelKind>(),
}
const AT = new Date(`2030-03-01T09:00:00.000Z`)
const VTT = { bytes: new TextEncoder().encode(`WEBVTT\n`), contentType: `text/vtt` }
const PNG = { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), contentType: `image/png` }

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_video_assets_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A file store in memory: what it holds, and every key it deleted. */
function fakeFiles() {
  const stored = new Map<string, Uint8Array>()
  const deleted: string[] = []
  return {
    stored,
    deleted,
    put: (key: string, bytes: Uint8Array) => (stored.set(key, bytes), Promise.resolve()),
    delete: (key: string) => (stored.delete(key), deleted.push(key), Promise.resolve()),
    readRange: () => Promise.resolve(null),
  }
}

/** An operator, a post with a draft video at cut 1, a Telegram channel, the store and service. */
async function setup(sql: postgres.Sql) {
  const [{ id: userId }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', ${UserRole.OPERATOR} FROM auth_user RETURNING id
  `
  const postId = uuidV7()
  const fields: BlogPostFields = {
    title: `Post`,
    slug: `post-${postId.slice(-8)}`,
    description: `About it.`,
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
  }
  const actor = { userId, requestId: `req-${postId}` }
  await new PostgresBlogRepository(sql).create(postId, fields, actor)
  await sql`
    UPDATE blog_posts SET status = 'published', publish_at = now(), published_at = now()
    WHERE id = ${postId}
  `
  const video = await sql.begin((tx) =>
    postVideoRows(tx).upsertCompleted({
      postId,
      kind: VIDEO,
      fileKey: `blog/videos/${postId}/${uuidV7()}.mp4`,
      contentType: `video/mp4`,
      size: 1000,
    })
  )
  const channelId = uuidV7()
  await sql`
    INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
    VALUES (${channelId}, 'Telegram', 'telegram', ${`https://example.com/${channelId}`},
      ${`telegram-${channelId.slice(-6)}`}, ${[`en`]})
  `
  const files = fakeFiles()
  const approval = createBlogVideoApproval({
    db: new AppDbBase({ sql }),
    sql,
    files,
    channelKinds: KINDS,
  })
  return { postId, videoId: video.id, actor, approval, files }
}

type Context = Awaited<ReturnType<typeof setup>>

async function approve({ approval, postId, actor }: Context): Promise<void> {
  await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
}

/** The error code a call was refused with, or `null` when it answered. */
async function refusal(call: Promise<unknown>): Promise<string | null> {
  return await call.then(() => null, (error) => (error as { code: string }).code)
}

async function videoRow(sql: postgres.Sql, videoId: string) {
  const [row] = await sql<
    {
      status: number
      cutVersion: number
      approvedAt: Date | null
      captionsKey: string | null
      thumbnailKey: string | null
    }[]
  >`
    SELECT status, cut_version, approved_at, captions_key, thumbnail_key
    FROM post_videos WHERE id = ${videoId}
  `
  return row
}

async function queuedDeletions(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM file_deletions WHERE object_key LIKE 'blog/videos/%' ORDER BY object_key
  `
  return rows.map((r) => r.objectKey)
}

async function sendStatuses(sql: postgres.Sql): Promise<number[]> {
  const rows = await sql<{ status: number }[]>`SELECT status FROM post_video_sends`
  return rows.map((r) => r.status)
}

async function auditKinds(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ eventKind: string }[]>`
    SELECT event_kind FROM audit_events WHERE event_kind LIKE 'blog.video_%' ORDER BY id
  `
  return rows.map((r) => r.eventKind)
}

Deno.test(`assets: a post that does not exist is refused with POST_NOT_FOUND and nothing is stored`, async () => {
  await withSchema(async (sql) => {
    const { approval, actor, files } = await setup(sql)
    const missing = uuidV7()

    expect(await refusal(approval.replaceAsset(missing, VIDEO, `captions`, VTT, actor))).toBe(
      `POST_NOT_FOUND`,
    )
    expect([...files.stored.keys(), ...files.deleted]).toEqual([])
  })
})

Deno.test(`assets: a post without a cut of that kind is refused with VIDEO_NOT_FOUND and the new object is deleted`, async () => {
  await withSchema(async (sql) => {
    const { approval, postId, actor, files } = await setup(sql)

    expect(
      await refusal(approval.replaceAsset(postId, PostVideoKind.SHORT, `thumbnail`, PNG, actor)),
    ).toBe(`VIDEO_NOT_FOUND`)
    expect(files.stored.size).toBe(0)
    expect(files.deleted).toHaveLength(1)
  })
})

Deno.test(`assets: a draft takes the new thumbnail, stays a draft at its cut, and its old one is queued for deletion`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor, files } = context
    const old = `blog/videos/${postId}/${uuidV7()}.jpg`
    await sql`UPDATE post_videos SET thumbnail_key = ${old} WHERE id = ${videoId}`

    const { video } = await approval.replaceAsset(postId, VIDEO, `thumbnail`, PNG, actor)

    const [key] = [...files.stored.keys()]
    expect(key).toMatch(new RegExp(`^blog/videos/${postId}/[0-9a-f-]{36}\\.png$`))
    expect(await videoRow(sql, videoId)).toEqual({
      status: PostVideoStatus.DRAFT,
      cutVersion: 1,
      approvedAt: null,
      captionsKey: null,
      thumbnailKey: key,
    })
    expect([video.captions, video.thumbnail]).toEqual([false, true])
    expect(await queuedDeletions(sql)).toEqual([old])
    expect(await auditKinds(sql)).toEqual([BLOG_VIDEO_AUDIT_KINDS.thumbnailReplaced])
  })
})

Deno.test(`assets: a second captions upload keeps the second key and queues the first for deletion`, async () => {
  await withSchema(async (sql) => {
    const { approval, postId, videoId, actor, files } = await setup(sql)

    await approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor)
    const [first] = [...files.stored.keys()]
    await approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor)
    const [, second] = [...files.stored.keys()]

    expect(second).toMatch(/\.vtt$/)
    expect((await videoRow(sql, videoId)).captionsKey).toBe(second)
    expect(await queuedDeletions(sql)).toEqual([first])
  })
})

Deno.test(`assets: replace after approval needs a new approval: the cut becomes a draft and its queued sends are withdrawn`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor, files } = context
    await approve(context)

    const { video } = await approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor)

    const row = await videoRow(sql, videoId)
    expect([row.status, row.approvedAt, row.cutVersion]).toEqual([PostVideoStatus.DRAFT, null, 1])
    expect(row.captionsKey).toBe([...files.stored.keys()][0])
    expect(video.status).toBe(PostVideoStatus.DRAFT)
    expect(await sendStatuses(sql)).toEqual([PostVideoSendStatus.WITHDRAWN])
    expect(await auditKinds(sql)).toEqual([
      BLOG_VIDEO_AUDIT_KINDS.approved,
      BLOG_VIDEO_AUDIT_KINDS.captionsReplaced,
    ])
  })
})

Deno.test(`assets: an approved cut a channel already sent is refused with VIDEO_ALREADY_SENT, unchanged, and the new object deleted`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor, files } = context
    await approve(context)
    await sql`UPDATE post_video_sends SET status = ${PostVideoSendStatus.SENT}`
    const before = await videoRow(sql, videoId)

    expect(await refusal(approval.replaceAsset(postId, VIDEO, `thumbnail`, PNG, actor))).toBe(
      `VIDEO_ALREADY_SENT`,
    )
    expect(await videoRow(sql, videoId)).toEqual(before)
    expect(before.status).toBe(PostVideoStatus.APPROVED)
    expect(files.stored.size).toBe(0)
    expect(files.deleted).toHaveLength(1)
  })
})

Deno.test(`assets: a published cut is refused with VIDEO_ALREADY_SENT, unchanged, and the new object deleted`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor, files } = context
    await approve(context)
    await sql`UPDATE post_videos SET status = ${PostVideoStatus.PUBLISHED} WHERE id = ${videoId}`
    const before = await videoRow(sql, videoId)

    expect(await refusal(approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor))).toBe(
      `VIDEO_ALREADY_SENT`,
    )
    expect(await videoRow(sql, videoId)).toEqual(before)
    expect(files.stored.size).toBe(0)
    expect(files.deleted).toHaveLength(1)
  })
})

Deno.test(`assets: the send job hands the sender exactly the captions and thumbnail uploaded before approval`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, actor, files } = context
    await approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor)
    await approval.replaceAsset(postId, VIDEO, `thumbnail`, PNG, actor)
    const [captionsKey, thumbnailKey] = [...files.stored.keys()]
    await approve(context)
    const [send] = await sql<{ id: string }[]>`SELECT id FROM post_video_sends`
    const calls: VideoSendInput[] = []
    const job = blogVideoSendJob({
      sql,
      senders: {
        telegram: (input) => (calls.push(input), Promise.resolve({ url: `https://t.me/x/1` })),
      },
    })

    await job({ aggregateId: send.id } as Parameters<typeof job>[0])

    expect(captionsKey).toMatch(/\.vtt$/)
    expect(thumbnailKey).toMatch(/\.png$/)
    expect(calls.map((c) => [c.video.captionsKey, c.video.thumbnailKey])).toEqual([
      [captionsKey, thumbnailKey],
    ])
  })
})
