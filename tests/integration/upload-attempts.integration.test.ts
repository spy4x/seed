/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { claimUploadAttempt, MAX_UPLOAD_PUT_ATTEMPTS } from "@server/files/upload-ledger.ts"
import { hasActiveVideoUpload, postVideoRows } from "@server/blog/post-videos.ts"
import { PostVideoKind } from "@domain/blog"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type postgres from "postgres"
import { insertUser, withSchema } from "./group-team.ts"

async function insertUpload(
  sql: postgres.Sql,
  userId: number,
  options: { settled?: boolean; cancelled?: boolean } = {},
): Promise<string> {
  const id = uuidV7()
  const stagingKey = `uploads/tmp/${id}`
  await sql`
    INSERT INTO file_uploads (
      id, user_id, staging_key, name, content_type, size_bytes, settled_at, cancelled_at
    ) VALUES (
      ${id}, ${userId}, ${stagingKey}, ${`photo.png`}, ${`image/png`}, ${128},
      ${options.settled || options.cancelled ? new Date() : null},
      ${options.cancelled ? new Date() : null}
    )
  `
  return stagingKey
}

async function putAttemptsOf(sql: postgres.Sql, stagingKey: string): Promise<number> {
  const [row] = await sql<{ putAttempts: number }[]>`
    SELECT put_attempts FROM file_uploads WHERE staging_key = ${stagingKey}
  `
  return row.putAttempts
}

Deno.test("claimUploadAttempt allows three attempts, refuses the fourth, and caps the counter", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const stagingKey = await insertUpload(sql, userId)

    expect(MAX_UPLOAD_PUT_ATTEMPTS).toBe(3)
    expect(await claimUploadAttempt(sql, stagingKey)).toBe(true)
    expect(await claimUploadAttempt(sql, stagingKey)).toBe(true)
    expect(await claimUploadAttempt(sql, stagingKey)).toBe(true)
    expect(await claimUploadAttempt(sql, stagingKey)).toBe(false)
    expect(await putAttemptsOf(sql, stagingKey)).toBe(3)
  })
})

Deno.test("concurrent claimUploadAttempt calls never allow more than three attempts", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const stagingKey = await insertUpload(sql, userId)

    const results = await Promise.all(
      Array.from({ length: 10 }, () => claimUploadAttempt(sql, stagingKey)),
    )
    expect(results.filter(Boolean)).toHaveLength(MAX_UPLOAD_PUT_ATTEMPTS)
    expect(await putAttemptsOf(sql, stagingKey)).toBe(MAX_UPLOAD_PUT_ATTEMPTS)
  })
})

Deno.test("claimUploadAttempt refuses settled, cancelled and unknown uploads without incrementing", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const settledKey = await insertUpload(sql, userId, { settled: true })
    const cancelledKey = await insertUpload(sql, userId, { cancelled: true })

    expect(await claimUploadAttempt(sql, settledKey)).toBe(false)
    expect(await claimUploadAttempt(sql, cancelledKey)).toBe(false)
    expect(await claimUploadAttempt(sql, `uploads/tmp/${uuidV7()}`)).toBe(false)
    expect(await putAttemptsOf(sql, settledKey)).toBe(0)
    expect(await putAttemptsOf(sql, cancelledKey)).toBe(0)
  })
})

Deno.test("file_uploads refuses negative put_attempts", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const stagingKey = await insertUpload(sql, userId)

    await expect(
      sql`UPDATE file_uploads SET put_attempts = -1 WHERE staging_key = ${stagingKey}`,
    ).rejects.toThrow(/file_uploads_put_attempts_check/)
  })
})

Deno.test("hasActiveVideoUpload matches only an open upload's key and upload id", async () => {
  await withSchema(async (sql) => {
    const postId = uuidV7()
    const tokenId = uuidV7()
    const objectKey = `blog/videos/${postId}/${uuidV7()}.mp4`
    const uploadId = `multipart-upload-id`
    await sql`
      INSERT INTO blog_posts (id, slug, title, description, body_md, language)
      VALUES (${postId}, ${`post-${postId}`}, ${`Video post`}, ${`Desc`}, ${`Body`}, ${`en`})
    `
    const videos = postVideoRows(sql)
    await videos.replaceUpload({
      postId,
      kind: PostVideoKind.VIDEO,
      uploadId,
      objectKey,
      contentType: `video/mp4`,
      size: 1024,
      partSize: 5 * 1024 * 1024,
      tokenId,
    })

    expect(await hasActiveVideoUpload(sql, objectKey, uploadId)).toBe(true)
    expect(await hasActiveVideoUpload(sql, objectKey, `wrong-upload-id`)).toBe(false)
    expect(await hasActiveVideoUpload(sql, `blog/videos/${postId}/${uuidV7()}.mp4`, uploadId))
      .toBe(false)

    await videos.takeUpload(postId, PostVideoKind.VIDEO, uploadId, tokenId)
    expect(await hasActiveVideoUpload(sql, objectKey, uploadId)).toBe(false)
  })
})
