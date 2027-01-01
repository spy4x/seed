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
  PostVideoStatus,
} from "@domain/blog"
import { UserRole } from "@domain/identity"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { postVideoSendRows } from "@server/blog/post-video-sends.ts"
import { postVideoRows } from "@server/blog/post-videos.ts"
import { JOB_RETRY } from "@server/jobs/job-failures.ts"
import {
  blogVideoSendJob,
  type VideoSender,
  type VideoSendInput,
  type VideoSendResult,
  type VideoSendSession,
} from "@server/blog/blog-video-send-job.ts"
import { FILES_OFF_STORE } from "@server/files/files.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createBlogVideoApproval } from "../../apps/api/services/blog-video-approval.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * YouTube video approval and resumable `blog.video-send` behavior against a real Postgres.
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`; fails loudly when missing.
 */

const VIDEO = PostVideoKind.VIDEO
const SHORT = PostVideoKind.SHORT
const YOUTUBE_KINDS = {
  [VIDEO]: new Set<BlogChannelKind>([`youtube`]),
  [SHORT]: new Set<BlogChannelKind>([`telegram`, `youtube`]),
}
const AT = new Date(`2030-03-01T09:00:00.000Z`)
const YOUTUBE_UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=session-123`
const YOUTUBE_VIDEO_ID = `ytVideo1234`
const YOUTUBE_WATCH_URL = `https://www.youtube.com/watch?v=${YOUTUBE_VIDEO_ID}`

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_video_youtube_test_${uuidV7().replaceAll(`-`, ``)}`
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

async function youtubeSetup(sql: postgres.Sql) {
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
    VALUES (${channelId}, ${`youtube ${channelId.slice(-6)}`}, 'youtube',
      ${`https://example.com/${channelId}`}, ${`youtube-${channelId.slice(-6)}`}, ${[`en`]})
  `
  const approval = createBlogVideoApproval({
    db: new AppDbBase({ sql }),
    sql,
    files: FILES_OFF_STORE,
    channelKinds: YOUTUBE_KINDS,
  })
  return { postId, videoId: video.id, channelId, actor, approval }
}

async function sends(sql: postgres.Sql) {
  return await sql<
    { id: string; channelId: string; status: number; url: string | null; error: string | null }[]
  >`
    SELECT id, channel_id, status, url, error FROM post_video_sends ORDER BY channel_id
  `
}

async function jobs(sql: postgres.Sql) {
  return await sql<{ aggregateId: string; availableAt: Date }[]>`
    SELECT aggregate_id, available_at FROM outbox_events
    WHERE event_kind = ${BLOG_VIDEO_SEND_JOB} ORDER BY aggregate_id
  `
}

async function sendSecrets(sql: postgres.Sql, sendId: string) {
  const [row] = await sql<{ uploadUrl: string | null; externalVideoId: string | null }[]>`
    SELECT upload_url, external_video_id FROM post_video_sends WHERE id = ${sendId}
  `
  return row
}

async function shareRow(sql: postgres.Sql, postId: string, channelId: string) {
  const [row] = await sql<
    {
      status: string
      url: string | null
      sharedAt: Date | null
      skipReason: string | null
      error: string | null
      automatic: boolean
    }[]
  >`
    SELECT status, url, shared_at, skip_reason, error, automatic
    FROM blog_post_shares WHERE post_id = ${postId} AND channel_id = ${channelId}
  `
  return row ?? null
}

async function runYoutubeJob(
  sql: postgres.Sql,
  sendId: string,
  sender?: VideoSender,
  attemptCount = 1,
): Promise<void> {
  const job = blogVideoSendJob({ sql, senders: sender ? { youtube: sender } : {} })
  await job({ aggregateId: sendId, attemptCount } as Parameters<typeof job>[0])
}

Deno.test(`youtube approve: queues blog.video-send immediately even with a future publishAt`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await youtubeSetup(sql)
    const before = Date.now()
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const after = Date.now()
    const [send] = await sends(sql)
    const queued = await jobs(sql)
    expect(queued).toHaveLength(1)
    expect(queued[0].aggregateId).toBe(send.id)
    expect(queued[0].availableAt.getTime()).toBeGreaterThanOrEqual(before - 60_000)
    expect(queued[0].availableAt.getTime()).toBeLessThanOrEqual(after + 60_000)
    expect(queued[0].availableAt.getTime()).toBeLessThan(AT.getTime())
  })
})

Deno.test(`youtube job: saves upload_url and external_video_id, settles SENT, clears upload_url, omits it from list and updates blog_post_shares`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await sql`UPDATE blog_posts SET topic = 'releases' WHERE id = ${postId}`
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const [{ id: sendId }] = await sends(sql)
    let storedMidRun: { uploadUrl: string | null; externalVideoId: string | null } | null = null
    let topicSeen: string | null = null
    const sender: VideoSender = Object.assign(
      async (input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        topicSeen = input.post.topic
        await session.saveUploadUrl(YOUTUBE_UPLOAD_URL)
        storedMidRun = await sendSecrets(sql, sendId)
        await session.saveExternalVideoId(YOUTUBE_VIDEO_ID)
        return { url: YOUTUBE_WATCH_URL, externalVideoId: YOUTUBE_VIDEO_ID }
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(topicSeen).toBe(`releases`)
    expect(storedMidRun).toEqual({ uploadUrl: YOUTUBE_UPLOAD_URL, externalVideoId: null })
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: null,
      externalVideoId: YOUTUBE_VIDEO_ID,
    })
    const [send] = await sends(sql)
    expect([send.status, send.url, send.error]).toEqual([
      PostVideoSendStatus.SENT,
      YOUTUBE_WATCH_URL,
      null,
    ])
    const listed = await approval.list(postId)
    expect(JSON.stringify(listed)).not.toContain(YOUTUBE_UPLOAD_URL)
    expect(listed.videos[0].sends[0]).not.toHaveProperty(`uploadUrl`)
    expect(listed.videos[0].sends[0]).not.toHaveProperty(`upload_url`)
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: YOUTUBE_WATCH_URL,
      automatic: true,
      skipReason: null,
      error: null,
    })
  })
})

Deno.test(`youtube job: retry after crash before saveUploadUrl runs sender, and withdraws if no longer eligible`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const [{ id: sendId }] = await sends(sql)
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${sendId}`
    let calls = 0
    const sender: VideoSender = Object.assign(
      async (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        calls++
        expect(session.uploadUrl).toBeNull()
        await session.saveUploadUrl(YOUTUBE_UPLOAD_URL)
        return { url: YOUTUBE_WATCH_URL, externalVideoId: YOUTUBE_VIDEO_ID }
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(calls).toBe(1)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.SENT)

    // With no saved progress and video back in draft, resumable retry withdraws cleanly.
    const { postId: p2, videoId: v2, actor: a2, approval: ap2 } = await youtubeSetup(sql)
    await ap2.approve(p2, VIDEO, { cutVersion: 1 }, a2)
    const s2 = (await sends(sql)).find((s) => s.id !== sendId)!
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${s2.id}`
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL WHERE id = ${v2}
    `
    await runYoutubeJob(sql, s2.id, sender)
    expect(calls).toBe(1)
    expect((await sends(sql)).find((s) => s.id === s2.id)!.status).toBe(
      PostVideoSendStatus.WITHDRAWN,
    )
    expect(videoId).not.toBe(v2)
  })
})

Deno.test(`youtube job: retry with upload_url resumes same cut in draft; external_video_id settles SENT even if cut changed`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const [{ id: sendId }] = await sends(sql)
    await sql`
      UPDATE post_video_sends
      SET attempted_at = CURRENT_TIMESTAMP, upload_url = ${YOUTUBE_UPLOAD_URL}
      WHERE id = ${sendId}
    `
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL
      WHERE id = ${videoId}
    `
    let seenUrl: string | null = null
    const sender: VideoSender = Object.assign(
      (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        seenUrl = session.uploadUrl
        return Promise.resolve({ url: YOUTUBE_WATCH_URL, externalVideoId: YOUTUBE_VIDEO_ID })
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(seenUrl).toBe(YOUTUBE_UPLOAD_URL)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.SENT)
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: null,
      externalVideoId: YOUTUBE_VIDEO_ID,
    })

    // Crash after saveExternalVideoId before settle, even if the video moved to cut 2.
    const { postId: p2, videoId: v2, actor: a2, approval: ap2 } = await youtubeSetup(sql)
    await ap2.approve(p2, VIDEO, { cutVersion: 1 }, a2)
    const s2 = (await sends(sql)).find((s) => s.id !== sendId)!
    await sql`
      UPDATE post_video_sends
      SET attempted_at = CURRENT_TIMESTAMP, upload_url = ${YOUTUBE_UPLOAD_URL},
        external_video_id = ${YOUTUBE_VIDEO_ID}
      WHERE id = ${s2.id}
    `
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL, cut_version = 2
      WHERE id = ${v2}
    `
    let seenId: string | null = null
    const finishSender: VideoSender = Object.assign(
      (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        seenId = session.externalVideoId
        return Promise.resolve({
          url: YOUTUBE_WATCH_URL,
          externalVideoId: session.externalVideoId!,
        })
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, s2.id, finishSender)
    expect(seenId).toBe(YOUTUBE_VIDEO_ID)
    expect((await sends(sql)).find((s) => s.id === s2.id)!.status).toBe(PostVideoSendStatus.SENT)
    expect(await sendSecrets(sql, s2.id)).toEqual({
      uploadUrl: null,
      externalVideoId: YOUTUBE_VIDEO_ID,
    })
  })
})

Deno.test(`youtube job: cut changed with upload_url and no external_video_id fails, clears upload_url and skips sender`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const [{ id: sendId }] = await sends(sql)
    await sql`
      UPDATE post_video_sends
      SET attempted_at = CURRENT_TIMESTAMP, upload_url = ${YOUTUBE_UPLOAD_URL}
      WHERE id = ${sendId}
    `
    await sql`UPDATE post_videos SET cut_version = 2 WHERE id = ${videoId}`
    let calls = 0
    const sender: VideoSender = Object.assign(
      (): Promise<VideoSendResult> => {
        calls++
        return Promise.resolve({ url: YOUTUBE_WATCH_URL, externalVideoId: YOUTUBE_VIDEO_ID })
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(calls).toBe(0)
    const [send] = await sends(sql)
    expect(send.status).toBe(PostVideoSendStatus.FAILED)
    expect(send.error).toContain(`cut changed`)
    expect(await sendSecrets(sql, sendId)).toEqual({ uploadUrl: null, externalVideoId: null })
  })
})

Deno.test(`youtube job: retry result throws while keeping QUEUED and upload_url; FAILED and WITHDRAWN clear upload_url`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    const [{ id: sendId }] = await sends(sql)
    const retrying: VideoSender = Object.assign(
      async (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        await session.saveUploadUrl(YOUTUBE_UPLOAD_URL)
        return { retry: `temporary network issue` }
      },
      { resumable: true as const },
    )
    await expect(runYoutubeJob(sql, sendId, retrying)).rejects.toThrow(`temporary network issue`)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.QUEUED)
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: YOUTUBE_UPLOAD_URL,
      externalVideoId: null,
    })
    const failing: VideoSender = Object.assign(
      (): Promise<VideoSendResult> => Promise.resolve({ problem: `expired session` }),
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, failing)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.FAILED)
    expect(await sendSecrets(sql, sendId)).toEqual({ uploadUrl: null, externalVideoId: null })

    // WITHDRAWN clears upload_url too.
    const { postId: p2, videoId: v2, actor: a2, approval: ap2 } = await youtubeSetup(sql)
    await ap2.approve(p2, VIDEO, { cutVersion: 1 }, a2)
    const s2 = (await sends(sql)).find((s) => s.id !== sendId)!
    await sql`UPDATE post_video_sends SET upload_url = ${YOUTUBE_UPLOAD_URL} WHERE id = ${s2.id}`
    await postVideoSendRows(sql).settle(s2.id, PostVideoSendStatus.WITHDRAWN)
    expect((await sends(sql)).find((s) => s.id === s2.id)!.status).toBe(
      PostVideoSendStatus.WITHDRAWN,
    )
    expect(await sendSecrets(sql, s2.id)).toEqual({ uploadUrl: null, externalVideoId: null })
    expect(videoId).not.toBe(v2)
  })
})

Deno.test(`youtube job: SENT updates a todo share row to posted and preserves an already posted row`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await sql`
      INSERT INTO blog_post_shares (id, post_id, channel_id, status, error, automatic)
      VALUES (${uuidV7()}, ${postId}, ${channelId}, 'todo', 'old error', false)
    `
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    const [{ id: sendId }] = await sends(sql)
    const sender: VideoSender = Object.assign(
      (): Promise<VideoSendResult> =>
        Promise.resolve({ url: YOUTUBE_WATCH_URL, externalVideoId: YOUTUBE_VIDEO_ID }),
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: YOUTUBE_WATCH_URL,
      error: null,
      automatic: true,
    })

    // Already posted row stays untouched.
    const existingUrl = `https://www.youtube.com/watch?v=existingOne`
    const existingAt = new Date(`2029-01-02T03:04:05.000Z`)
    await sql`
      UPDATE blog_post_shares SET url = ${existingUrl}, shared_at = ${existingAt}, automatic = false
      WHERE post_id = ${postId} AND channel_id = ${channelId}
    `
    await sql`UPDATE post_video_sends SET status = ${PostVideoSendStatus.QUEUED} WHERE id = ${sendId}`
    await runYoutubeJob(sql, sendId, sender)
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: existingUrl,
      sharedAt: existingAt,
      automatic: false,
    })
  })
})

Deno.test(`youtube job: exhausted retries settle FAILED, clear upload_url and redact thrown uploadUrl`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    const [{ id: sendId }] = await sends(sql)
    const retrying: VideoSender = Object.assign(
      async (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        if (!session.uploadUrl) await session.saveUploadUrl(YOUTUBE_UPLOAD_URL)
        return { retry: `still rate limited` }
      },
      { resumable: true as const },
    )
    await expect(runYoutubeJob(sql, sendId, retrying, JOB_RETRY.maxAttempts - 1)).rejects.toThrow(
      `still rate limited`,
    )
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.QUEUED)
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: YOUTUBE_UPLOAD_URL,
      externalVideoId: null,
    })

    await expect(runYoutubeJob(sql, sendId, retrying, JOB_RETRY.maxAttempts)).rejects.toThrow(
      `still rate limited`,
    )
    const [afterRetry] = await sends(sql)
    expect([afterRetry.status, afterRetry.error]).toEqual([
      PostVideoSendStatus.FAILED,
      `still rate limited`,
    ])
    expect(await sendSecrets(sql, sendId)).toEqual({ uploadUrl: null, externalVideoId: null })

    // Unexpected throw on final attempt also settles FAILED, clears upload_url and redacts URL.
    const { postId: p2, actor: a2, approval: ap2 } = await youtubeSetup(sql)
    await ap2.approve(p2, VIDEO, { cutVersion: 1 }, a2)
    const s2 = (await sends(sql)).find((s) => s.id !== sendId)!
    await sql`UPDATE post_video_sends SET upload_url = ${YOUTUBE_UPLOAD_URL} WHERE id = ${s2.id}`
    const throwing: VideoSender = Object.assign(
      (): Promise<VideoSendResult> =>
        Promise.reject(new Error(`boom ${YOUTUBE_UPLOAD_URL} session-123`)),
      { resumable: true as const },
    )
    await expect(runYoutubeJob(sql, s2.id, throwing, JOB_RETRY.maxAttempts)).rejects.toThrow(
      `boom`,
    )
    const failed = (await sends(sql)).find((s) => s.id === s2.id)!
    expect(failed.status).toBe(PostVideoSendStatus.FAILED)
    expect(failed.error).not.toContain(YOUTUBE_UPLOAD_URL)
    expect(failed.error).not.toContain(`session-123`)
    expect(await sendSecrets(sql, s2.id)).toEqual({ uploadUrl: null, externalVideoId: null })
  })
})

Deno.test(`settle: Telegram Short SENT does not write blog_post_shares`, async () => {
  await withSchema(async (sql) => {
    const { postId } = await youtubeSetup(sql)
    const short = await sql.begin((tx) =>
      postVideoRows(tx).upsertCompleted({
        postId,
        kind: PostVideoKind.SHORT,
        fileKey: `blog/videos/${postId}/${uuidV7()}.mp4`,
        contentType: `video/mp4`,
        size: 500,
      })
    )
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.APPROVED}, approved_at = CURRENT_TIMESTAMP
      WHERE id = ${short.id}
    `
    const tgChannelId = uuidV7()
    await sql`
      INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
      VALUES (${tgChannelId}, ${`telegram ${tgChannelId.slice(-6)}`}, 'telegram',
        ${`https://t.me/example`}, ${`telegram-${tgChannelId.slice(-6)}`}, ${[`en`]})
    `
    const sendId = uuidV7()
    await sql`
      INSERT INTO post_video_sends (id, video_id, channel_id, cut_version, status)
      VALUES (${sendId}, ${short.id}, ${tgChannelId}, 1, ${PostVideoSendStatus.QUEUED})
    `
    const job = blogVideoSendJob({
      sql,
      senders: { telegram: () => Promise.resolve({ url: `https://t.me/example/42` }) },
    })
    await job({ aggregateId: sendId, attemptCount: 1 } as Parameters<typeof job>[0])
    expect((await sends(sql)).find((s) => s.id === sendId)!.status).toBe(PostVideoSendStatus.SENT)
    expect(await shareRow(sql, postId, tgChannelId)).toBeNull()
  })
})

Deno.test(`settle: already FAILED or WITHDRAWN send ignores late SENT and writes no blog_post_shares row`, async () => {
  await withSchema(async (sql) => {
    for (const initialStatus of [PostVideoSendStatus.FAILED, PostVideoSendStatus.WITHDRAWN]) {
      const { postId, channelId, actor, approval } = await youtubeSetup(sql)
      await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
      const sendId = (await sends(sql)).find((s) => s.channelId === channelId)!.id
      await sql`UPDATE post_video_sends SET status = ${initialStatus} WHERE id = ${sendId}`
      await postVideoSendRows(sql).settle(sendId, PostVideoSendStatus.SENT, {
        url: YOUTUBE_WATCH_URL,
        externalVideoId: YOUTUBE_VIDEO_ID,
      })
      expect((await sends(sql)).find((s) => s.id === sendId)!.status).toBe(initialStatus)
      expect(await shareRow(sql, postId, channelId)).toBeNull()
    }
  })
})

Deno.test(`settle: preserves existing external_video_id when outcome omits it`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await youtubeSetup(sql)
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    const [{ id: sendId }] = await sends(sql)
    await postVideoSendRows(sql).saveExternalVideoId(sendId, YOUTUBE_VIDEO_ID)
    await postVideoSendRows(sql).settle(sendId, PostVideoSendStatus.SENT, {
      url: YOUTUBE_WATCH_URL,
    })
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.SENT)
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: null,
      externalVideoId: YOUTUBE_VIDEO_ID,
    })
  })
})

async function addShort(sql: postgres.Sql, postId: string) {
  return await sql.begin((tx) =>
    postVideoRows(tx).upsertCompleted({
      postId,
      kind: SHORT,
      fileKey: `blog/videos/${postId}/${uuidV7()}.mp4`,
      contentType: `video/mp4`,
      size: 500,
    })
  )
}

Deno.test(`youtube short approve: queues YouTube immediately alongside Telegram at publishAt`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await addShort(sql, postId)
    const tgChannelId = uuidV7()
    await sql`
      INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
      VALUES (${tgChannelId}, ${`tg ${tgChannelId.slice(-6)}`}, 'telegram',
        ${`https://t.me/seed`}, ${`tg-${tgChannelId.slice(-6)}`}, ${[`en`]})
    `
    const before = Date.now()
    await approval.approve(postId, SHORT, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const after = Date.now()
    const allSends = await sends(sql)
    const allJobs = await jobs(sql)
    const ytSend = allSends.find((s) => s.channelId === channelId)!
    const tgSend = allSends.find((s) => s.channelId === tgChannelId)!
    const ytJob = allJobs.find((j) => j.aggregateId === ytSend.id)!
    const tgJob = allJobs.find((j) => j.aggregateId === tgSend.id)!
    expect(ytJob.availableAt.getTime()).toBeGreaterThanOrEqual(before - 60_000)
    expect(ytJob.availableAt.getTime()).toBeLessThanOrEqual(after + 60_000)
    expect(tgJob.availableAt.getTime()).toBe(AT.getTime())
  })
})

Deno.test(`youtube short job: receives longVideoUrl when long video is sent, null otherwise`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await addShort(sql, postId)
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    await approval.approve(postId, SHORT, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const allSends = await sql<{ id: string; kind: PostVideoKind }[]>`
      SELECT s.id, v.kind FROM post_video_sends s
      JOIN post_videos v ON v.id = s.video_id
      WHERE s.channel_id = ${channelId}
    `
    const videoSendId = allSends.find((s) => s.kind === VIDEO)!.id
    const shortSendId = allSends.find((s) => s.kind === SHORT)!.id

    // Before long video is sent, short sees longVideoUrl = null.
    const beforeSend = await sql.begin((tx) => postVideoSendRows(tx).lockSend(shortSendId))
    expect(beforeSend!.longVideoUrl).toBeNull()

    // After long video is sent, short sees its URL.
    const longUrl = `https://www.youtube.com/watch?v=longVid1234`
    await postVideoSendRows(sql).settle(videoSendId, PostVideoSendStatus.SENT, {
      url: longUrl,
      externalVideoId: `longVid1234`,
    })
    let seenLongUrl: string | null | undefined
    const shortSender: VideoSender = Object.assign(
      async (input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        seenLongUrl = input.longVideoUrl
        await session.saveUploadUrl(YOUTUBE_UPLOAD_URL)
        await session.saveExternalVideoId(`shortVid999`)
        return {
          url: `https://www.youtube.com/watch?v=shortVid999`,
          externalVideoId: `shortVid999`,
        }
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, shortSendId, shortSender)
    expect(seenLongUrl).toBe(longUrl)
    // Long video URL stays in blog_post_shares when Short settles after Long video.
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: longUrl,
      automatic: true,
    })
  })
})

Deno.test(`youtube short job: short sent first is replaced by long video URL, but manual share is never overwritten`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await addShort(sql, postId)
    await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    await approval.approve(postId, SHORT, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const allSends = await sql<{ id: string; kind: PostVideoKind }[]>`
      SELECT s.id, v.kind FROM post_video_sends s
      JOIN post_videos v ON v.id = s.video_id
      WHERE s.channel_id = ${channelId}
    `
    const videoSendId = allSends.find((s) => s.kind === VIDEO)!.id
    const shortSendId = allSends.find((s) => s.kind === SHORT)!.id
    const shortUrl = `https://www.youtube.com/watch?v=shortFirst1`
    const longUrl = `https://www.youtube.com/watch?v=longSecond2`

    await postVideoSendRows(sql).settle(shortSendId, PostVideoSendStatus.SENT, {
      url: shortUrl,
      externalVideoId: `shortFirst1`,
    })
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: shortUrl,
      automatic: true,
    })

    await postVideoSendRows(sql).settle(videoSendId, PostVideoSendStatus.SENT, {
      url: longUrl,
      externalVideoId: `longSecond2`,
    })
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: longUrl,
      automatic: true,
    })

    // Manual share is never overwritten when long video settles again.
    const manualUrl = `https://www.youtube.com/watch?v=manualShare`
    await sql`
      UPDATE blog_post_shares SET url = ${manualUrl}, automatic = false
      WHERE post_id = ${postId} AND channel_id = ${channelId}
    `
    await sql`UPDATE post_video_sends SET status = ${PostVideoSendStatus.QUEUED} WHERE id = ${videoSendId}`
    await postVideoSendRows(sql).settle(videoSendId, PostVideoSendStatus.SENT, {
      url: longUrl,
      externalVideoId: `longSecond2`,
    })
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: manualUrl,
      automatic: false,
    })
  })
})

Deno.test(`youtube short job: retry with saved external_video_id returns saved URL without re-uploading`, async () => {
  await withSchema(async (sql) => {
    const { postId, channelId, actor, approval } = await youtubeSetup(sql)
    await addShort(sql, postId)
    await approval.approve(postId, SHORT, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
    const [{ id: sendId }] = await sends(sql)
    const shortId = `shortRetry1`
    const shortUrl = `https://www.youtube.com/watch?v=${shortId}`
    await sql`
      UPDATE post_video_sends
      SET attempted_at = CURRENT_TIMESTAMP, upload_url = ${YOUTUBE_UPLOAD_URL},
        external_video_id = ${shortId}
      WHERE id = ${sendId}
    `
    let seenId: string | null = null
    const sender: VideoSender = Object.assign(
      (_input: VideoSendInput, session: VideoSendSession): Promise<VideoSendResult> => {
        seenId = session.externalVideoId
        return Promise.resolve({
          url: `https://www.youtube.com/watch?v=${session.externalVideoId!}`,
          externalVideoId: session.externalVideoId!,
        })
      },
      { resumable: true as const },
    )
    await runYoutubeJob(sql, sendId, sender)
    expect(seenId).toBe(shortId)
    expect((await sends(sql))[0]).toMatchObject({
      status: PostVideoSendStatus.SENT,
      url: shortUrl,
    })
    expect(await sendSecrets(sql, sendId)).toEqual({
      uploadUrl: null,
      externalVideoId: shortId,
    })
    expect(await shareRow(sql, postId, channelId)).toMatchObject({
      status: `posted`,
      url: shortUrl,
      automatic: true,
    })
  })
})
