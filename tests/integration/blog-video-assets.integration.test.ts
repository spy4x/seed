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
 * an in-memory fake. Also a requested change to the cut: what it stores, blocks and records, and
 * what clears it. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in
 * docs/handoff.md); it fails when they are missing rather than skipping.
 */

const VIDEO = PostVideoKind.VIDEO
const SHORT = PostVideoKind.SHORT
const KINDS = {
  [VIDEO]: new Set<BlogChannelKind>([`telegram`]),
  [SHORT]: new Set<BlogChannelKind>(),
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
    readRange: (key: string) => {
      const bytes = stored.get(key)
      return Promise.resolve(bytes ? { size: bytes.length, range: null, bytes } : null)
    },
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
  const video = await newCut(sql, postId, VIDEO)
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

async function newCut(sql: postgres.Sql, postId: string, kind: PostVideoKind) {
  return await sql.begin((tx) =>
    postVideoRows(tx).upsertCompleted({
      postId,
      kind,
      fileKey: `blog/videos/${postId}/${uuidV7()}.mp4`,
      contentType: `video/mp4`,
      size: 1000,
    })
  )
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

const REVIEW = {
  recordingSeconds: 100,
  words: [{ start: 0, end: 1, text: `Hello` }],
  keeps: [{ start: 0, end: 100 }],
  cuts: [],
  chapters: [{ start: 0, title: `Start` }],
  shorts: [{ start: 20, end: 60, title: `The short` }],
  titles: [],
}
const CHANGES = {
  cutVersion: 1,
  cuts: [{ start: 5, end: 6, reason: `filler` as const }],
  short: { start: 10, end: 50 },
}
const CHANGED_LIST = {
  cuts: CHANGES.cuts,
  chapters: REVIEW.chapters,
  shorts: [{ start: 10, end: 50, title: `The short` }],
}

/** A post with both cuts as drafts, the long one with its review and a requested change. */
async function requestedChange(sql: postgres.Sql) {
  const context = await setup(sql)
  const { postId, actor, approval } = context
  await newCut(sql, postId, SHORT)
  await postVideoRows(sql).writeReview(postId, VIDEO, 1, REVIEW)
  const { video } = await approval.requestChanges(postId, VIDEO, CHANGES, actor)
  return { ...context, video }
}

/** The audit rows of requested and cancelled changes, oldest first. */
async function changeAudits(sql: postgres.Sql) {
  return await sql`
    SELECT event_kind, actor_user_id, entity_id, details FROM audit_events
    WHERE event_kind IN (${BLOG_VIDEO_AUDIT_KINDS.changesRequested},
      ${BLOG_VIDEO_AUDIT_KINDS.changesCancelled})
    ORDER BY id
  `
}

/** Resolves once a query of this test's database waits for a lock; fails after 10 seconds. */
async function lockWait(sql: postgres.Sql): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const rows = await sql`
      SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `
    if (rows.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`No query waited for the long video's row`)
}

for (const [name, arriving] of [[`video`, VIDEO], [`Short`, SHORT]] as const) {
  Deno.test(`changes: neither kind is approved while they are requested, until a new ${name} arrives`, async () => {
    await withSchema(async (sql) => {
      const { postId, actor, approval, video } = await requestedChange(sql)
      expect(video.changesRequested).toEqual(CHANGED_LIST)
      const approve = (kind: PostVideoKind, cutVersion: number) =>
        refusal(approval.approve(postId, kind, { cutVersion }, actor))
      expect(await approve(VIDEO, 2)).toBe(`VIDEO_CUT_CHANGED`)
      expect(await approve(VIDEO, 1)).toBe(`VIDEO_CHANGES_REQUESTED`)
      expect(await approve(SHORT, 1)).toBe(`VIDEO_CHANGES_REQUESTED`)

      await newCut(sql, postId, arriving)

      const { videos } = await approval.list(postId)
      expect(videos.map((v) => v.changesRequested)).toEqual([null, null])
      expect(await approve(VIDEO, videos[0].cutVersion)).toBeNull()
      expect(await approve(SHORT, videos[1].cutVersion)).toBeNull()
    })
  })
}

Deno.test(`changes: a second request replaces the first, and a review, text or captions sent again keep it`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await requestedChange(sql)
    await approval.requestChanges(postId, VIDEO, { ...CHANGES, cuts: [] }, actor)
    await postVideoRows(sql).writeReview(postId, VIDEO, 1, REVIEW)
    const text = { title: `Edited`, description: `Words`, chapters: [] }
    await approval.editDraft(postId, VIDEO, text, actor)
    const { video } = await approval.replaceAsset(postId, VIDEO, `captions`, VTT, actor)
    expect(video.changesRequested).toEqual({ ...CHANGED_LIST, cuts: [] })
  })
})

Deno.test(`changes: a cancel lets the cut be approved, and each write leaves one audit row without the list`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await requestedChange(sql)
    const { video } = await approval.cancelChanges(postId, VIDEO, actor)
    expect(video.changesRequested).toBeNull()
    // Nothing is requested any more, and never on a Short: both answer and write no audit row.
    await approval.cancelChanges(postId, VIDEO, actor)
    await approval.cancelChanges(postId, SHORT, actor)
    const row = {
      actorUserId: actor.userId,
      entityId: postId,
      details: { slug: `post-${postId.slice(-8)}`, kind: VIDEO, cutVersion: 1 },
    }
    expect([...await changeAudits(sql)]).toEqual([
      { eventKind: BLOG_VIDEO_AUDIT_KINDS.changesRequested, ...row },
      { eventKind: BLOG_VIDEO_AUDIT_KINDS.changesCancelled, ...row },
    ])
    expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 1 }, actor))).toBeNull()
  })
})

Deno.test(`changes: the requested edit list is read with its cut and recording length, until it is cancelled or a new cut arrives`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await requestedChange(sql)
    const find = (kind: PostVideoKind = VIDEO) =>
      postVideoRows(sql).findRequestedEditList(postId, kind)
    const ask = () => approval.requestChanges(postId, VIDEO, CHANGES, actor)
    const found = {
      cutVersion: 1,
      recordingSeconds: REVIEW.recordingSeconds,
      editList: CHANGED_LIST,
    }
    expect(await find()).toEqual(found)
    expect(await find(SHORT)).toBeNull()

    await approval.cancelChanges(postId, VIDEO, actor)
    expect(await find()).toBeNull()

    await ask()
    await newCut(sql, postId, SHORT)
    expect(await find()).toBeNull()

    await ask()
    expect(await find()).toEqual(found)
    await newCut(sql, postId, VIDEO)
    expect(await find()).toBeNull()
  })
})

Deno.test(`changes: a request is refused for the body, no cut, no draft, another cut, then no review`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await setup(sql)
    const ask = (kind: PostVideoKind, extra: Record<string, unknown> = {}) =>
      refusal(approval.requestChanges(postId, kind, { ...CHANGES, ...extra }, actor))
    expect(await ask(VIDEO, { extra: 1 })).toBe(`INVALID_REQUEST`)
    expect(await ask(SHORT)).toBe(`VIDEO_NOT_FOUND`)
    expect(await refusal(approval.cancelChanges(postId, SHORT, actor))).toBe(`VIDEO_NOT_FOUND`)
    await newCut(sql, postId, SHORT)
    expect(await ask(SHORT)).toBe(`VIDEO_NO_REVIEW`)
    expect(await ask(VIDEO)).toBe(`VIDEO_NO_REVIEW`)
    expect(await ask(VIDEO, { cutVersion: 2 })).toBe(`VIDEO_CUT_CHANGED`)
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    expect(await ask(VIDEO, { cutVersion: 2 })).toBe(`VIDEO_NOT_DRAFT`)
    await approval.withdraw(postId, VIDEO, actor)
    await postVideoRows(sql).writeReview(postId, VIDEO, 1, REVIEW)
    expect(await ask(VIDEO, { short: { start: 10, end: 20 } })).toBe(`INVALID_REQUEST`)
    expect(await changeAudits(sql)).toHaveLength(0)

    // The table holds the rule too: a request only on the long video's draft.
    const check = { constraint_name: `post_videos_changes_requested_check` }
    await expect(sql`UPDATE post_videos SET changes_requested = '{}' WHERE kind = ${SHORT}`)
      .rejects.toMatchObject(check)
    await expect(sql`
      UPDATE post_videos SET changes_requested = '{}', status = 2, approved_at = now()
      WHERE id = ${videoId}
    `).rejects.toMatchObject(check)
  })
})

Deno.test(`changes: a new Short and a Short's approval wait for the long video before locking their own row`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    await newCut(sql, postId, SHORT)
    for (
      const write of [
        () => newCut(sql, postId, SHORT),
        () => approval.approve(postId, SHORT, { cutVersion: 2 }, actor),
      ]
    ) {
      const waiting = await sql.begin(async (tx) => {
        await tx`SELECT 1 FROM post_videos WHERE post_id = ${postId} AND kind = ${VIDEO} FOR UPDATE`
        const written = write()
        await lockWait(sql)
        // Fails at once if the write already holds the Short's row.
        await tx`
          SELECT 1 FROM post_videos WHERE post_id = ${postId} AND kind = ${SHORT} FOR UPDATE NOWAIT
        `
        return { written }
      })
      await waiting.written
    }
  })
})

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

/** Sends the long cut's `thumb-1` and `thumb-2` as `video:send` does. */
async function sendCandidates(sql: postgres.Sql, { postId, files }: Context) {
  const keys = [`thumb-1`, `thumb-2`].map((name) => `blog/videos/${postId}/${name}.png`)
  for (const [index, key] of keys.entries()) {
    files.stored.set(key, PNG.bytes)
    await postVideoRows(sql).writeThumbnailCandidate(
      postId,
      VIDEO,
      1,
      `thumb-${index + 1}`,
      key,
    )
  }
  return keys
}

Deno.test(`thumbnail choice: an approved cut becomes a draft, the send job gets the chosen image, and choosing it again changes nothing`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor } = context
    const [, second] = await sendCandidates(sql, context)
    await approve(context)

    const { video } = await approval.chooseThumbnail(
      postId,
      VIDEO,
      `thumb-2`,
      { cutVersion: 1 },
      actor,
    )

    expect(video.status).toBe(PostVideoStatus.DRAFT)
    expect(video.thumbnail).toBe(true)
    expect(video.thumbnailCandidates).toEqual([
      { name: `thumb-1`, chosen: false },
      { name: `thumb-2`, chosen: true },
    ])
    expect((await videoRow(sql, videoId)).thumbnailKey).toBe(second)
    expect(await sendStatuses(sql)).toEqual([PostVideoSendStatus.WITHDRAWN])
    const audits = await sql`
      SELECT event_kind, details->>'name' AS name FROM audit_events
      WHERE event_kind = ${BLOG_VIDEO_AUDIT_KINDS.thumbnailReplaced}
    `
    expect(audits.map((a) => a.name)).toEqual([`thumb-2`])

    await approve(context)
    const before = await videoRow(sql, videoId)
    const again = await approval.chooseThumbnail(
      postId,
      VIDEO,
      `thumb-2`,
      { cutVersion: 1 },
      actor,
    )

    expect(again.video.status).toBe(PostVideoStatus.APPROVED)
    expect(await videoRow(sql, videoId)).toEqual(before)
    expect((await auditKinds(sql)).filter((k) => k.endsWith(`thumbnail_replaced`))).toHaveLength(1)

    const [send] = await sql<{ id: string }[]>`
      SELECT id FROM post_video_sends WHERE status = ${PostVideoSendStatus.QUEUED}
    `
    const calls: VideoSendInput[] = []
    const job = blogVideoSendJob({
      sql,
      senders: {
        telegram: (input) => (calls.push(input), Promise.resolve({ url: `https://t.me/x/1` })),
      },
    })
    await job({ aggregateId: send.id } as Parameters<typeof job>[0])

    expect(calls.map((c) => c.video.thumbnailKey)).toEqual([second])
  })
})

Deno.test(`thumbnail choice: another cut, a lost file, an unsent candidate, a sent and a published cut are refused and change nothing`, async () => {
  await withSchema(async (sql) => {
    const context = await setup(sql)
    const { approval, postId, videoId, actor, files } = context
    const [first] = await sendCandidates(sql, context)
    await approve(context)
    const before = await videoRow(sql, videoId)
    const choose = (name: string, cutVersion = 1) =>
      refusal(approval.chooseThumbnail(postId, VIDEO, name, { cutVersion }, actor))

    expect(await choose(`thumb-1`, 2)).toBe(`VIDEO_CUT_CHANGED`)
    expect(await choose(`thumb-3`)).toBe(`VIDEO_NOT_FOUND`)
    files.stored.delete(first)
    expect(await choose(`thumb-1`)).toBe(`VIDEO_NOT_FOUND`)
    expect(await videoRow(sql, videoId)).toEqual(before)

    await sql`UPDATE post_video_sends SET status = ${PostVideoSendStatus.SENT}`
    expect(await choose(`thumb-2`)).toBe(`VIDEO_ALREADY_SENT`)
    await sql`DELETE FROM post_video_sends`
    await sql`UPDATE post_videos SET status = ${PostVideoStatus.PUBLISHED} WHERE id = ${videoId}`
    expect(await choose(`thumb-2`)).toBe(`VIDEO_ALREADY_SENT`)
    expect((await videoRow(sql, videoId)).thumbnailKey).toBe(null)
  })
})
