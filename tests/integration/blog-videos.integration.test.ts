/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { encodeHex } from "@std/encoding/hex"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type BlogPostFields, PostVideoKind, PostVideoStatus } from "@domain/blog"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { blogUploadTokenRows } from "@server/blog/upload-tokens.ts"
import { postVideoRows } from "@server/blog/post-videos.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Blog upload tokens and post videos against a real Postgres: what the token rows keep and
 * audit, who a token still acts for, and how a finished upload replaces a post's cut. Needs
 * `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they
 * are missing rather than skipping.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const REQUEST = { ip: `192.0.2.1`, userAgent: `curl/8` }

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_videos_test_${uuidV7().replaceAll(`-`, ``)}`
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

async function user(sql: postgres.Sql, role = UserRole.OPERATOR): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', ${role} FROM auth_user RETURNING id
  `
  return id
}

async function newPost(sql: postgres.Sql, userId: number): Promise<string> {
  const id = uuidV7()
  const fields: BlogPostFields = {
    title: `Post`,
    slug: `post-${id.slice(-8)}`,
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
  await new PostgresBlogRepository(sql).create(id, fields, { userId, requestId: `req-${id}` })
  return id
}

/** The stored hash of the token labelled `label`: 64 hex characters, as the table requires. */
async function hashOf(label: string): Promise<string> {
  return encodeHex(await crypto.subtle.digest(`SHA-256`, new TextEncoder().encode(label)))
}

async function mint(sql: postgres.Sql, createdBy: number, label: string, days = 30) {
  return await blogUploadTokenRows(sql).create({
    id: uuidV7(),
    createdBy,
    name: `Video script`,
    hash: await hashOf(label),
    expiresAt: new Date(Date.now() + days * DAY_MS),
  }, REQUEST)
}

async function auditsOf(sql: postgres.Sql, userId: number) {
  return await sql<{ eventType: number; identifier: string; ip: string }[]>`
    SELECT event_type, identifier, ip FROM auth_audits WHERE user_id = ${userId} ORDER BY id
  `
}

Deno.test("blog upload token rows", async (t) => {
  await withSchema(async (sql) => {
    const tokens = blogUploadTokenRows(sql)
    const find = async (label: string) => await tokens.find(await hashOf(label))

    await t.step(
      "create writes the token and its audit row, and the list hides the hash",
      async () => {
        const operator = await user(sql)
        const token = await mint(sql, operator, `hash-create`)

        expect(token).not.toHaveProperty(`tokenHash`)
        expect(await auditsOf(sql, operator)).toEqual([{
          eventType: AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED,
          identifier: `${token.id} name=Video script`,
          ip: REQUEST.ip,
        }])
        const listed = (await tokens.listLive()).find((row) => row.id === token.id)
        expect(listed).toEqual(token)
        expect(JSON.stringify(listed)).not.toContain(await hashOf(`hash-create`))
      },
    )

    await t.step(
      "revokeOne revokes once, then answers already-revoked, and not-found for no row",
      async () => {
        const operator = await user(sql)
        const token = await mint(sql, operator, `hash-revoke`)

        expect(await tokens.revokeOne(token.id, `operator:${operator}`, REQUEST)).toBe(`revoked`)
        expect(await tokens.revokeOne(token.id, `operator:${operator}`, REQUEST))
          .toBe(`already-revoked`)
        expect(await tokens.revokeOne(uuidV7(), `operator:${operator}`)).toBe(`not-found`)
        const revokes = (await auditsOf(sql, operator))
          .filter((row) => row.eventType === AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED)
        expect(revokes.map((row) => row.identifier))
          .toEqual([`${token.id} reason=operator:${operator} name=Video script`])
        expect((await tokens.listLive()).some((row) => row.id === token.id)).toBe(false)
        expect(await find(`hash-revoke`)).toEqual({
          token: { id: token.id, createdBy: operator },
          refused: `revoked`,
        })
      },
    )

    await t.step(
      "find answers an expired token as refused, and a live one as not refused",
      async () => {
        const operator = await user(sql)
        const live = await mint(sql, operator, `hash-live`)
        const expired = await mint(sql, operator, `hash-expired`)
        await sql`UPDATE blog_upload_tokens SET expires_at = now() - interval '1 second'
        WHERE id = ${expired.id}`

        expect((await find(`hash-live`))?.refused).toBeNull()
        expect((await find(`hash-live`))?.token.id).toBe(live.id)
        expect((await find(`hash-expired`))?.refused).toBe(`expired`)
        expect(await find(`hash-nobody-has`)).toBeNull()
      },
    )

    // One row per maker a token no longer acts for: what happened to the account.
    const GONE: { name: string; change: (sql: postgres.Sql, id: number) => Promise<unknown> }[] = [
      {
        name: `is no operator any more`,
        change: (sql, id) => sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${id}`,
      },
      {
        name: `is blocked`,
        change: (sql, id) => sql`UPDATE users SET blocked_at = now() WHERE id = ${id}`,
      },
      {
        name: `is deleted`,
        change: (sql, id) => sql`UPDATE users SET deleted_at = now() WHERE id = ${id}`,
      },
    ]
    for (const row of GONE) {
      await t.step(`find answers as no token does when the maker ${row.name}`, async () => {
        const operator = await user(sql)
        const hash = `hash-${uuidV7()}`
        await mint(sql, operator, hash)
        await row.change(sql, operator)

        expect(await find(hash)).toBeNull()
      })
    }

    await t.step(
      "revokeAllOf revokes only that operator's live tokens, each with its audit row",
      async () => {
        const operator = await user(sql)
        const other = await user(sql)
        await mint(sql, operator, `hash-all-1`)
        await mint(sql, operator, `hash-all-2`)
        const kept = await mint(sql, other, `hash-other`)

        expect(await tokens.revokeAllOf(operator, `password-change`, REQUEST)).toBe(2)
        expect(await tokens.revokeAllOf(operator, `password-change`, REQUEST)).toBe(0)
        expect((await find(`hash-all-1`))?.refused).toBe(`revoked`)
        expect((await find(`hash-other`))?.refused).toBeNull()
        expect((await tokens.listLive()).some((row) => row.id === kept.id)).toBe(true)
        const revokes = (await auditsOf(sql, operator))
          .filter((row) => row.eventType === AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED)
        expect(revokes.length).toBe(2)
        expect(revokes[0].identifier).toContain(`reason=password-change`)
      },
    )

    await t.step(
      "audit names the token and the detail, and writes nothing for a token that is gone",
      async () => {
        const operator = await user(sql)
        const token = await mint(sql, operator, `hash-audit`)
        await tokens.audit(token.id, AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED, `post=p kind=video`)
        await tokens.audit(uuidV7(), AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED, null)

        expect((await auditsOf(sql, operator)).map((row) => row.identifier)).toEqual([
          `${token.id} name=Video script`,
          `${token.id} post=p kind=video name=Video script`,
        ])
      },
    )
  })
})

Deno.test("post video rows", async (t) => {
  await withSchema(async (sql) => {
    const videos = postVideoRows(sql)
    const operator = await user(sql)
    const tokenId = uuidV7()
    const upload = (postId: string, uploadId: string) => ({
      postId,
      kind: PostVideoKind.VIDEO,
      uploadId,
      objectKey: `blog/videos/${postId}/${uploadId}.mp4`,
      contentType: `video/mp4` as const,
      size: 3_000_000_000,
      partSize: 8 * 1024 * 1024,
      tokenId,
    })

    await t.step(
      "replaceUpload keeps one upload per post and kind and answers the one it replaced",
      async () => {
        const postId = await newPost(sql, operator)

        expect(await videos.replaceUpload(upload(postId, `u1`))).toBeNull()
        const replaced = await videos.replaceUpload(upload(postId, `u2`))
        expect(replaced).toMatchObject({ uploadId: `u1`, size: 3_000_000_000 })
        expect(await videos.findUpload(postId, PostVideoKind.VIDEO))
          .toMatchObject({ uploadId: `u2`, size: 3_000_000_000 })
        expect(await videos.findUpload(postId, PostVideoKind.SHORT)).toBeNull()
      },
    )

    await t.step(
      "replaceUpload throws a foreign key violation for a post that does not exist",
      async () => {
        await expect(videos.replaceUpload(upload(uuidV7(), `u1`))).rejects.toMatchObject({
          code: `23503`,
        })
      },
    )

    await t.step(
      "takeUpload hands the row only to the token and upload id that match, once",
      async () => {
        const postId = await newPost(sql, operator)
        await videos.replaceUpload(upload(postId, `u1`))

        expect(await videos.takeUpload(postId, PostVideoKind.VIDEO, `u1`, uuidV7())).toBeNull()
        expect(await videos.takeUpload(postId, PostVideoKind.VIDEO, `u0`, tokenId)).toBeNull()
        expect(await videos.takeUpload(postId, PostVideoKind.VIDEO, `u1`, tokenId))
          .toMatchObject({ uploadId: `u1` })
        expect(await videos.takeUpload(postId, PostVideoKind.VIDEO, `u1`, tokenId)).toBeNull()
      },
    )

    await t.step(
      "upsertCompleted writes cut 1, then a new cut as a draft with the approval cleared and the old file queued",
      async () => {
        const postId = await newPost(sql, operator)
        const first = await videos.upsertCompleted({
          postId,
          kind: PostVideoKind.VIDEO,
          fileKey: `blog/videos/${postId}/a.mp4`,
          contentType: `video/mp4`,
          size: 10,
        })
        expect(first).toMatchObject({ status: PostVideoStatus.DRAFT, cutVersion: 1, size: 10 })
        await sql`
        UPDATE post_videos SET status = ${PostVideoStatus.APPROVED}, approved_at = now(),
          approved_by_id = ${operator}, approved_by_name = 'Maya Chen'
        WHERE id = ${first.id}
      `

        const second = await videos.upsertCompleted({
          postId,
          kind: PostVideoKind.VIDEO,
          fileKey: `blog/videos/${postId}/b.mp4`,
          contentType: `video/webm`,
          size: 20,
        })

        expect(second).toMatchObject({
          id: first.id,
          status: PostVideoStatus.DRAFT,
          cutVersion: 2,
          approvedAt: null,
          approvedByName: null,
          contentType: `video/webm`,
          size: 20,
        })
        const queued = await sql<{ objectKey: string }[]>`
        SELECT object_key FROM file_deletions WHERE object_key LIKE ${`blog/videos/${postId}/%`}
      `
        expect(queued.map((row) => row.objectKey)).toEqual([`blog/videos/${postId}/a.mp4`])
      },
    )

    await t.step(
      "writeReview stores the review of the current cut in any status, answers other cuts, and a new cut clears it",
      async () => {
        const postId = await newPost(sql, operator)
        const cut = {
          postId,
          kind: PostVideoKind.VIDEO,
          fileKey: `blog/videos/${postId}/a.mp4`,
          contentType: `video/mp4` as const,
          size: 10,
        }
        const review = { recordingSeconds: 60, titles: [`One`] } as never
        const reviewOf = async () => {
          const [row] = await sql<{ review: unknown }[]>`
            SELECT review FROM post_videos WHERE post_id = ${postId} AND kind = ${cut.kind}
          `
          return row.review
        }
        expect(await videos.writeReview(postId, cut.kind, 1, review)).toBeNull()

        const first = await videos.upsertCompleted(cut)
        expect(await videos.writeReview(postId, cut.kind, 1, review))
          .toMatchObject({ id: first.id, cutVersion: 1 })
        expect(await reviewOf()).toEqual(review)
        expect(await videos.writeReview(postId, cut.kind, 2, { other: 1 } as never))
          .toEqual({ cutChanged: true })
        expect(await reviewOf()).toEqual(review)

        await sql`
          UPDATE post_videos SET status = ${PostVideoStatus.APPROVED}, approved_at = now(),
            approved_by_id = ${operator}, approved_by_name = 'Maya Chen'
          WHERE id = ${first.id}
        `
        expect(await videos.writeReview(postId, cut.kind, 1, { again: 1 } as never))
          .toMatchObject({ status: PostVideoStatus.APPROVED })
        expect(await reviewOf()).toEqual({ again: 1 })

        await videos.upsertCompleted({ ...cut, fileKey: `blog/videos/${postId}/b.mp4` })
        expect(await reviewOf()).toBeNull()
      },
    )

    await t.step("a Short cannot hold a review: the table refuses it", async () => {
      const postId = await newPost(sql, operator)
      await videos.upsertCompleted({
        postId,
        kind: PostVideoKind.SHORT,
        fileKey: `blog/videos/${postId}/s.mp4`,
        contentType: `video/mp4`,
        size: 10,
      })
      await expect(videos.writeReview(postId, PostVideoKind.SHORT, 1, { a: 1 } as never))
        .rejects.toMatchObject({ code: `23514` })
    })

    await t.step(
      "deleting a post deletes its video and upload rows and queues the video's file",
      async () => {
        const postId = await newPost(sql, operator)
        await videos.replaceUpload(upload(postId, `u1`))
        await videos.upsertCompleted({
          postId,
          kind: PostVideoKind.SHORT,
          fileKey: `blog/videos/${postId}/s.mp4`,
          contentType: `video/mp4`,
          size: 10,
        })
        await sql`DELETE FROM blog_posts WHERE id = ${postId}`

        expect(await videos.findUpload(postId, PostVideoKind.VIDEO)).toBeNull()
        const [{ count }] = await sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM post_videos WHERE post_id = ${postId}
      `
        expect(count).toBe(0)
        const queued =
          await sql`SELECT 1 FROM file_deletions WHERE object_key = ${`blog/videos/${postId}/s.mp4`}`
        expect(queued.length).toBe(1)
      },
    )

    await t.step(
      "video:send's reads: the post by slug, its cuts, and only the asking token's uploads",
      async () => {
        const postId = await newPost(sql, operator)
        const [{ slug }] = await sql<{ slug: string }[]>`
          SELECT slug FROM blog_posts WHERE id = ${postId}
        `
        await videos.replaceUpload(upload(postId, `mine`))
        await videos.replaceUpload({
          ...upload(postId, `theirs`),
          kind: PostVideoKind.SHORT,
          tokenId: uuidV7(),
        })
        await videos.upsertCompleted({
          postId,
          kind: PostVideoKind.VIDEO,
          fileKey: `blog/videos/${postId}/v.mp4`,
          contentType: `video/mp4`,
          size: 10,
        })

        expect(await videos.findPostIdBySlug(slug)).toBe(postId)
        expect(await videos.findPostIdBySlug(`no-such-slug`)).toBeNull()
        expect((await videos.listVideos(postId)).map((v) => [v.kind, v.size]))
          .toEqual([[PostVideoKind.VIDEO, 10]])
        expect((await videos.listUploads(postId, tokenId)).map((u) => u.uploadId))
          .toEqual([`mine`])
      },
    )

    await t.step(
      "writeDraftText writes a draft's text, refuses an approved cut and answers null for none",
      async () => {
        const postId = await newPost(sql, operator)
        const text = { title: `T`, description: `D`, chapters: [{ start: 5, title: `C` }] }
        expect(await videos.writeDraftText(postId, PostVideoKind.VIDEO, text)).toBeNull()

        await videos.upsertCompleted({
          postId,
          kind: PostVideoKind.VIDEO,
          fileKey: `blog/videos/${postId}/v.mp4`,
          contentType: `video/mp4`,
          size: 10,
        })
        const written = await videos.writeDraftText(postId, PostVideoKind.VIDEO, text)
        expect(written && `status` in written ? written.status : null).toBe(PostVideoStatus.DRAFT)
        const [row] = await sql`
          SELECT title, description, chapters FROM post_videos WHERE post_id = ${postId}
        `
        expect(row).toEqual(text)

        await sql`
          UPDATE post_videos SET status = ${PostVideoStatus.APPROVED},
            approved_at = CURRENT_TIMESTAMP WHERE post_id = ${postId}
        `
        expect(await videos.writeDraftText(postId, PostVideoKind.VIDEO, { ...text, title: `X` }))
          .toEqual({ notDraft: true })
        const [after] = await sql`SELECT title FROM post_videos WHERE post_id = ${postId}`
        expect(after.title).toBe(`T`)
      },
    )

    const cutOf = async (postId: string, kind = PostVideoKind.VIDEO) =>
      await videos.upsertCompleted({
        postId,
        kind,
        fileKey: `blog/videos/${postId}/${uuidV7()}.mp4`,
        contentType: `video/mp4`,
        size: 10,
      })
    const queued = async (postId: string) =>
      (await sql<{ objectKey: string }[]>`
        SELECT object_key FROM file_deletions WHERE object_key LIKE ${`blog/videos/${postId}/%`}
        ORDER BY object_key
      `).map((row) => row.objectKey)
    const candidatesOf = async (postId: string) =>
      (await sql`SELECT thumbnail_candidates AS c FROM post_videos WHERE post_id = ${postId}`)[0].c

    await t.step(
      "writeCaptions points a draft's captions at the key, queues the replaced one and refuses another cut or an approved one",
      async () => {
        const postId = await newPost(sql, operator)
        const kind = PostVideoKind.VIDEO
        expect(await videos.writeCaptions(postId, kind, 1, `blog/videos/${postId}/c0.vtt`))
          .toBeNull()
        await cutOf(postId)
        const a = `blog/videos/${postId}/a.vtt`
        const b = `blog/videos/${postId}/b.vtt`

        expect(await videos.writeCaptions(postId, kind, 1, a)).toMatchObject({ cutVersion: 1 })
        expect(await videos.writeCaptions(postId, kind, 1, b)).toMatchObject({ cutVersion: 1 })
        expect(await videos.writeCaptions(postId, kind, 2, `blog/videos/${postId}/x.vtt`))
          .toEqual({ cutChanged: true })
        await sql`
          UPDATE post_videos SET status = ${PostVideoStatus.APPROVED}, approved_at = now()
          WHERE post_id = ${postId}
        `
        expect(await videos.writeCaptions(postId, kind, 1, `blog/videos/${postId}/y.vtt`))
          .toEqual({ notDraft: true })

        const [row] = await sql`SELECT captions_key FROM post_videos WHERE post_id = ${postId}`
        expect(row.captionsKey).toBe(b)
        expect(await queued(postId)).toEqual([a])
      },
    )

    await t.step(
      "writeThumbnailCandidate sets one entry in any status, keeps the others and queues a replaced object",
      async () => {
        const postId = await newPost(sql, operator)
        const kind = PostVideoKind.VIDEO
        const key = (n: string) => `blog/videos/${postId}/${n}.jpg`
        expect(await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-1`, key(`a`)))
          .toBeNull()
        await cutOf(postId)

        await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-1`, key(`a`))
        await sql`
          UPDATE post_videos SET status = ${PostVideoStatus.PUBLISHED}, approved_at = now()
          WHERE post_id = ${postId}
        `
        await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-2`, key(`b`))
        expect(await queued(postId)).toEqual([])
        await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-1`, key(`c`))

        expect(await candidatesOf(postId)).toEqual({ "thumb-1": key(`c`), "thumb-2": key(`b`) })
        expect(await queued(postId)).toEqual([key(`a`)])
        expect(await videos.writeThumbnailCandidate(postId, kind, 2, `thumb-3`, key(`d`)))
          .toEqual({ cutChanged: true })
        expect(Object.keys(await candidatesOf(postId))).toHaveLength(2)
      },
    )

    await t.step(
      "parallel writes of different candidates keep every one",
      async () => {
        const postId = await newPost(sql, operator)
        await cutOf(postId)
        const names = [
          `thumb-1`,
          `thumb-2`,
          `thumb-3`,
          `thumb-1-text`,
          `thumb-2-text`,
          `thumb-3-text`,
        ]

        await Promise.all(names.map((name) =>
          videos.writeThumbnailCandidate(
            postId,
            PostVideoKind.VIDEO,
            1,
            name,
            `blog/videos/${postId}/${name}.jpg`,
          )
        ))

        expect(Object.keys(await candidatesOf(postId)).sort()).toEqual([...names].sort())
      },
    )

    await t.step(
      "a new cut clears the candidates and queues their files, and deleting the row queues the rest",
      async () => {
        const postId = await newPost(sql, operator)
        const kind = PostVideoKind.VIDEO
        const key = (n: string) => `blog/videos/${postId}/${n}.jpg`
        const first = await cutOf(postId)
        await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-1`, key(`a`))
        await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-2`, key(`b`))

        const second = await cutOf(postId)

        expect(second.cutVersion).toBe(2)
        expect(await candidatesOf(postId)).toBeNull()
        expect((await queued(postId)).filter((k) => k.endsWith(`.jpg`))).toEqual([
          key(`a`),
          key(`b`),
        ])
        await videos.writeThumbnailCandidate(postId, kind, 2, `thumb-3`, key(`c`))
        await sql`DELETE FROM post_videos WHERE id = ${first.id}`
        expect((await queued(postId)).filter((k) => k.endsWith(`.jpg`))).toEqual([
          key(`a`),
          key(`b`),
          key(`c`),
        ])
      },
    )

    await t.step("a key the cut still references is never queued for deletion", async () => {
      const postId = await newPost(sql, operator)
      const kind = PostVideoKind.VIDEO
      const key = (n: string) => `blog/videos/${postId}/${n}.jpg`
      const images = async () => (await queued(postId)).filter((k) => k.endsWith(`.jpg`))
      const choose = async (object: string) => {
        await sql`UPDATE post_videos SET thumbnail_key = ${object} WHERE post_id = ${postId}`
      }
      const video = await cutOf(postId)
      await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-1`, key(`a`))
      await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-2`, key(`b`))
      await choose(key(`uploaded`))

      await choose(key(`a`))
      expect(await images()).toEqual([key(`uploaded`)])
      await choose(key(`b`))
      expect(await images()).toEqual([key(`uploaded`)])
      // An upload over a chosen candidate that is still a candidate.
      await choose(key(`x`))
      expect(await images()).toEqual([key(`uploaded`)])
      await choose(key(`b`))
      expect(await images()).toEqual([key(`uploaded`), key(`x`)])
      // The chosen name is sent again: the old object is still the thumbnail.
      await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-2`, key(`c`))
      expect(await images()).toEqual([key(`uploaded`), key(`x`)])

      // A new cut drops the candidates but keeps the chosen thumbnail.
      await videos.writeThumbnailCandidate(postId, kind, 1, `thumb-3`, key(`b`))
      await cutOf(postId)
      expect(await images()).toEqual([key(`a`), key(`c`), key(`uploaded`), key(`x`)])

      await videos.writeThumbnailCandidate(postId, kind, 2, `thumb-1`, key(`b`))
      await videos.writeThumbnailCandidate(postId, kind, 2, `thumb-2`, key(`d`))
      await sql`DELETE FROM post_videos WHERE id = ${video.id}`
      expect(await images()).toEqual(
        [`a`, `b`, `c`, `d`, `uploaded`, `x`].map(key),
      )
    })

    await t.step("the table refuses candidates on the Short", async () => {
      const postId = await newPost(sql, operator)
      await cutOf(postId, PostVideoKind.SHORT)

      await expect(
        videos.writeThumbnailCandidate(postId, PostVideoKind.SHORT, 1, `thumb-1`, `blog/x.jpg`),
      ).rejects.toMatchObject({ code: `23514` })
    })
  })
})
