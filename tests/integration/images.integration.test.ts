/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ImageRefusal, processImage } from "@spy4x/server/images"
import { JobPublisher, OutboxProcessor, PostgresOutboxRepository } from "@spy4x/server/outbox"
import type { ServerFiles } from "@server/files/files.ts"
import {
  IMAGE_PROCESS_JOB,
  IMAGE_WIDTHS_JOB,
  imageProcessJob,
  type ImageProcessJobDeps,
  type ImageScratch,
  imageWidthsJob,
} from "@server/files/images.ts"
import { JOB_RETRY } from "@server/jobs/job-failures.ts"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { readablePicture, setUserPicture } from "@server/auth/profile-pictures.ts"
import { listenForPictureStates } from "@server/auth/picture-state.ts"
import { PictureState, type User, UserMFAStatus } from "@domain/identity"
import { buildMethods } from "@spy4x/platform/cache"
import { ONE_MONTH_IN_SECONDS } from "@spy4x/platform/universal/time-constants"
import { RedisKvStore } from "@spy4x/server/kv"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserProfileGetQuery } from "../../apps/api/cqrs/queries.ts"
import { createUserProfileGetHandler } from "../../apps/api/cqrs/query-handlers/user-profile-get.ts"
import { createCacheService } from "../../apps/api/services/cache-service.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { insertUser, team, withSchema } from "./group-team.ts"

/**
 * Image processing (#464, docs/files.md) against a real Postgres built from schema.sql, with the
 * store, the folder on disk and `vips` faked: what the job keeps, what it deletes, and how a
 * profile picture is served before and after. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * and, for profile reads, "KV_HOSTNAME", "KV_PORT" and "KV_PASSWORD" (`test:integration:throwaway`).
 */

/** A store that keeps what it was given and counts every put. */
function memoryFiles() {
  const stored = new Map<string, Uint8Array>()
  const puts: string[] = []
  const files: ServerFiles = {
    put: (key, body) => (puts.push(key), stored.set(key, body), Promise.resolve()),
    read: (key) => Promise.resolve(stored.get(key) ?? null),
    delete: (key) => (stored.delete(key), Promise.resolve()),
    readRange: () => Promise.resolve(null),
    deleteOlderThan: () => Promise.resolve(0),
  }
  return { files, stored, puts }
}

/** A folder kept in memory; `open` keeps the original under `<dir>/original`. */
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

/**
 * A fake `processImage` for a photo 960 px wide: AVIF and WebP at each width it is asked for, none
 * wider than 960, or the refusal.
 */
function fakeProcess(
  written: Map<string, Uint8Array>,
  refusal: ImageRefusal | null = null,
  during: () => Promise<void> = () => Promise.resolve(),
): typeof processImage {
  return async (_input, dir, options) => {
    await during()
    if (refusal !== null) return { success: false, error: refusal }
    const widths = [...new Set((options?.widths ?? [480, 960]).map((w) => Math.min(w, 960)))]
    const output = (["avif", "webp"] as const).flatMap((extension) =>
      widths.map((width) => {
        const path = `${dir}/${width}.${extension}`
        written.set(path, new TextEncoder().encode(`${extension} bytes`))
        return { path, type: `image/${extension}` as const, width, height: width * 3 / 4 }
      })
    )
    return { success: true, output }
  }
}

/** A person whose picture `id` was just confirmed: its object stored, its image queued. */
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

/** Both jobs, one after the other, as the worker runs them. */
async function processBoth(deps: ImageProcessJobDeps, event: { aggregateId: string }) {
  const job = event as Parameters<ReturnType<typeof imageProcessJob>>[0]
  await imageProcessJob(deps)(job)
  await imageWidthsJob(deps)(job)
}

async function stateOf(sql: postgres.Sql, userId: number) {
  const [row] = await sql<{ pictureState: number | null }[]>`
    SELECT picture_state FROM users WHERE id = ${userId}
  `
  return row.pictureState
}

async function variantsOf(sql: postgres.Sql, id: string) {
  return await sql<{ objectKey: string; contentType: string; width: number }[]>`
    SELECT object_key, content_type, width FROM image_variants WHERE image_id = ${id}
    ORDER BY object_key
  `
}

Deno.test("a new picture is queued, and the job stores its variants and deletes the original", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    expect(await stateOf(sql, userId)).toBe(PictureState.Preparing)
    const [queued] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE event_kind = 'files.image-process' AND aggregate_id = ${id}
    `
    expect(queued.count).toBe(1)

    await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)

    expect([...stored.keys()].sort()).toEqual([
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
      `pictures/${id}/960.avif`,
      `pictures/${id}/960.webp`,
    ])
    expect(await variantsOf(sql, id)).toEqual([
      { objectKey: `pictures/${id}/480.avif`, contentType: `image/avif`, width: 480 },
      { objectKey: `pictures/${id}/480.webp`, contentType: `image/webp`, width: 480 },
      { objectKey: `pictures/${id}/960.avif`, contentType: `image/avif`, width: 960 },
      { objectKey: `pictures/${id}/960.webp`, contentType: `image/webp`, width: 960 },
    ])
    expect(written.size).toBe(0)
  })
})

/** How many runs of the wider widths' job wait for image `id`. */
async function widthsQueued(sql: postgres.Sql, id: string) {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM outbox_events
    WHERE event_kind = ${IMAGE_WIDTHS_JOB} AND aggregate_id = ${id} AND processed_at IS NULL
  `
  return row.count
}

Deno.test("the first job makes only the narrowest width, keeps the original and queues the rest", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)

    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })(event)

    expect([...stored.keys()].sort()).toEqual([
      `pictures/${id}`,
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
    ])
    expect((await variantsOf(sql, id)).map((variant) => variant.width)).toEqual([480, 480])
    expect(await widthsQueued(sql, id)).toBe(1)
    expect(await stateOf(sql, userId)).toBe(PictureState.Preparing)
    // Shown already: the narrowest WebP is what a thumbnail asks for.
    expect((await readablePicture(sql, id, userId))?.objectKey).toBe(`pictures/${id}/480.webp`)
  })
})

Deno.test("the first job run again stores nothing again and queues the rest only once", async () => {
  await withSchema(async (sql) => {
    const { files, stored, puts } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    const first = imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })

    await first(event)
    await first(event)

    expect(puts.length).toBe(2)
    expect(await widthsQueued(sql, id)).toBe(1)
  })
})

Deno.test("a store that fails while the variants are stored keeps the original for the retry", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    const failing = { ...files, put: () => Promise.reject(new Error(`store down`)) }

    await expect(
      imageProcessJob({ sql, files: failing, scratch, process: fakeProcess(written) })(event),
    ).rejects.toThrow(`store down`)

    expect([...stored.keys()]).toEqual([`pictures/${id}`])
    expect(await variantsOf(sql, id)).toEqual([])
  })
})

Deno.test("running the job twice stores nothing again and adds no row", async () => {
  await withSchema(async (sql) => {
    const { files, stored, puts } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { id, event } = await personWithPicture(sql, stored)
    const deps = { sql, files, scratch, process: fakeProcess(written) }

    await processBoth(deps, event)
    await processBoth(deps, event)

    expect(puts.length).toBe(4)
    expect((await variantsOf(sql, id)).length).toBe(4)
    expect(stored.has(`pictures/${id}`)).toBe(false)
  })
})

Deno.test("a refused image keeps no variant, loses its original and is marked refused", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)

    await imageProcessJob({
      sql,
      files,
      scratch,
      process: fakeProcess(written, ImageRefusal.Format),
    })(event)

    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
    expect(stored.size).toBe(0)
    expect(await variantsOf(sql, id)).toEqual([])
    const [image] = await sql<{ refused: number }[]>`SELECT refused FROM images WHERE id = ${id}`
    expect(image.refused).toBe(ImageRefusal.Format)
  })
})

Deno.test("a first job that succeeds with no variants refuses the image instead of leaving it preparing", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    const emptyProcess: typeof processImage = () => Promise.resolve({ success: true, output: [] })

    await imageProcessJob({ sql, files, scratch, process: emptyProcess })(event)

    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
    expect(stored.size).toBe(0)
    expect(await variantsOf(sql, id)).toEqual([])
    expect(await widthsQueued(sql, id)).toBe(0)
    const [image] = await sql<{ processedAt: Date | null; refused: number | null }[]>`
      SELECT processed_at, refused FROM images WHERE id = ${id}
    `
    expect(image.processedAt).not.toBeNull()
    expect(image.refused).toBe(ImageRefusal.Unreadable)
  })
})

/**
 * The real `processImage` over a faked `vips`, for a JPEG that says it is `width` by `height`.
 * Every decode is counted and ends with `signal`.
 */
function fakeVips(width: number, height: number, signal: `SIGKILL` | `SIGTERM` = `SIGKILL`) {
  const fields: Record<string, string> = {
    "vips-loader": `jpegload`,
    width: String(width),
    height: String(height),
    orientation: `1`,
  }
  const counted = { decodes: 0 }
  const process: typeof processImage = (input, dir, options) =>
    processImage(input, dir, {
      ...options,
      spawn: (command, { args }) => ({
        output: () => {
          const header = command === `vipsheader`
          if (!header) counted.decodes++
          return Promise.resolve({
            success: header,
            code: header ? 0 : 137,
            stdout: new TextEncoder().encode(header ? fields[args[1]] : ``),
            stderr: new Uint8Array(),
            signal: header ? null : signal,
          })
        },
      }),
    })
  return { process, counted }
}

/** Runs the image jobs that wait, once each, through the outbox as the worker does. */
async function runWaiting(sql: postgres.Sql, deps: Omit<ImageProcessJobDeps, "sql">) {
  await sql`UPDATE outbox_events SET available_at = now() WHERE processed_at IS NULL`
  await new OutboxProcessor(
    new PostgresOutboxRepository(sql),
    new JobPublisher({
      aggregateType: JOB_AGGREGATE,
      handlers: {
        [IMAGE_PROCESS_JOB]: imageProcessJob({ sql, ...deps }),
        [IMAGE_WIDTHS_JOB]: imageWidthsJob({ sql, ...deps }),
      },
      fallback: { publish: () => Promise.resolve() },
    }),
    JOB_RETRY,
  ).drainOnce()
}

async function refusalOf(sql: postgres.Sql, id: string) {
  const [image] = await sql<
    { refused: number | null }[]
  >`SELECT refused FROM images WHERE id = ${id}`
  return image.refused
}

Deno.test("a picture over the pixel limit is refused as too large before it is decoded", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch } = memoryScratch()
    const { userId, id } = await personWithPicture(sql, stored)
    const { process, counted } = fakeVips(9000, 6000)

    await runWaiting(sql, { files, scratch, process })

    expect(counted.decodes).toBe(0)
    expect(await refusalOf(sql, id)).toBe(ImageRefusal.TooLarge)
    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
  })
})

Deno.test("a phone photo of 50 megapixels is within the pixel limit", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch } = memoryScratch()
    const { id } = await personWithPicture(sql, stored)
    const { process, counted } = fakeVips(8192, 6144)

    await runWaiting(sql, { files, scratch, process })

    expect(counted.decodes).toBe(1)
    expect(await refusalOf(sql, id)).toBeNull()
  })
})

Deno.test("a picture the worker stopped on twice is refused as too large, not decoded again", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch } = memoryScratch()
    const { userId, id } = await personWithPicture(sql, stored)
    let decodes = 0
    for (let attempt = 1; attempt <= 2; attempt++) {
      // A worker that stops reports nothing: its run never comes back.
      const decoding = Promise.withResolvers<void>()
      const process: typeof processImage = () => {
        decodes++
        decoding.resolve()
        return new Promise(() => {})
      }
      void runWaiting(sql, { files, scratch, process })
      await decoding.promise
      expect(await refusalOf(sql, id)).toBeNull()
    }

    await runWaiting(sql, {
      files,
      scratch,
      process: () => (decodes++, Promise.reject(new Error(`decoded again`))),
    })

    expect(decodes).toBe(2)
    expect(await refusalOf(sql, id)).toBe(ImageRefusal.TooLarge)
    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
    expect(stored.size).toBe(0)
  })
})

Deno.test("a picture whose vips was killed twice is refused as too large, not decoded again", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch } = memoryScratch()
    const { userId, id } = await personWithPicture(sql, stored)
    const { process, counted } = fakeVips(4000, 3000)

    for (let attempt = 1; attempt <= 3; attempt++) {
      await runWaiting(sql, { files, scratch, process })
    }

    expect(counted.decodes).toBe(2)
    expect(await refusalOf(sql, id)).toBe(ImageRefusal.TooLarge)
    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
  })
})

Deno.test("a store that is down, or a run out of time, never counts towards refusing a picture", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id } = await personWithPicture(sql, stored)
    const process = fakeProcess(written)
    const down = () => Promise.reject(new Error(`store down`))
    const slow = fakeVips(4000, 3000, `SIGTERM`)

    for (let attempt = 1; attempt <= 3; attempt++) {
      await runWaiting(sql, { files: { ...files, read: down }, scratch, process })
      await runWaiting(sql, { files: { ...files, put: down }, scratch, process })
    }
    // In a row of their own: another failure between two of them would reset a count.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await runWaiting(sql, { files, scratch, process: slow.process })
    }
    expect(slow.counted.decodes).toBe(3)
    expect(await refusalOf(sql, id)).toBeNull()

    await runWaiting(sql, { files, scratch, process })
    await runWaiting(sql, { files, scratch, process })
    expect(await stateOf(sql, userId)).toBe(PictureState.Ready)
  })
})

Deno.test("a second job that refuses an image the first accepted drops its narrow width and original", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)

    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })(event)
    expect((await variantsOf(sql, id)).length).toBe(2)

    await imageWidthsJob({
      sql,
      files,
      scratch,
      process: fakeProcess(written, ImageRefusal.Format),
    })(event)

    expect(await stateOf(sql, userId)).toBe(PictureState.Refused)
    expect(stored.size).toBe(0)
    expect(await variantsOf(sql, id)).toEqual([])
    expect(await readablePicture(sql, id, userId)).toBeNull()
    const [image] = await sql<{ processedAt: Date | null; refused: number | null }[]>`
      SELECT processed_at, refused FROM images WHERE id = ${id}
    `
    expect(image.processedAt).not.toBeNull()
    expect(image.refused).toBe(ImageRefusal.Format)
    const queued = await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`
    expect(queued).toEqual([])
  })
})

Deno.test("a picture replaced while it is processed leaves no copy behind", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    const replace = () => sql.begin((tx) => setUserPicture(tx, userId, null)).then(() => {})

    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written, null, replace) })(
      event,
    )

    expect([...stored.keys()]).toEqual([])
    const [image] = await sql`SELECT 1 FROM images WHERE id = ${id}`
    expect(image).toBeUndefined()
  })
})

/** The object keys waiting in `file_deletions`, in order. */
async function queuedDeletions(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM file_deletions ORDER BY object_key
  `
  return rows.map((row) => row.objectKey)
}

/** `files` with every delete refused, as by a store that does not answer. */
function failingDeletes(files: ServerFiles): ServerFiles {
  return { ...files, delete: () => Promise.reject(new Error(`store down`)) }
}

Deno.test("an original the store fails to delete once processed is queued, on every run, and the picture is ready", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    const deps = { sql, files: failingDeletes(files), scratch, process: fakeProcess(written) }

    await processBoth(deps, event)
    expect(await stateOf(sql, userId)).toBe(PictureState.Ready)
    expect(await queuedDeletions(sql)).toEqual([`pictures/${id}`])

    // A run again after the image was processed queues the original again.
    await sql`DELETE FROM file_deletions`
    await imageWidthsJob(deps)(event)
    expect(await queuedDeletions(sql)).toEqual([`pictures/${id}`])
    expect(stored.has(`pictures/${id}`)).toBe(true)
  })
})

Deno.test("a picture replaced while it is processed queues every copy the store fails to delete", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    const replace = () => sql.begin((tx) => setUserPicture(tx, userId, null)).then(() => {})
    const process = fakeProcess(written, null, replace)

    await imageProcessJob({ sql, files: failingDeletes(files), scratch, process })(event)

    expect(await queuedDeletions(sql)).toEqual([
      `pictures/${id}`,
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
    ])
  })
})

Deno.test("a picture replaced while the last job finishes waits on the person, not the image, and never deadlocks", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    const held = Promise.withResolvers<number>()
    const release = Promise.withResolvers<void>()
    let replacement: Promise<void> = Promise.resolve()
    // A replacement that has locked the person's row, as `setUserPicture` does, and goes on to
    // delete the image only once released.
    const lockPerson = () => {
      replacement = sql.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
        const [{ pid }] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
        held.resolve(pid)
        await release.promise
        await setUserPicture(tx, userId, null)
      }).then(() => {})
      return held.promise.then(() => {})
    }

    await imageProcessJob({ sql, files, scratch, process: fakeProcess(written) })(event)
    // The second job is the one that marks the person's picture ready.
    const job = imageWidthsJob({
      sql,
      files,
      scratch,
      process: fakeProcess(written, null, lockPerson),
    })(event)
    try {
      const pid = await held.promise
      // Wait until the job's finishing transaction is blocked by the replacement.
      for (let tries = 0;; tries++) {
        const [{ blocked }] = await sql<{ blocked: number }[]>`
          SELECT count(*)::int AS blocked FROM pg_stat_activity
          WHERE ${pid}::int = ANY(pg_blocking_pids(pid))
        `
        if (blocked > 0) break
        if (tries >= 250) throw new Error(`the job never waited on the replacement`)
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      // The job waits on the person's row and holds no lock on the image yet.
      await sql.begin((tx) => tx`SELECT 1 FROM images WHERE id = ${id} FOR UPDATE NOWAIT`)
    } finally {
      release.resolve()
      // Lets a failure above be reported, not a dangling deadlock error.
      await Promise.allSettled([replacement, job])
    }
    // Neither side was chosen as a deadlock victim.
    await replacement
    await job

    // The job took the "replaced meanwhile" path: it kept none of the widths it made.
    expect([...stored.keys()].filter((key) => key.includes(`/960.`))).toEqual([])
    expect(stored.has(`pictures/${id}`)).toBe(false)
    const [image] = await sql`SELECT 1 FROM images WHERE id = ${id}`
    expect(image).toBeUndefined()
  })
})

Deno.test("a picture is served as its narrowest WebP once processed, never as its original", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    expect(await readablePicture(sql, id, userId)).toBeNull()

    await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)

    expect(await readablePicture(sql, id, userId)).toEqual({
      id,
      contentType: `image/webp`,
      objectKey: `pictures/${id}/480.webp`,
    })
  })
})

Deno.test("a picture kept before images were processed is served as stored", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const id = uuidV7()
    await sql`UPDATE users SET picture_id = ${id}, picture_type = 'image/png', picture_state = 2 WHERE id = ${userId}`

    expect(await readablePicture(sql, id, userId)).toEqual({
      id,
      contentType: `image/png`,
      objectKey: `pictures/${id}`,
    })
  })
})

Deno.test("replacing a processed picture queues its original and every variant for deletion", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, id, event } = await personWithPicture(sql, stored)
    await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)

    await sql.begin((tx) => setUserPicture(tx, userId, null))

    const queued = await sql<{ objectKey: string }[]>`
      SELECT object_key FROM file_deletions ORDER BY object_key
    `
    expect(queued.map((row) => row.objectKey)).toEqual([
      `pictures/${id}`,
      `pictures/${id}/480.avif`,
      `pictures/${id}/480.webp`,
      `pictures/${id}/960.avif`,
      `pictures/${id}/960.webp`,
    ])
    expect(await variantsOf(sql, id)).toEqual([])
  })
})

for (const state of [PictureState.Ready, PictureState.Refused]) {
  Deno.test(`profile.get sees the picture become ${PictureState[state]} after reading Preparing`, async () => {
    await withSchema(async (sql) => {
      const { files, stored } = memoryFiles()
      const { scratch, written } = memoryScratch()
      const { userId, event } = await personWithPicture(sql, stored)
      const kv = await RedisKvStore.connect(
        Deno.env.get("KV_HOSTNAME")!,
        Number(Deno.env.get("KV_PORT")),
        uuidV7(),
        { password: Deno.env.get("KV_PASSWORD")! },
      )
      const userCache = buildMethods<User>(createCacheService(kv), "user", ONE_MONTH_IN_SECONDS)
      try {
        const db = new AppDbBase({ sql, userCache })
        const get = createUserProfileGetHandler(db)
        const actor = {
          userId,
          userMfa: UserMFAStatus.NOT_CONFIGURED,
          sessionSecondFactor: SecondFactorStatus.NotRequired,
        }
        const query = new UserProfileGetQuery({ actor })
        expect((await get(query)).user.pictureState).toBe(PictureState.Preparing)
        await db.user.findOneCached({ id: userId })
        if (state === PictureState.Ready) {
          await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)
        } else {
          const process = fakeProcess(written, ImageRefusal.Format)
          await imageProcessJob({ sql, files, scratch, process })(event)
        }
        expect((await userCache.get(userId))?.pictureState).toBe(PictureState.Preparing)
        expect((await get(query)).user.pictureState).toBe(state)
      } finally {
        await userCache.delete(userId)
        kv.close()
      }
    })
  })
}

Deno.test("a processed picture becomes ready, and the person's open pages are told", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { userId, event } = await personWithPicture(sql, stored)
    const heard: number[] = []
    const told = Promise.withResolvers<void>()
    const stop = await listenForPictureStates(
      sql,
      (id) => {
        heard.push(id)
        if (id === userId) told.resolve()
      },
      () => {
        // Only the worker's announcement counts here.
      },
    )
    try {
      await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)
      const timer = setTimeout(() => told.reject(new Error(`no announcement within 5 s`)), 5000)
      await told.promise.finally(() => clearTimeout(timer))
    } finally {
      await stop()
    }

    expect(await stateOf(sql, userId)).toBe(PictureState.Ready)
    expect(heard).toContain(userId)
  })
})

Deno.test("a group lists a member's picture only once it is ready", async () => {
  await withSchema(async (sql) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const { repository, groupId, owner, editor } = await team(sql)
    const id = uuidV7()
    stored.set(`pictures/${id}`, new TextEncoder().encode(`png`))
    await sql.begin((tx) => setUserPicture(tx, editor, { id, contentType: `image/png` }))
    const pictureOf = async () =>
      (await repository.listMembers(groupId, owner))!.members
        .find((member) => member.userId === editor)!.pictureId

    expect(await pictureOf()).toBeNull()
    const event = { id: uuidV7(), aggregateId: id } as Parameters<
      ReturnType<typeof imageProcessJob>
    >[0]
    await processBoth({ sql, files, scratch, process: fakeProcess(written) }, event)
    expect(await pictureOf()).toBe(id)
  })
})
