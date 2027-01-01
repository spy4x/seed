/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { processImage } from "@spy4x/server/images"
import type { ServerFiles } from "@server/files/files.ts"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import { imageProcessJob, type ImageScratch, imageWidthsJob } from "@server/files/images.ts"
import { setUserPicture } from "@server/auth/profile-pictures.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * Integration tests for image variant cleanup on `files.put` and `sql.begin` failures, and
 * preserving live variants on retry. Needs Postgres via `run-throwaway.sh`.
 */

function memoryFiles() {
  const stored = new Map<string, Uint8Array>()
  const files: ServerFiles = {
    put: (key, body) => (stored.set(key, body), Promise.resolve()),
    read: (key) => Promise.resolve(stored.get(key) ?? null),
    delete: (key) => (stored.delete(key), Promise.resolve()),
    readRange: () => Promise.resolve(null),
    deleteOlderThan: () => Promise.resolve(0),
  }
  return { files, stored }
}

function memoryScratch() {
  const written = new Map<string, Uint8Array>()
  let next = 0
  const scratch: ImageScratch = {
    open(bytes) {
      const dir = `/scratch/${next++}`
      written.set(`${dir}/original`, bytes)
      return Promise.resolve({ dir, input: `${dir}/original` })
    },
    read: (path) => Promise.resolve(written.get(path)!),
    close(dir) {
      for (const path of [...written.keys()]) if (path.startsWith(`${dir}/`)) written.delete(path)
      return Promise.resolve()
    },
  }
  return { scratch, written }
}

function fakeProcess(written: Map<string, Uint8Array>): typeof processImage {
  return (_input, dir, options) => {
    const widths = [...new Set((options?.widths ?? [480, 960]).map((w) => Math.min(w, 960)))]
    const output = (["avif", "webp"] as const).flatMap((extension) =>
      widths.map((width) => {
        const path = `${dir}/${width}.${extension}`
        written.set(path, new TextEncoder().encode(`${extension} bytes`))
        return { path, type: `image/${extension}` as const, width, height: width * 3 / 4 }
      })
    )
    return Promise.resolve({ success: true, output })
  }
}

async function personWithPicture(sql: postgres.Sql, stored: Map<string, Uint8Array>) {
  const userId = await insertUser(sql)
  const id = uuidV7()
  stored.set(`pictures/${id}`, new TextEncoder().encode(`heic with gps`))
  await sql.begin((tx) => setUserPicture(tx, userId, { id, contentType: `image/heic` }))
  return {
    userId,
    id,
    event: { id: uuidV7(), aggregateId: id } as Parameters<ReturnType<typeof imageProcessJob>>[0],
  }
}

async function variantsOf(sql: postgres.Sql, id: string) {
  return await sql<{ objectKey: string; contentType: string; width: number }[]>`
    SELECT object_key, content_type, width FROM image_variants WHERE image_id = ${id}
    ORDER BY object_key
  `
}

async function queuedDeletions(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM file_deletions ORDER BY object_key
  `
  return rows.map((row) => row.objectKey)
}

Deno.test("a store failure on the first variant skips cleanup and keeps the original", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    const deleted: string[] = []
    const failing: ServerFiles = {
      ...files,
      put: () => Promise.reject(new Error(`store down`)),
      delete: (key) => (deleted.push(key), Promise.resolve()),
    }

    await expect(
      imageProcessJob({ sql, files: failing, scratch, process: fakeProcess(written) })(event),
    ).rejects.toThrow(`store down`)

    expect(deleted).toEqual([])
    expect([...stored.keys()]).toEqual([`pictures/${id}`])
    expect(await variantsOf(sql, id)).toEqual([])
  })
})

Deno.test("a store failure on the second variant deletes the first and keeps the original", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    let putCount = 0
    const failingSecond: ServerFiles = {
      ...files,
      put(key, body) {
        putCount++
        if (putCount === 2) return Promise.reject(new Error(`second put failed`))
        return files.put(key, body)
      },
    }

    await expect(
      imageProcessJob({ sql, files: failingSecond, scratch, process: fakeProcess(written) })(
        event,
      ),
    ).rejects.toThrow(`second put failed`)

    expect([...stored.keys()]).toEqual([`pictures/${id}`])
    expect(await queuedDeletions(sql)).toEqual([])
    expect(await variantsOf(sql, id)).toEqual([])
  })
})

Deno.test("a store failure on the second variant queues the first if delete fails, and retry clears the queue so cleanup keeps the live variant", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    let putCount = 0
    const failingSecondAndDelete: ServerFiles = {
      ...files,
      put(key, body) {
        putCount++
        if (putCount === 2) return Promise.reject(new Error(`second put failed`))
        return files.put(key, body)
      },
      delete: () => Promise.reject(new Error(`delete down`)),
    }

    await expect(
      imageProcessJob({
        sql,
        files: failingSecondAndDelete,
        scratch,
        process: fakeProcess(written),
      })(event),
    ).rejects.toThrow(`second put failed`)

    expect(await queuedDeletions(sql)).toEqual([`pictures/${id}/480.avif`])
    expect(stored.has(`pictures/${id}/480.avif`)).toBe(true)

    // Retry succeeds and clears the stale queued deletion for the deterministic key.
    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })(event)
    expect(await queuedDeletions(sql)).toEqual([])
    expect((await variantsOf(sql, id)).map((v) => v.objectKey)).toEqual([
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
    ])

    // Even if a stale deletion row existed for a live variant, cleanup leaves it alone.
    await sql`INSERT INTO file_deletions (object_key) VALUES (${`pictures/${id}/480.avif`})`
    const cleaned = await cleanUpAttachments(sql, files)
    expect(cleaned.deleted).toBe(0)
    expect(stored.has(`pictures/${id}/480.avif`)).toBe(true)
  })
})

Deno.test("a failure in imageWidthsJob does not delete already-committed narrow variants", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)

    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })(event)
    expect([...stored.keys()].sort()).toEqual([
      `pictures/${id}`,
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
    ])

    let putCount = 0
    const failingSecondWidth: ServerFiles = {
      ...files,
      put(key, body) {
        putCount++
        if (putCount === 2) return Promise.reject(new Error(`second width put failed`))
        return files.put(key, body)
      },
    }

    await expect(
      imageWidthsJob({ sql, files: failingSecondWidth, scratch, process: fakeProcess(written) })(
        event,
      ),
    ).rejects.toThrow(`second width put failed`)

    // Committed 480.* variants stay untouched; newly uploaded 960.avif is cleaned up.
    expect([...stored.keys()].sort()).toEqual([
      `pictures/${id}`,
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
    ])
    expect(await queuedDeletions(sql)).toEqual([])
  })
})

Deno.test("a known-uncommitted Postgres error in sql.begin cleans up uploaded variants", async () => {
  for (const code of [`40001`, `40P01`, `23503`]) {
    await withSchema(async (sql) => {
      const { files, stored } = memoryFiles()
      const { scratch, written } = memoryScratch()
      const { id, event } = await personWithPicture(sql, stored)
      const pgError = Object.assign(new Error(`pg error ${code}`), { code })
      const failingBegin = new Proxy(sql, {
        get(target, prop, receiver) {
          if (prop === `begin`) return () => Promise.reject(pgError)
          return Reflect.get(target, prop, receiver)
        },
      })

      await expect(
        imageProcessJob({
          sql: failingBegin,
          files,
          scratch,
          process: fakeProcess(written),
        })(event),
      ).rejects.toThrow(`pg error ${code}`)

      expect([...stored.keys()], code).toEqual([`pictures/${id}`])
      expect(await queuedDeletions(sql), code).toEqual([])
    })
  }
})

Deno.test("an ambiguous error in sql.begin leaves uploaded variants untouched", async () => {
  const cases: { name: string; error: Error }[] = [
    { name: `no SQLSTATE`, error: new Error(`network timeout`) },
    { name: `08006`, error: Object.assign(new Error(`connection failure`), { code: `08006` }) },
    { name: `57P01`, error: Object.assign(new Error(`admin shutdown`), { code: `57P01` }) },
  ]
  for (const { name, error } of cases) {
    await withSchema(async (sql) => {
      const { files, stored } = memoryFiles()
      const { scratch, written } = memoryScratch()
      const { id, event } = await personWithPicture(sql, stored)
      const failingBegin = new Proxy(sql, {
        get(target, prop, receiver) {
          if (prop === `begin`) return () => Promise.reject(error)
          return Reflect.get(target, prop, receiver)
        },
      })

      await expect(
        imageProcessJob({
          sql: failingBegin,
          files,
          scratch,
          process: fakeProcess(written),
        })(event),
      ).rejects.toThrow(error.message)

      expect([...stored.keys()].sort(), name).toEqual([
        `pictures/${id}`,
        `pictures/${id}/480.avif`,
        `pictures/${id}/480.webp`,
      ])
      expect(await queuedDeletions(sql), name).toEqual([])
    })
  }
})
