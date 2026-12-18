/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { PictureState } from "@domain/identity"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import type { processImage } from "@spy4x/server/images"
import { JobPublisher, OutboxProcessor, PostgresOutboxRepository } from "@spy4x/server/outbox"
import { readablePicture } from "@server/auth/profile-pictures.ts"
import type { ServerFiles } from "@server/files/files.ts"
import {
  IMAGE_PROCESS_JOB,
  IMAGE_WIDTHS_JOB,
  imageProcessJob,
  type ImageScratch,
  imageWidthsJob,
} from "@server/files/images.ts"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { OUTBOX_LANES } from "@server/jobs/wiring.ts"
import { applyMigrations, migrationNames } from "./migrations.ts"

/**
 * Backfill migration for profile pictures kept before #467 (spy4x/seed#1611): every existing
 * picture without an `images` row is queued once for image processing, marked preparing, and
 * ignored on any rerun. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`); it fails when they are missing rather than skipping.
 */

const BACKFILL_MIGRATION = `2026_12_27_0001_profile_picture_images_backfill.sql`

/** Runs `body` against a fresh schema migrated up to the migration just before the backfill. */
async function withPreBackfillSchema(
  body: (sql: postgres.Sql, remaining: readonly string[]) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `picture_backfill_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 2,
    transform: postgres.camel,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    const names = migrationNames()
    const at = names.indexOf(BACKFILL_MIGRATION)
    expect(at).toBeGreaterThan(0)
    await applyMigrations(sql, names.slice(0, at))
    await body(sql, names.slice(at))
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
}

/** Inserts an auth user and matching `users` row, answering its id. */
async function insertPerson(
  sql: postgres.Sql,
  options: {
    firstName: string
    pictureId?: string
    pictureType?: string
    pictureState?: PictureState
    deleted?: boolean
  },
): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    WITH auth_user AS (
      INSERT INTO auth_users (deleted_at)
      VALUES (${options.deleted ? new Date() : null})
      RETURNING id, deleted_at
    )
    INSERT INTO users (id, first_name, picture_id, picture_type, picture_state, deleted_at)
    SELECT
      id,
      ${options.firstName},
      ${options.pictureId ?? null},
      ${options.pictureType ?? null},
      ${options.pictureState ?? null},
      deleted_at
    FROM auth_user
    RETURNING id
  `
  return row.id
}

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
    const output = ([`avif`, `webp`] as const).flatMap((extension) =>
      widths.map((width) => {
        const path = `${dir}/${width}.${extension}`
        written.set(path, new TextEncoder().encode(`${extension} bytes`))
        return { path, type: `image/${extension}` as const, width, height: width * 3 / 4 }
      })
    )
    return Promise.resolve({ success: true, output })
  }
}

Deno.test(`backfill queues each picture without an images row once and is idempotent on a second run (#1611)`, async () => {
  await withPreBackfillSchema(async (sql, remaining) => {
    const legacyLivePicture = uuidV7()
    const legacyDeletedPicture = uuidV7()
    const processedPicture = uuidV7()
    const refusedPicture = uuidV7()

    const legacyLive = await insertPerson(sql, {
      firstName: `Ada`,
      pictureId: legacyLivePicture,
      pictureType: `image/jpeg`,
      pictureState: PictureState.Ready,
    })
    const legacyDeleted = await insertPerson(sql, {
      firstName: `Grace`,
      pictureId: legacyDeletedPicture,
      pictureType: `image/png`,
      pictureState: PictureState.Ready,
      deleted: true,
    })
    const processed = await insertPerson(sql, {
      firstName: `Lin`,
      pictureId: processedPicture,
      pictureType: `image/webp`,
      pictureState: PictureState.Ready,
    })
    await sql`
      INSERT INTO images (id, object_key, processed_at)
      VALUES (${processedPicture}, ${`pictures/${processedPicture}`}, now())
    `
    const refused = await insertPerson(sql, {
      firstName: `Sam`,
      pictureId: refusedPicture,
      pictureType: `image/jpeg`,
      pictureState: PictureState.Refused,
    })
    await sql`
      INSERT INTO images (id, object_key, processed_at, refused)
      VALUES (${refusedPicture}, ${`pictures/${refusedPicture}`}, now(), 1)
    `
    const withoutPicture = await insertPerson(sql, { firstName: `Noa` })

    const beforeUpdatedAt = await sql<{ id: number; updatedAt: Date }[]>`
      SELECT id, updated_at FROM users WHERE id IN (${processed}, ${refused}, ${withoutPicture})
      ORDER BY id
    `

    await applyMigrations(sql, remaining)

    // Both pictures without an `images` row now have one and a single queued job.
    const imageRows = await sql<{ id: string; objectKey: string; processedAt: Date | null }[]>`
      SELECT id, object_key, processed_at FROM images
      WHERE id IN (${legacyLivePicture}, ${legacyDeletedPicture})
      ORDER BY id
    `
    expect(imageRows).toEqual(
      [legacyLivePicture, legacyDeletedPicture].sort().map((id) => ({
        id,
        objectKey: `pictures/${id}`,
        processedAt: null,
      })),
    )

    const queuedJobs = await sql<{
      id: string
      eventKind: string
      aggregateType: string
      aggregateId: string
      groupId: string | null
      actorUserId: number | null
      processedAt: Date | null
    }[]>`
      SELECT id, event_kind, aggregate_type, aggregate_id, group_id, actor_user_id, processed_at
      FROM outbox_events
      WHERE event_kind = ${IMAGE_PROCESS_JOB}
      ORDER BY aggregate_id
    `
    expect(queuedJobs.length).toBe(2)
    expect(queuedJobs.map((job) => job.aggregateId)).toEqual(
      [legacyLivePicture, legacyDeletedPicture].sort(),
    )
    for (const job of queuedJobs) {
      expect(isUuid(job.id, 7)).toBe(true)
      expect(job.eventKind).toBe(IMAGE_PROCESS_JOB)
      expect(job.aggregateType).toBe(JOB_AGGREGATE)
      expect(job.groupId).toBe(null)
      expect(job.actorUserId).toBe(null)
      expect(job.processedAt).toBe(null)
    }

    // Legacy pictures move to Preparing; already-tracked pictures and pictureless users stay untouched.
    const states = await sql<{ id: number; pictureState: number | null }[]>`
      SELECT id, picture_state FROM users ORDER BY id
    `
    expect(states).toEqual([
      { id: legacyLive, pictureState: PictureState.Preparing },
      { id: legacyDeleted, pictureState: PictureState.Preparing },
      { id: processed, pictureState: PictureState.Ready },
      { id: refused, pictureState: PictureState.Refused },
      { id: withoutPicture, pictureState: null },
    ])

    const afterUpdatedAt = await sql<{ id: number; updatedAt: Date }[]>`
      SELECT id, updated_at FROM users WHERE id IN (${processed}, ${refused}, ${withoutPicture})
      ORDER BY id
    `
    expect(afterUpdatedAt).toEqual(beforeUpdatedAt)

    // Verification query: no live user's picture lacks an `images` row.
    const [{ missing }] = await sql<{ missing: number }[]>`
      SELECT count(*)::int AS missing
      FROM users
      LEFT JOIN images ON images.id = users.picture_id
      WHERE users.deleted_at IS NULL
        AND users.picture_id IS NOT NULL
        AND images.id IS NULL
    `
    expect(missing).toBe(0)

    // Running the backfill migration a second time queues nothing new.
    await applyMigrations(sql, [BACKFILL_MIGRATION])
    const [{ jobCount }] = await sql<{ jobCount: number }[]>`
      SELECT count(*)::int AS job_count FROM outbox_events WHERE event_kind = ${IMAGE_PROCESS_JOB}
    `
    expect(jobCount).toBe(2)
  })
})

Deno.test(`worker drains a backfilled picture job, strips metadata via variants, and deletes the original (#1611)`, async () => {
  await withPreBackfillSchema(async (sql, remaining) => {
    const { files, stored } = memoryFiles()
    const { scratch, written } = memoryScratch()
    const pictureId = uuidV7()
    const userId = await insertPerson(sql, {
      firstName: `Ada`,
      pictureId,
      pictureType: `image/jpeg`,
      pictureState: PictureState.Ready,
    })
    stored.set(`pictures/${pictureId}`, new TextEncoder().encode(`jpeg with exif gps`))

    // Before backfill: served directly as the unstripped original.
    expect(await readablePicture(sql, pictureId, userId)).toEqual({
      id: pictureId,
      contentType: `image/jpeg`,
      objectKey: `pictures/${pictureId}`,
    })

    await applyMigrations(sql, remaining)

    // Right after backfill: original is no longer served while waiting for the worker.
    expect(await readablePicture(sql, pictureId, userId)).toBe(null)

    const deps = { sql, files, scratch, process: fakeProcess(written) }
    const processor = new OutboxProcessor(
      new PostgresOutboxRepository(sql, { kinds: OUTBOX_LANES[0] }),
      new JobPublisher({
        aggregateType: JOB_AGGREGATE,
        handlers: {
          [IMAGE_PROCESS_JOB]: imageProcessJob(deps),
          [IMAGE_WIDTHS_JOB]: imageWidthsJob(deps),
        },
        fallback: { publish: () => Promise.resolve() },
      }),
    )

    // First drain runs `files.image-process` (narrowest width + queues `files.image-widths`).
    expect(await processor.drainOnce()).toEqual({ claimed: 1, published: 1, failed: 0 })
    // Second drain runs `files.image-widths` (wider widths + marks ready + deletes original).
    expect(await processor.drainOnce()).toEqual({ claimed: 1, published: 1, failed: 0 })
    expect(await processor.drainOnce()).toEqual({ claimed: 0, published: 0, failed: 0 })

    expect(stored.has(`pictures/${pictureId}`)).toBe(false)
    expect([...stored.keys()].sort()).toEqual([
      `pictures/${pictureId}/480.avif`,
      `pictures/${pictureId}/480.webp`,
      `pictures/${pictureId}/960.avif`,
      `pictures/${pictureId}/960.webp`,
    ])
    expect(await readablePicture(sql, pictureId, userId)).toEqual({
      id: pictureId,
      contentType: `image/webp`,
      objectKey: `pictures/${pictureId}/480.webp`,
    })
    const [user] = await sql<{ pictureState: number | null }[]>`
      SELECT picture_state FROM users WHERE id = ${userId}
    `
    expect(user.pictureState).toBe(PictureState.Ready)

    // Re-running the backfill after processing finishes queues nothing and keeps Ready state.
    await applyMigrations(sql, [BACKFILL_MIGRATION])
    expect(await processor.drainOnce()).toEqual({ claimed: 0, published: 0, failed: 0 })
    const [afterRerun] = await sql<{ pictureState: number | null }[]>`
      SELECT picture_state FROM users WHERE id = ${userId}
    `
    expect(afterRerun.pictureState).toBe(PictureState.Ready)
  })
})
