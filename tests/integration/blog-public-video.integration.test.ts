/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type BlogPostFields,
  PostVideoKind,
  PostVideoSendStatus,
  PostVideoStatus,
} from "@domain/blog"
import { UserRole } from "@domain/identity"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { readPublicPost, readPublicPostVideoThumbnail } from "@server/blog/public-blog.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Public blog video read predicates against a real Postgres database.
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`; fails loudly when missing.
 */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
const VTT = new TextEncoder().encode(
  `WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nHello from captions.\n`,
)
const YOUTUBE_ID = `dQw4w9WgXcQ`
const PAST = new Date(Date.now() - 3_600_000)
const FUTURE = new Date(Date.now() + 86_400_000)

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_public_video_test_${uuidV7().replaceAll(`-`, ``)}`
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

async function seedPost(
  sql: postgres.Sql,
  slug: string,
): Promise<{ postId: string; channelId: string }> {
  const [existing] = await sql<{ id: number }[]>`SELECT id FROM users LIMIT 1`
  let userId = existing?.id
  if (!userId) {
    const [{ id }] = await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id, first_name, last_name, role)
      SELECT id, 'Maya', 'Chen', ${UserRole.OPERATOR} FROM auth_user RETURNING id
    `
    userId = id
  }
  const [channel] = await sql<{ id: string }[]>`
    SELECT id FROM blog_channels WHERE kind = 'youtube' LIMIT 1
  `
  let channelId = channel?.id
  if (!channelId) {
    channelId = uuidV7()
    await sql`
      INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
      VALUES (${channelId}, 'Main YouTube', 'youtube', 'https://example.com/yt', 'youtube', ${[
      `en`,
    ]})
    `
  }
  const postId = uuidV7()
  const fields: BlogPostFields = {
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
    bodyMd: `Body.`,
    language: `en`,
    translationOf: null,
  }
  await new PostgresBlogRepository(sql).create(postId, fields, {
    userId,
    requestId: `req-${postId}`,
  })
  await sql`
    UPDATE blog_posts
    SET status = 'published', publish_at = ${PAST}, published_at = ${PAST}
    WHERE id = ${postId}
  `
  return { postId, channelId }
}

async function insertVideo(
  sql: postgres.Sql,
  opts: {
    postId: string
    channelId: string
    kind?: PostVideoKind
    status?: PostVideoStatus
    sendStatus?: PostVideoSendStatus
    cutVersion?: number
    sendCutVersion?: number
    externalVideoId?: string | null
    publishAt?: Date | null
    captionsKey?: string | null
    thumbnailKey?: string | null
    review?: unknown
    title?: string | null
    description?: string | null
  },
) {
  const videoId = uuidV7()
  const status = opts.status ?? PostVideoStatus.PUBLISHED
  const cutVersion = opts.cutVersion ?? 1
  await sql`
    INSERT INTO post_videos (
      id, post_id, kind, file_key, content_type, size, status, cut_version,
      title, description, captions_key, thumbnail_key, publish_at, approved_at, review
    ) VALUES (
      ${videoId}, ${opts.postId}, ${opts.kind ?? PostVideoKind.VIDEO},
      ${`blog/videos/${opts.postId}/${videoId}.mp4`}, 'video/mp4', 1000,
      ${status}, ${cutVersion},
      ${opts.title ?? `Video title`}, ${opts.description ?? `Video desc`},
      ${opts.captionsKey ?? null}, ${opts.thumbnailKey ?? null},
      ${opts.publishAt ?? PAST},
      ${status === PostVideoStatus.DRAFT ? null : PAST},
      ${opts.review ? sql.json(opts.review as postgres.JSONValue) : null}
    )
  `
  if (opts.sendStatus !== undefined || opts.externalVideoId !== undefined) {
    await sql`
      INSERT INTO post_video_sends (
        id, video_id, channel_id, cut_version, status, external_video_id, updated_at
      ) VALUES (
        ${uuidV7()}, ${videoId}, ${opts.channelId},
        ${opts.sendCutVersion ?? cutVersion},
        ${opts.sendStatus ?? PostVideoSendStatus.SENT},
        ${opts.externalVideoId === undefined ? YOUTUBE_ID : opts.externalVideoId},
        ${PAST}
      )
    `
  }
}

Deno.test(`public blog video predicates filter drafts, unsent, future, Shorts and bad ids`, async () => {
  await withSchema(async (sql) => {
    const files = new Map<string, Uint8Array>([
      [`caps.vtt`, VTT],
      [`thumb.png`, PNG],
      [`bad.txt`, new TextEncoder().encode(`<svg/>`)],
    ])
    const readFile = (key: string) => Promise.resolve(files.get(key) ?? null)

    // 1. Published long video with captions, review keeps, and PNG thumbnail.
    const live = await seedPost(sql, `live-video`)
    await insertVideo(sql, {
      postId: live.postId,
      channelId: live.channelId,
      sendStatus: PostVideoSendStatus.SENT,
      captionsKey: `caps.vtt`,
      thumbnailKey: `thumb.png`,
      review: { keeps: [{ start: 0, end: 42.4 }] },
    })
    const found = await readPublicPost(sql, `live-video`, undefined, readFile)
    expect(found?.post.video).toEqual({
      youtubeId: YOUTUBE_ID,
      title: `Video title`,
      description: `Video desc`,
      uploadDate: PAST.toISOString(),
      durationSeconds: 42,
      hasThumbnail: true,
      transcript: `Hello from captions.`,
    })
    const thumb = await readPublicPostVideoThumbnail(sql, readFile, `live-video`)
    expect(thumb).toEqual({ bytes: PNG, contentType: `image/png` })

    // 2. Draft video is never returned.
    const draft = await seedPost(sql, `draft-video`)
    await insertVideo(sql, {
      postId: draft.postId,
      channelId: draft.channelId,
      status: PostVideoStatus.DRAFT,
      sendStatus: PostVideoSendStatus.SENT,
      thumbnailKey: `thumb.png`,
    })
    expect((await readPublicPost(sql, `draft-video`, undefined, readFile))?.post.video).toBeNull()
    expect(await readPublicPostVideoThumbnail(sql, readFile, `draft-video`)).toBeNull()

    // 3. Approved-but-not-sent video is not returned.
    const queued = await seedPost(sql, `queued-video`)
    await insertVideo(sql, {
      postId: queued.postId,
      channelId: queued.channelId,
      status: PostVideoStatus.APPROVED,
      sendStatus: PostVideoSendStatus.QUEUED,
      thumbnailKey: `thumb.png`,
    })
    expect((await readPublicPost(sql, `queued-video`, undefined, readFile))?.post.video).toBeNull()
    expect(await readPublicPostVideoThumbnail(sql, readFile, `queued-video`)).toBeNull()

    // 4. Future publish_at video is not returned.
    const future = await seedPost(sql, `future-video`)
    await insertVideo(sql, {
      postId: future.postId,
      channelId: future.channelId,
      status: PostVideoStatus.APPROVED,
      sendStatus: PostVideoSendStatus.SENT,
      publishAt: FUTURE,
      thumbnailKey: `thumb.png`,
    })
    expect((await readPublicPost(sql, `future-video`, undefined, readFile))?.post.video).toBeNull()
    expect(await readPublicPostVideoThumbnail(sql, readFile, `future-video`)).toBeNull()

    // 5. Short (kind = 2) is not returned.
    const short = await seedPost(sql, `short-video`)
    await insertVideo(sql, {
      postId: short.postId,
      channelId: short.channelId,
      kind: PostVideoKind.SHORT,
      sendStatus: PostVideoSendStatus.SENT,
      thumbnailKey: `thumb.png`,
    })
    expect((await readPublicPost(sql, `short-video`, undefined, readFile))?.post.video).toBeNull()
    expect(await readPublicPostVideoThumbnail(sql, readFile, `short-video`)).toBeNull()

    // 6. Stale cut_version send is not returned.
    const stale = await seedPost(sql, `stale-cut`)
    await insertVideo(sql, {
      postId: stale.postId,
      channelId: stale.channelId,
      cutVersion: 2,
      sendCutVersion: 1,
      sendStatus: PostVideoSendStatus.SENT,
      thumbnailKey: `thumb.png`,
    })
    expect((await readPublicPost(sql, `stale-cut`, undefined, readFile))?.post.video).toBeNull()

    // 7. Non-PNG/JPEG thumbnail bytes return null.
    const badThumb = await seedPost(sql, `bad-thumb`)
    await insertVideo(sql, {
      postId: badThumb.postId,
      channelId: badThumb.channelId,
      sendStatus: PostVideoSendStatus.SENT,
      thumbnailKey: `bad.txt`,
    })
    expect(await readPublicPostVideoThumbnail(sql, readFile, `bad-thumb`)).toBeNull()
  })
})
