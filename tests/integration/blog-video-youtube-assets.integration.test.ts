/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BLOG_VIDEO_SEND_JOB,
  type BlogChannelKind,
  type BlogPostFields,
  PostVideoKind,
  PostVideoSendStatus,
} from "@domain/blog"
import { UserRole } from "@domain/identity"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { postVideoSendRows } from "@server/blog/post-video-sends.ts"
import { postVideoRows } from "@server/blog/post-videos.ts"
import { blogVideoSendJob } from "@server/blog/blog-video-send-job.ts"
import { youtubeVideoSender } from "@server/blog/blog-video-youtube.ts"
import type { ServerFiles } from "@server/files/files.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Integration tests for YouTube captions and thumbnail persistence and retry idempotency
 * against a real Postgres. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`; fails loudly when
 * missing.
 */

const VIDEO = PostVideoKind.VIDEO
const AT = new Date(`2030-03-01T09:00:00.000Z`)
const UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=session-123`
const VIDEO_ID = `ytAsset1234`
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`
const VIDEO_BYTES = new TextEncoder().encode(`0123456789`)
const VTT_BYTES = new TextEncoder().encode(`WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n`)
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])
const CAPTIONS_URL = `https://www.googleapis.com/upload/youtube/v3/captions`
const THUMBNAIL_URL = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set`

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_video_yt_assets_${uuidV7().replaceAll(`-`, ``)}`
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

async function setupApprovedVideoWithAssets(sql: postgres.Sql) {
  const [{ id: userId }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', ${UserRole.OPERATOR} FROM auth_user RETURNING id
  `
  const postId = uuidV7()
  const fields: BlogPostFields = {
    title: `Post with assets`,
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

  const fileKey = `blog/videos/${postId}/video.mp4`
  const captionsKey = `blog/videos/${postId}/captions.vtt`
  const thumbnailKey = `blog/videos/${postId}/thumb.jpg`

  await sql.begin((tx) =>
    postVideoRows(tx).upsertCompleted({
      postId,
      kind: VIDEO,
      fileKey,
      contentType: `video/mp4`,
      size: VIDEO_BYTES.length,
    })
  )
  await sql`
    UPDATE post_videos SET captions_key = ${captionsKey}, thumbnail_key = ${thumbnailKey}
    WHERE post_id = ${postId} AND kind = ${VIDEO}
  `

  const channelId = uuidV7()
  await sql`
    INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
    VALUES (${channelId}, ${`youtube ${channelId.slice(-6)}`}, 'youtube',
      ${`https://example.com/${channelId}`}, ${`youtube-${channelId.slice(-6)}`}, ${[`en`]})
  `

  await sql.begin((tx) =>
    postVideoSendRows(tx).approve(
      postId,
      VIDEO,
      { cutVersion: 1, publishAt: AT },
      new Set<BlogChannelKind>([`youtube`]),
      actor,
    )
  )

  const [send] = await sql<{ id: string }[]>`
    SELECT id FROM post_video_sends WHERE channel_id = ${channelId}
  `

  const store: Record<string, Uint8Array> = {
    [fileKey]: VIDEO_BYTES,
    [captionsKey]: VTT_BYTES,
    [thumbnailKey]: JPEG_BYTES,
  }
  const files: Pick<ServerFiles, `readRange`> = {
    readRange(key, pick) {
      const bytes = store[key]
      if (!bytes) return Promise.resolve(null)
      const range = pick(bytes.length)
      if (range === null) {
        return Promise.resolve({ size: bytes.length, range: null, bytes: new Uint8Array() })
      }
      return Promise.resolve({
        size: bytes.length,
        range,
        bytes: bytes.slice(range.start, range.end + 1),
      })
    },
  }

  return { sendId: send.id, files }
}

function makeEvent(sendId: string, attemptCount: number) {
  return {
    id: uuidV7(),
    eventKind: BLOG_VIDEO_SEND_JOB,
    aggregateType: BLOG_VIDEO_SEND_JOB,
    aggregateId: sendId,
    aggregateVersion: `1`,
    payload: {},
    attemptCount,
    availableAt: AT,
    createdAt: AT,
  }
}

Deno.test(`retry after captions_sent_at leaves one captions track and settles SENT`, async () => {
  await withSchema(async (sql) => {
    const { sendId, files } = await setupApprovedVideoWithAssets(sql)
    let captionCalls = 0
    let thumbnailCalls = 0
    let videoUploadCalls = 0
    let failThumbnail = true

    const fetch: typeof globalThis.fetch = (input) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.startsWith(`https://oauth2.googleapis.com/token`)) {
        return Promise.resolve(
          new Response(JSON.stringify({ access_token: `tok-1`, expires_in: 3600 }), {
            status: 200,
            headers: { "content-type": `application/json` },
          }),
        )
      }
      if (url.startsWith(`https://www.googleapis.com/upload/youtube/v3/videos`)) {
        if (url.includes(`upload_id=`)) {
          const req = input instanceof Request ? input : null
          if (req?.headers.get(`content-range`)?.startsWith(`bytes */`)) {
            return Promise.resolve(new Response(null, { status: 308 }))
          }
          videoUploadCalls++
          return Promise.resolve(
            new Response(JSON.stringify({ id: VIDEO_ID }), {
              status: 200,
              headers: { "content-type": `application/json` },
            }),
          )
        }
        return Promise.resolve(
          new Response(null, { status: 200, headers: { location: UPLOAD_URL } }),
        )
      }
      if (url.startsWith(CAPTIONS_URL)) {
        captionCalls++
        return Promise.resolve(
          new Response(JSON.stringify({ id: `cap-${captionCalls}` }), {
            status: 200,
            headers: { "content-type": `application/json` },
          }),
        )
      }
      if (url.startsWith(THUMBNAIL_URL)) {
        thumbnailCalls++
        if (failThumbnail) {
          return Promise.resolve(new Response(`temporary`, { status: 503 }))
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [{ default: { url: `https://i.ytimg.com/vi/${VIDEO_ID}/default.jpg` } }],
            }),
            { status: 200, headers: { "content-type": `application/json` } },
          ),
        )
      }
      throw new Error(`Unexpected URL: ${url}`)
    }

    const job = blogVideoSendJob({
      sql,
      senders: {
        youtube: youtubeVideoSender({
          clientId: `cid`,
          clientSecret: `csec`,
          refreshToken: `rtok`,
          files,
          siteUrl: `https://example.com`,
          fetch,
          sleep: () => Promise.resolve(),
        }),
      },
    })

    // First attempt: uploads video + captions, then thumbnail fails with transient 503.
    await expect(job(makeEvent(sendId, 1))).rejects.toThrow()
    const [mid] = await sql<{
      status: number
      externalVideoId: string | null
      captionsSentAt: Date | null
      thumbnailSentAt: Date | null
    }[]>`
      SELECT status, external_video_id, captions_sent_at, thumbnail_sent_at
      FROM post_video_sends WHERE id = ${sendId}
    `
    expect(mid.status).toBe(PostVideoSendStatus.QUEUED)
    expect(mid.externalVideoId).toBe(VIDEO_ID)
    expect(mid.captionsSentAt).not.toBeNull()
    expect(mid.thumbnailSentAt).toBeNull()

    // Second attempt: skips video & captions, uploads thumbnail only, settles SENT.
    failThumbnail = false
    await job(makeEvent(sendId, 2))
    const [after] = await sql<{
      status: number
      url: string | null
      externalVideoId: string | null
      captionsSentAt: Date | null
      thumbnailSentAt: Date | null
    }[]>`
      SELECT status, url, external_video_id, captions_sent_at, thumbnail_sent_at
      FROM post_video_sends WHERE id = ${sendId}
    `
    expect(after.status).toBe(PostVideoSendStatus.SENT)
    expect(after.url).toBe(WATCH_URL)
    expect(after.externalVideoId).toBe(VIDEO_ID)
    expect(after.captionsSentAt).not.toBeNull()
    expect(after.thumbnailSentAt).not.toBeNull()
    expect(videoUploadCalls).toBe(1)
    expect(captionCalls).toBe(1)
    expect(thumbnailCalls).toBeGreaterThanOrEqual(2)
  })
})

Deno.test(`markCaptionsSent and markThumbnailSent are no-ops on non-QUEUED rows`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await setupApprovedVideoWithAssets(sql)
    await sql`
      UPDATE post_video_sends SET status = ${PostVideoSendStatus.SENT}, url = ${WATCH_URL}
      WHERE id = ${sendId}
    `
    const rows = postVideoSendRows(sql)
    await rows.markCaptionsSent(sendId)
    await rows.markThumbnailSent(sendId)

    const [row] = await sql<{ captionsSentAt: Date | null; thumbnailSentAt: Date | null }[]>`
      SELECT captions_sent_at, thumbnail_sent_at FROM post_video_sends WHERE id = ${sendId}
    `
    expect(row.captionsSentAt).toBeNull()
    expect(row.thumbnailSentAt).toBeNull()
  })
})
