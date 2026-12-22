/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BLOG_IMAGE_AUDIT_KINDS, BlogImageError, blogImageObjectKey } from "@domain/blog"
import {
  addBlogImage,
  queueUnfinishedBlogImages,
  readBlogImageFile,
} from "@server/blog/blog-images.ts"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import { IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB, queueImage } from "@server/files/images.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Images in a post (#418) against a real Postgres with every migration applied: an upload's one
 * stored object, image row, job and audit row, a retried upload, and which widths the website may
 * read. The worker's processing itself is `images.integration.test.ts`'s.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

/** Runs `body` in a fresh database, with an operator to upload as. */
async function withSchema(
  body: (sql: postgres.Sql, actor: BlogActor) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_images_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    const [{ id }] = await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id, first_name, last_name, role)
      SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
    `
    await body(sql, { userId: id, requestId: `req-${id}` })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47])

/** A file store in memory that records what was put and deleted. */
function memoryFiles() {
  const objects = new Map<string, Uint8Array>()
  const put: string[] = []
  const deleted: string[] = []
  return {
    objects,
    put,
    deleted,
    files: {
      put: (
        key: string,
        bytes: Uint8Array,
      ) => (put.push(key), objects.set(key, bytes), Promise.resolve()),
      delete: (key: string) => (deleted.push(key), objects.delete(key), Promise.resolve()),
    },
    read: (key: string) => Promise.resolve(objects.get(key) ?? null),
  }
}

/** Stores one width of image `id` as the worker would, its bytes the width's name. */
async function addWidth(
  sql: postgres.Sql,
  store: ReturnType<typeof memoryFiles>,
  id: string,
  file: string,
  width: number,
) {
  const key = `${blogImageObjectKey(id)}/${file}`
  const type = file.endsWith(`.avif`) ? `image/avif` : `image/webp`
  store.objects.set(key, new TextEncoder().encode(file))
  await sql`
    INSERT INTO image_variants (object_key, image_id, content_type, width, height)
    VALUES (${key}, ${id}, ${type}, ${width}, ${width})
  `
}

const text = (file: { bytes: Uint8Array } | null) =>
  file ? new TextDecoder().decode(file.bytes) : null

Deno.test(`an upload stores its bytes once, queues its processing and writes one audit row, however often it is sent`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const id = uuidV7()
    const input = { id, bytes: PNG, contentType: `image/png` }

    expect(await addBlogImage(sql, store.files, input, actor)).toBe(true)
    expect(await addBlogImage(sql, store.files, input, actor)).toBe(false)

    expect({ put: store.put, deleted: store.deleted }).toEqual({
      put: [blogImageObjectKey(id)],
      deleted: [],
    })
    const [row] = await sql<{ objectKey: string; createdBy: number }[]>`
      SELECT im.object_key, b.created_by FROM images im JOIN blog_images b USING (id)
    `
    expect(row).toEqual({ objectKey: blogImageObjectKey(id), createdBy: actor.userId })
    const jobs = await sql<{ eventKind: string }[]>`
      SELECT event_kind FROM outbox_events WHERE aggregate_id = ${id}
    `
    expect(jobs.map((job) => job.eventKind)).toEqual([IMAGE_PROCESS_JOB])
    const audit = await sql<{ eventKind: string; actorUserId: number; requestId: string }[]>`
      SELECT event_kind, actor_user_id, request_id FROM audit_events WHERE entity_id = ${id}
    `
    expect(audit).toEqual([
      {
        eventKind: BLOG_IMAGE_AUDIT_KINDS.uploaded,
        actorUserId: actor.userId,
        requestId: actor.requestId,
      },
    ])
  })
})

Deno.test(`two uploads with one id at once keep one image and store its bytes once`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const input = { id: uuidV7(), bytes: PNG, contentType: `image/png` }

    const answers = await Promise.all([
      addBlogImage(sql, store.files, input, actor),
      addBlogImage(sql, store.files, input, actor),
    ])

    expect(answers.sort()).toEqual([false, true])
    expect(store.put).toHaveLength(1)
  })
})

Deno.test(`an id another kind of image holds is refused, and nothing is stored`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const id = uuidV7()
    await queueImage(sql, id, `pictures/${id}`)

    const upload = addBlogImage(
      sql,
      store.files,
      { id, bytes: PNG, contentType: `image/png` },
      actor,
    )

    await expect(upload).rejects.toThrow(BlogImageError)
    expect(store.put).toEqual([])
    expect(await sql`SELECT 1 FROM blog_images`).toHaveLength(0)
  })
})

Deno.test(`a failed upload cannot delete a retry's bytes during cleanup`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const id = uuidV7()
    const input = { id, bytes: PNG, contentType: `image/png` }
    let retried = false
    const files = {
      ...store.files,
      async delete(key: string) {
        // A retry can replace the object before this deletion only if it can take the lock.
        const [{ available }] = await sql`
          SELECT pg_try_advisory_xact_lock(hashtextextended(${`blog-image:${id}`}, 0)) AS available
        `
        if (available) retried = await addBlogImage(sql, store.files, input, actor)
        await store.files.delete(key)
      },
    }
    // Overflow created_by after the object was stored.
    await expect(addBlogImage(sql, files, input, { ...actor, userId: 2 ** 31 })).rejects.toThrow()
    expect(store.deleted).toEqual([blogImageObjectKey(id)])
    if (!retried) expect(await addBlogImage(sql, store.files, input, actor)).toBe(true)
    expect(await store.read(blogImageObjectKey(id))).toEqual(PNG)
  })
})

Deno.test(`a lost commit response keeps the uploaded image for a retry`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const input = { id: uuidV7(), bytes: PNG, contentType: `image/png` }
    let first = true
    const connection = new Proxy(sql, {
      get(target, property) {
        if (property !== `begin` || !first) return Reflect.get(target, property)
        first = false
        return async (body: (tx: postgres.TransactionSql) => Promise<boolean>) => {
          await target.begin(body)
          throw new Error(`lost commit response`)
        }
      },
    })
    await expect(addBlogImage(connection, store.files, input, actor)).rejects.toThrow(
      `lost commit response`,
    )
    expect(await addBlogImage(sql, store.files, input, actor)).toBe(false)
    expect(await store.read(blogImageObjectKey(input.id))).toEqual(PNG)
  })
})

Deno.test(`a lost PUT response leaves no unowned image bytes`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const input = { id: uuidV7(), bytes: PNG, contentType: `image/png` }
    const files = {
      ...store.files,
      async put(key: string, bytes: Uint8Array) {
        await store.files.put(key, bytes)
        throw new Error(`lost PUT response`)
      },
    }
    await expect(addBlogImage(sql, files, input, actor)).rejects.toThrow(`lost PUT response`)
    expect(store.objects.size).toBe(0)
    expect(await addBlogImage(sql, store.files, input, actor)).toBe(true)
    expect(await addBlogImage(sql, files, input, actor)).toBe(false)
    expect(await store.read(blogImageObjectKey(input.id))).toEqual(PNG)
  })
})

Deno.test(`a store that fails stores nothing and keeps no row`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const files = { ...store.files, put: () => Promise.reject(new Error(`disk full`)) }
    const id = uuidV7()

    const upload = addBlogImage(sql, files, { id, bytes: PNG, contentType: `image/png` }, actor)

    await expect(upload).rejects.toThrow(`disk full`)
    expect(store.objects.size).toBe(0)
    expect(await sql`SELECT 1 FROM images`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM audit_events WHERE entity_id = ${id}`).toHaveLength(0)
  })
})

Deno.test(`the website reads the widest WebP made so far, final once every width is, and never the original`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const id = uuidV7()
    await addBlogImage(sql, store.files, { id, bytes: PNG, contentType: `image/png` }, actor)
    const read = (file: string) => readBlogImageFile(sql, store.read, id, file)

    // Before the worker made any width, nothing is served, the original included.
    expect(await read(`widest.webp`)).toBeNull()
    expect(store.objects.has(blogImageObjectKey(id))).toBe(true)

    await addWidth(sql, store, id, `480.avif`, 480)
    await addWidth(sql, store, id, `480.webp`, 480)
    expect(await read(`widest.webp`)).toMatchObject({ contentType: `image/webp`, final: false })
    expect(text(await read(`widest.webp`))).toBe(`480.webp`)

    await addWidth(sql, store, id, `960.webp`, 960)
    await sql`UPDATE images SET processed_at = now() WHERE id = ${id}`
    expect(await read(`widest.webp`)).toMatchObject({ final: true })
    expect(text(await read(`widest.webp`))).toBe(`960.webp`)
    expect(await read(`480.avif`)).toMatchObject({ contentType: `image/avif`, final: true })
    expect(await read(`1920.webp`)).toBeNull()
    expect(await read(`original`)).toBeNull()
  })
})

Deno.test(`the website reads nothing of a refused image, an unknown id or another kind of image`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const refused = uuidV7()
    await addBlogImage(
      sql,
      store.files,
      { id: refused, bytes: PNG, contentType: `image/png` },
      actor,
    )
    await addWidth(sql, store, refused, `480.webp`, 480)
    await sql`UPDATE images SET processed_at = now(), refused = 1 WHERE id = ${refused}`
    const picture = uuidV7()
    await queueImage(sql, picture, blogImageObjectKey(picture))
    await addWidth(sql, store, picture, `480.webp`, 480)

    expect(await readBlogImageFile(sql, store.read, refused, `widest.webp`)).toBeNull()
    expect(await readBlogImageFile(sql, store.read, uuidV7(), `widest.webp`)).toBeNull()
    expect(await readBlogImageFile(sql, store.read, picture, `widest.webp`)).toBeNull()
  })
})

Deno.test(`an unfinished blog image gets its job back once, the job its progress needs`, async () => {
  await withSchema(async (sql, actor) => {
    const store = memoryFiles()
    const fresh = uuidV7()
    const started = uuidV7()
    const done = uuidV7()
    for (const id of [fresh, started, done]) {
      await addBlogImage(sql, store.files, { id, bytes: PNG, contentType: `image/png` }, actor)
    }
    await addWidth(sql, store, started, `480.webp`, 480)
    await sql`UPDATE images SET processed_at = now() WHERE id = ${done}`
    // What the demo's wipe leaves: no job at all.
    await sql`DELETE FROM outbox_events`

    expect(await queueUnfinishedBlogImages(sql)).toBe(2)
    expect(await queueUnfinishedBlogImages(sql)).toBe(0)
    const jobs = await sql<{ aggregateId: string; eventKind: string }[]>`
      SELECT aggregate_id, event_kind FROM outbox_events ORDER BY event_kind
    `
    expect(jobs).toEqual([
      { aggregateId: fresh, eventKind: IMAGE_PROCESS_JOB },
      { aggregateId: started, eventKind: IMAGE_WIDTHS_JOB },
    ])
  })
})
