/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BLOG_VIDEO_AUDIT_KINDS,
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
 * A post's video approval and its sends against a real Postgres: what approve, withdraw
 * and a new cut write, and what the `blog.video-send` job sends, with a fake sender that counts
 * its calls. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md); it
 * fails when they are missing rather than skipping.
 */

const VIDEO = PostVideoKind.VIDEO
/** Telegram channels take the video in these tests; production's map is still empty. */
const KINDS = {
  [VIDEO]: new Set<BlogChannelKind>([`telegram`]),
  [PostVideoKind.SHORT]: new Set<BlogChannelKind>(),
}
const AT = new Date(`2030-03-01T09:00:00.000Z`)

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_video_send_test_${uuidV7().replaceAll(`-`, ``)}`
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

/** An operator named Maya Chen, a post in English with a draft video at cut 1, and the service. */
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
  const video = await newCut(sql, postId)
  const approval = createBlogVideoApproval({
    db: new AppDbBase({ sql }),
    sql,
    files: FILES_OFF_STORE,
    channelKinds: KINDS,
  })
  return { postId, videoId: video.id, actor, approval }
}

async function newCut(sql: postgres.Sql, postId: string, kind = VIDEO) {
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

async function channel(
  sql: postgres.Sql,
  kind: BlogChannelKind,
  extra: { languages?: string[]; archived?: boolean; startsAt?: Date } = {},
): Promise<string> {
  const id = uuidV7()
  await sql`
    INSERT INTO blog_channels (id, name, kind, address, utm_source, languages, starts_at, archived_at)
    VALUES (${id}, ${`${kind} ${id.slice(-6)}`}, ${kind}, ${`https://example.com/${id}`},
      ${`${kind}-${id.slice(-6)}`}, ${extra.languages ?? [`en`]}, ${extra.startsAt ?? null},
      ${extra.archived ? new Date() : null})
  `
  return id
}

/** The error code a call was refused with, or `null` when it answered. */
async function refusal(call: Promise<unknown>): Promise<string | null> {
  return await call.then(() => null, (error) => (error as { code: string }).code)
}

/** A sender that answers `result` and keeps every input it got. */
function fakeSender(result: VideoSendResult = { url: `https://t.me/example/1` }) {
  const calls: VideoSendInput[] = []
  const send: VideoSender = (input) => {
    calls.push(input)
    return Promise.resolve(result)
  }
  return { calls, send }
}

async function runJob(sql: postgres.Sql, sendId: string, sender?: VideoSender): Promise<void> {
  const job = blogVideoSendJob({ sql, senders: sender ? { telegram: sender } : {} })
  await job({ aggregateId: sendId } as Parameters<typeof job>[0])
}

async function sends(sql: postgres.Sql) {
  return await sql<
    { id: string; channelId: string; status: number; url: string | null; error: string | null }[]
  >`
    SELECT id, channel_id, status, url, error FROM post_video_sends ORDER BY channel_id
  `
}

async function videoRow(sql: postgres.Sql, videoId: string) {
  const [row] = await sql<
    {
      status: number
      approvedAt: Date | null
      approvedById: number | null
      approvedByName: string | null
      publishAt: Date | null
      cutVersion: number
    }[]
  >`
    SELECT status, approved_at, approved_by_id, approved_by_name, publish_at, cut_version
    FROM post_videos WHERE id = ${videoId}
  `
  return row
}

async function jobs(sql: postgres.Sql) {
  return await sql<{ aggregateId: string; availableAt: Date }[]>`
    SELECT aggregate_id, available_at FROM outbox_events
    WHERE event_kind = ${BLOG_VIDEO_SEND_JOB} ORDER BY aggregate_id
  `
}

/** One approved cut with one queued send to a Telegram channel. */
async function approvedSend(sql: postgres.Sql) {
  const context = await setup(sql)
  const channelId = await channel(sql, `telegram`)
  await context.approval.approve(context.postId, VIDEO, {
    cutVersion: 1,
    publishAt: AT.toISOString(),
  }, context.actor)
  const [send] = await sends(sql)
  return { ...context, channelId, sendId: send.id }
}

Deno.test(`only the operator sees the current long cut's review`, async () => {
  await withSchema(async (sql) => {
    const { postId, approval } = await setup(sql)
    const rows = postVideoRows(sql)
    const review = {
      recordingSeconds: 10,
      words: [{ start: 1, end: 2, text: `Hello` }],
      keeps: [{ start: 1, end: 10 }],
      cuts: [{ start: 0, end: 1, reason: `silence` as const }],
      chapters: [{ start: 1, title: `Intro` }],
      shorts: [],
      titles: [`Welcome`],
    }
    expect((await approval.list(postId)).videos[0].review).toBeNull()
    const summary = await rows.writeReview(postId, VIDEO, 1, review)
    expect(summary).toMatchObject({ cutVersion: 1 })
    expect(summary).not.toHaveProperty(`review`)
    expect((await rows.listVideos(postId))[0]).not.toHaveProperty(`review`)

    await newCut(sql, postId, PostVideoKind.SHORT)
    const { videos } = await approval.list(postId)
    expect(videos[0].review).toEqual(review)
    expect(videos[1]).toMatchObject({ kind: PostVideoKind.SHORT, review: null })

    await newCut(sql, postId)
    expect((await approval.list(postId)).videos[0]).toMatchObject({ cutVersion: 2, review: null })
  })
})

Deno.test(`approve: a post without a video is refused with VIDEO_NOT_FOUND`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    await sql`DELETE FROM post_videos WHERE post_id = ${postId}`
    expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 1 }, actor))).toBe(
      `VIDEO_NOT_FOUND`,
    )
  })
})

Deno.test(
  `approve: the watched draft cut is approved by the operator with one queued send and job per channel that takes it`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, actor, approval } = await setup(sql)
      const listed = await channel(sql, `telegram`)
      await channel(sql, `telegram`, { archived: true })
      await channel(sql, `telegram`, { languages: [`de`] })
      await channel(sql, `telegram`, { startsAt: new Date(`2031-01-01T00:00:00Z`) })
      await channel(sql, `mastodon`)
      const { video } = await approval.approve(
        postId,
        VIDEO,
        { cutVersion: 1, publishAt: AT.toISOString() },
        actor,
      )
      expect(video.status).toBe(PostVideoStatus.APPROVED)
      expect(video.publishAt).toBe(AT.toISOString())
      expect(video.sends.map((s) => [s.channelId, s.status])).toEqual([
        [listed, PostVideoSendStatus.QUEUED],
      ])
      const row = await videoRow(sql, videoId)
      expect([row.approvedById, row.approvedByName]).toEqual([actor.userId, `Maya Chen`])
      expect(row.approvedAt).not.toBeNull()
      const queued = await sends(sql)
      expect(await jobs(sql)).toEqual([{ aggregateId: queued[0].id, availableAt: AT }])
      const [audit] = await sql`
        SELECT actor_user_id, entity_id FROM audit_events
        WHERE event_kind = ${BLOG_VIDEO_AUDIT_KINDS.approved}
      `
      expect(audit).toEqual({ actorUserId: actor.userId, entityId: postId })
    })
  },
)

Deno.test(
  `approve: without a time the video goes out at the post's publish time, else when it last went live, else now`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, actor, approval } = await setup(sql)
      const withdrawAndApprove = async () => {
        await sql`
          UPDATE post_videos SET status = 1, approved_at = NULL, publish_at = NULL
          WHERE id = ${videoId}
        `
        await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
        return (await videoRow(sql, videoId)).publishAt
      }
      await sql`UPDATE blog_posts SET status = 'scheduled', publish_at = ${AT} WHERE id = ${postId}`
      expect(await withdrawAndApprove()).toEqual(AT)
      const live = new Date(`2026-01-02T03:04:05.000Z`)
      await sql`
        UPDATE blog_posts SET status = 'draft', publish_at = NULL, published_at = ${live}
        WHERE id = ${postId}
      `
      expect(await withdrawAndApprove()).toEqual(live)
      await sql`UPDATE blog_posts SET published_at = NULL WHERE id = ${postId}`
      const before = Date.now()
      const now = await withdrawAndApprove()
      expect(now!.getTime()).toBeGreaterThanOrEqual(before - 60_000)
    })
  },
)

Deno.test(
  `approve: a scheduled post's video takes the time the operator set on the draft`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, actor, approval } = await setup(sql)
      await sql`UPDATE blog_posts SET status = 'scheduled', publish_at = ${AT} WHERE id = ${postId}`
      const later = new Date(`2030-03-02T09:00:00.000Z`)
      await approval.editDraft(
        postId,
        VIDEO,
        { title: `Edited`, description: `Words`, chapters: [], publishAt: later.toISOString() },
        actor,
      )
      const { video } = await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
      expect(video.publishAt).toBe(later.toISOString())
    })
  },
)

Deno.test(`approve: another cut than the current one is refused and changes nothing`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await setup(sql)
    await channel(sql, `telegram`)
    expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 2 }, actor))).toBe(
      `VIDEO_CUT_CHANGED`,
    )
    expect((await videoRow(sql, videoId)).status).toBe(PostVideoStatus.DRAFT)
    expect(await sends(sql)).toEqual([])
    expect(await jobs(sql)).toEqual([])
  })
})

Deno.test(`approve: an approved or published cut is refused with VIDEO_NOT_DRAFT`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, actor, approval } = await approvedSend(sql)
    expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 1 }, actor))).toBe(
      `VIDEO_NOT_DRAFT`,
    )
    await sql`UPDATE post_videos SET status = ${PostVideoStatus.PUBLISHED} WHERE id = ${videoId}`
    expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 1 }, actor))).toBe(
      `VIDEO_NOT_DRAFT`,
    )
    expect(await jobs(sql)).toHaveLength(1)
  })
})

Deno.test(`approve: a body with an extra key is refused with INVALID_REQUEST`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    expect(
      await refusal(approval.approve(postId, VIDEO, { cutVersion: 1, status: 2 }, actor)),
    ).toBe(`INVALID_REQUEST`)
  })
})

Deno.test(`withdraw: a post without a video is refused with VIDEO_NOT_FOUND`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    await sql`DELETE FROM post_videos WHERE post_id = ${postId}`
    expect(await refusal(approval.withdraw(postId, VIDEO, actor))).toBe(`VIDEO_NOT_FOUND`)
  })
})

Deno.test(`withdraw: a draft is refused with VIDEO_NOT_APPROVED`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    expect(await refusal(approval.withdraw(postId, VIDEO, actor))).toBe(`VIDEO_NOT_APPROVED`)
  })
})

Deno.test(
  `withdraw: an approval nothing sent yet becomes a draft again, its queued sends withdrawn, and the job sends nothing`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, sendId, actor, approval } = await approvedSend(sql)
      const { video } = await approval.withdraw(postId, VIDEO, actor)
      expect(video.status).toBe(PostVideoStatus.DRAFT)
      const row = await videoRow(sql, videoId)
      expect([row.approvedAt, row.approvedById, row.approvedByName]).toEqual([null, null, null])
      expect(row.publishAt).toEqual(AT)
      expect((await sends(sql)).map((s) => s.status)).toEqual([PostVideoSendStatus.WITHDRAWN])
      const sender = fakeSender()
      await runJob(sql, sendId, sender.send)
      expect(sender.calls).toHaveLength(0)
    })
  },
)

Deno.test(
  `withdraw: a cut a channel already sent is refused with VIDEO_ALREADY_SENT and changes nothing`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, sendId, actor, approval } = await approvedSend(sql)
      await runJob(sql, sendId, fakeSender().send)
      const before = await sends(sql)
      expect(before.map((s) => s.status)).toEqual([PostVideoSendStatus.SENT])
      expect(await refusal(approval.withdraw(postId, VIDEO, actor))).toBe(`VIDEO_ALREADY_SENT`)
      expect((await videoRow(sql, videoId)).status).toBe(PostVideoStatus.APPROVED)
      expect(await sends(sql)).toEqual(before)
    })
  },
)

Deno.test(
  `a new cut after an approval withdraws the queued sends and needs a new approval`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, sendId, actor, approval } = await approvedSend(sql)
      await newCut(sql, postId)
      expect((await videoRow(sql, videoId)).status).toBe(PostVideoStatus.DRAFT)
      expect((await sends(sql)).map((s) => s.status)).toEqual([PostVideoSendStatus.WITHDRAWN])
      const sender = fakeSender()
      await runJob(sql, sendId, sender.send)
      expect(sender.calls).toHaveLength(0)
      expect(await refusal(approval.approve(postId, VIDEO, { cutVersion: 1 }, actor))).toBe(
        `VIDEO_CUT_CHANGED`,
      )
      await approval.approve(postId, VIDEO, { cutVersion: 2 }, actor)
      expect((await sends(sql)).map((s) => s.status).sort()).toEqual([
        PostVideoSendStatus.QUEUED,
        PostVideoSendStatus.WITHDRAWN,
      ])
    })
  },
)

Deno.test(`job: a send that is gone sends nothing`, async () => {
  await withSchema(async (sql) => {
    await approvedSend(sql)
    const sender = fakeSender()
    await runJob(sql, uuidV7(), sender.send)
    expect(sender.calls).toHaveLength(0)
  })
})

Deno.test(`job: a send already sent, withdrawn or failed is left as it is`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    for (
      const status of [
        PostVideoSendStatus.SENT,
        PostVideoSendStatus.WITHDRAWN,
        PostVideoSendStatus.FAILED,
      ]
    ) {
      await sql`UPDATE post_video_sends SET status = ${status} WHERE id = ${sendId}`
      const sender = fakeSender()
      await runJob(sql, sendId, sender.send)
      expect(sender.calls).toHaveLength(0)
      expect((await sends(sql))[0].status).toBe(status)
    }
  })
})

Deno.test(`job: a channel job for an unapproved video sends nothing and withdraws the send`, async () => {
  await withSchema(async (sql) => {
    const { videoId, sendId } = await approvedSend(sql)
    // Made a draft behind the rows' back, so only the job's own check stands in the way.
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL WHERE id = ${videoId}
    `
    const sender = fakeSender()
    await runJob(sql, sendId, sender.send)
    expect(sender.calls).toHaveLength(0)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.WITHDRAWN)
  })
})

Deno.test(`job: a send of another cut than the video's sends nothing and is withdrawn`, async () => {
  await withSchema(async (sql) => {
    const { videoId, sendId } = await approvedSend(sql)
    // A later cut approved behind the rows' back: only the job's cut check stands in the way.
    await sql`UPDATE post_videos SET cut_version = 2 WHERE id = ${videoId}`
    const sender = fakeSender()
    await runJob(sql, sendId, sender.send)
    expect(sender.calls).toHaveLength(0)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.WITHDRAWN)
  })
})

Deno.test(`job: a send to an archived channel sends nothing and is withdrawn`, async () => {
  await withSchema(async (sql) => {
    const { channelId, sendId } = await approvedSend(sql)
    await sql`UPDATE blog_channels SET archived_at = now() WHERE id = ${channelId}`
    const sender = fakeSender()
    await runJob(sql, sendId, sender.send)
    expect(sender.calls).toHaveLength(0)
    expect((await sends(sql))[0].status).toBe(PostVideoSendStatus.WITHDRAWN)
  })
})

Deno.test(`job: a channel kind without a sender fails the send with a clear error`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    await runJob(sql, sendId)
    const [send] = await sends(sql)
    expect([send.status, send.error]).toEqual([
      PostVideoSendStatus.FAILED,
      `No sender for telegram channels`,
    ])
  })
})

Deno.test(
  `job: the sender is called once with the title and description read at send time, and its address is kept`,
  async () => {
    await withSchema(async (sql) => {
      const { postId, videoId, actor, approval } = await setup(sql)
      await channel(sql, `telegram`)
      await approval.editDraft(
        postId,
        VIDEO,
        {
          title: `Draft title`,
          description: `Draft words`,
          chapters: [{ start: 0, title: `Intro` }],
        },
        actor,
      )
      await approval.approve(postId, VIDEO, { cutVersion: 1, publishAt: AT.toISOString() }, actor)
      // Changed after the approval: the sender must get what the row holds when it runs.
      await sql`
        UPDATE post_videos SET title = 'Edited title', description = 'Edited words'
        WHERE id = ${videoId}
      `
      const [{ id: sendId }] = await sends(sql)
      const sender = fakeSender({ url: `https://t.me/example/9` })
      await runJob(sql, sendId, sender.send)
      expect(sender.calls).toHaveLength(1)
      const { video, post, channel: target } = sender.calls[0]
      expect([video.title, video.description, video.cutVersion]).toEqual([
        `Edited title`,
        `Edited words`,
        1,
      ])
      expect(video.chapters).toEqual([{ start: 0, title: `Intro` }])
      expect([video.size, video.contentType, video.publishAt]).toEqual([1000, `video/mp4`, AT])
      expect([post.id, target.kind]).toEqual([postId, `telegram`])
      const [send] = await sends(sql)
      expect([send.status, send.url, send.error]).toEqual([
        PostVideoSendStatus.SENT,
        `https://t.me/example/9`,
        null,
      ])
    })
  },
)

Deno.test(`job: a sender's problem fails the send with that problem`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    await runJob(sql, sendId, fakeSender({ problem: `The channel refused the file` }).send)
    const [send] = await sends(sql)
    expect([send.status, send.url, send.error]).toEqual([
      PostVideoSendStatus.FAILED,
      null,
      `The channel refused the file`,
    ])
  })
})

/** A send's `attempted_at`, which the job writes before it calls the sender. */
async function attemptedAt(sql: postgres.Sql, sendId: string): Promise<Date | null> {
  const [row] = await sql<{ attemptedAt: Date | null }[]>`
    SELECT attempted_at FROM post_video_sends WHERE id = ${sendId}
  `
  return row.attemptedAt
}

const CUT_OFF = `An earlier run stopped before the channel answered and may have sent the video. ` +
  `Check the channel before sending it again.`

Deno.test(`job: a queued send is marked attempted before the sender is called once, then sent`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    expect(await attemptedAt(sql, sendId)).toBeNull()
    let markedWhenCalled: Date | null = null
    const sender = fakeSender()
    await runJob(sql, sendId, async (input, session) => {
      markedWhenCalled = await attemptedAt(sql, sendId)
      return await sender.send(input, session)
    })
    expect(markedWhenCalled).not.toBeNull()
    expect(sender.calls).toHaveLength(1)
    expect((await sends(sql)).map((s) => s.status)).toEqual([PostVideoSendStatus.SENT])
    expect(await attemptedAt(sql, sendId)).not.toBeNull()
  })
})

Deno.test(`job: a send marked attempted by a cut-off run is not sent again and fails with a check-the-channel error`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${sendId}`
    const sender = fakeSender()
    await runJob(sql, sendId, sender.send)
    expect(sender.calls).toHaveLength(0)
    const [send] = await sends(sql)
    expect([send.status, send.url, send.error]).toEqual([
      PostVideoSendStatus.FAILED,
      null,
      CUT_OFF,
    ])
  })
})

Deno.test(`job: a cut-off send whose cut changed since fails with the check-the-channel error, not withdrawn`, async () => {
  await withSchema(async (sql) => {
    const { videoId, sendId } = await approvedSend(sql)
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${sendId}`
    await sql`UPDATE post_videos SET cut_version = 2 WHERE id = ${videoId}`
    const sender = fakeSender()
    await runJob(sql, sendId, sender.send)
    expect(sender.calls).toHaveLength(0)
    const [send] = await sends(sql)
    expect([send.status, send.error]).toEqual([PostVideoSendStatus.FAILED, CUT_OFF])
  })
})

Deno.test(`job: a sender that throws fails the run, and the retry fails the send without calling it again`, async () => {
  await withSchema(async (sql) => {
    const { sendId } = await approvedSend(sql)
    let calls = 0
    const throwing: VideoSender = () => {
      calls++
      return Promise.reject(new Error(`connection reset`))
    }
    await expect(runJob(sql, sendId, throwing)).rejects.toThrow(`connection reset`)
    expect((await sends(sql)).map((s) => s.status)).toEqual([PostVideoSendStatus.QUEUED])
    expect(await attemptedAt(sql, sendId)).not.toBeNull()
    await runJob(sql, sendId, throwing)
    expect(calls).toBe(1)
    const [send] = await sends(sql)
    expect([send.status, send.error]).toEqual([PostVideoSendStatus.FAILED, CUT_OFF])
  })
})

Deno.test(`withdraw: a send in flight (queued and attempted) is refused with VIDEO_ALREADY_SENT`, async () => {
  await withSchema(async (sql) => {
    const { postId, videoId, sendId, actor, approval } = await approvedSend(sql)
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${sendId}`
    expect(await refusal(approval.withdraw(postId, VIDEO, actor))).toBe(`VIDEO_ALREADY_SENT`)
    expect((await videoRow(sql, videoId)).status).toBe(PostVideoStatus.APPROVED)
    expect((await sends(sql)).map((s) => s.status)).toEqual([PostVideoSendStatus.QUEUED])
  })
})

Deno.test(`a new cut withdraws the unmarked queued sends and leaves a queued send marked attempted alone`, async () => {
  await withSchema(async (sql) => {
    const { postId, actor, approval } = await setup(sql)
    await channel(sql, `telegram`)
    await channel(sql, `telegram`)
    await approval.approve(postId, VIDEO, { cutVersion: 1 }, actor)
    const [{ id: sendId }] = await sends(sql)
    await sql`UPDATE post_video_sends SET attempted_at = CURRENT_TIMESTAMP WHERE id = ${sendId}`
    await newCut(sql, postId)
    const after = await sends(sql)
    expect(after.find((s) => s.id === sendId)!.status).toBe(PostVideoSendStatus.QUEUED)
    expect(after.filter((s) => s.id !== sendId).map((s) => s.status)).toEqual([
      PostVideoSendStatus.WITHDRAWN,
    ])
  })
})

const YOUTUBE_KINDS = {
  [VIDEO]: new Set<BlogChannelKind>([`youtube`]),
  [PostVideoKind.SHORT]: new Set<BlogChannelKind>(),
}
const YOUTUBE_UPLOAD_URL =
  `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=session-123`
const YOUTUBE_VIDEO_ID = `ytVideo1234`
const YOUTUBE_WATCH_URL = `https://www.youtube.com/watch?v=${YOUTUBE_VIDEO_ID}`

async function youtubeSetup(sql: postgres.Sql) {
  const base = await setup(sql)
  const approval = createBlogVideoApproval({
    db: new AppDbBase({ sql }),
    sql,
    files: FILES_OFF_STORE,
    channelKinds: YOUTUBE_KINDS,
  })
  const channelId = await channel(sql, `youtube`)
  return { ...base, approval, channelId }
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
): Promise<void> {
  const job = blogVideoSendJob({ sql, senders: sender ? { youtube: sender } : {} })
  await job({ aggregateId: sendId } as Parameters<typeof job>[0])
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

Deno.test(`youtube job: retry with upload_url or external_video_id resumes without withdrawing even if cut changed`, async () => {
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
      UPDATE post_videos SET status = ${PostVideoStatus.DRAFT}, approved_at = NULL, cut_version = 2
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

    // Crash after saveExternalVideoId before settle.
    const { postId: p2, actor: a2, approval: ap2 } = await youtubeSetup(sql)
    await ap2.approve(p2, VIDEO, { cutVersion: 1 }, a2)
    const s2 = (await sends(sql)).find((s) => s.id !== sendId)!
    await sql`
      UPDATE post_video_sends
      SET attempted_at = CURRENT_TIMESTAMP, upload_url = ${YOUTUBE_UPLOAD_URL},
        external_video_id = ${YOUTUBE_VIDEO_ID}
      WHERE id = ${s2.id}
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
