/**
 * Processed images (docs/file-uploads.md): an uploaded photo becomes upright AVIF and WebP widths
 * with no metadata, and its original, which may carry where it was taken, is deleted.
 *
 * A feature that keeps a photo calls {@link queueImage} in the transaction that keeps it. The
 * worker then runs `processImage` of `@spy4x/server/images` on it in two jobs. The first,
 * {@link IMAGE_PROCESS_JOB}, makes only the narrowest width, the one the admin's thumbnails show,
 * records it in `image_variants` and queues the second. The second, {@link IMAGE_WIDTHS_JOB},
 * makes the wider ones, marks the image processed and the owner's picture ready (or refused), tells
 * their open pages, and deletes the original last. On the worker's half a CPU the narrowest width
 * takes about a second and the widest AVIF about six, so a batch of photos gets every preview
 * before any photo's wide widths.
 *
 * @module
 */

import type postgres from "postgres"
import type { Logger } from "@spy4x/platform/universal/logger"
import { IMAGE_WIDTHS, ImageRefusal, type ImageResult, processImage } from "@spy4x/server/images"
import { enqueueJob, type JobHandler } from "../jobs/jobs.ts"
import { deleteOrQueue, type ServerFiles } from "./files.ts"
import { queueFileDeletion } from "./upload-ledger.ts"
import { PictureState } from "@domain/identity"
import { announcePictureState } from "../auth/picture-state.ts"

/** The job that makes an image's narrowest width. Its `aboutId` is the `images` row's id. */
export const IMAGE_PROCESS_JOB = `files.image-process`

/** The job that makes an image's wider widths and finishes it. Its `aboutId` is the same id. */
export const IMAGE_WIDTHS_JOB = `files.image-widths`

/** What the first job makes: the width the admin's thumbnails show (`photoThumbnail`). */
export const IMAGE_FIRST_WIDTHS: readonly number[] = IMAGE_WIDTHS.slice(0, 1)

/** What the second job makes: every other width. */
export const IMAGE_LATER_WIDTHS: readonly number[] = IMAGE_WIDTHS.slice(1)

/** How long one image may take before the run is stopped and retried. */
export const IMAGE_PROCESS_TIMEOUT_MS = 120_000

/**
 * The largest image decoded, in pixels: a 50-megapixel phone photo (8192 by 6144) fits. The
 * default `WORKER_MEM_LIMIT` was measured against this size, so raise both together
 * (docs/file-uploads.md, "Memory").
 */
export const IMAGE_PIXEL_LIMIT = 51_000_000

/** An image is refused once this many runs in a row ended while decoding it, with no answer. */
const MAX_LOST_DECODES = 2

/** What a run writes as its job's error code before it decodes, followed by its count. */
const LOST_DECODE = `ImageDecodeLost`

/**
 * Keeps the photo at `objectKey` as image `id` and queues its processing. Inside the transaction
 * that keeps the photo, so a rollback queues nothing.
 */
export async function queueImage(
  sql: postgres.Sql | postgres.TransactionSql,
  id: string,
  objectKey: string,
): Promise<void> {
  await sql`INSERT INTO images (id, object_key) VALUES (${id}, ${objectKey})`
  await enqueueJob(sql, IMAGE_PROCESS_JOB, id, { inMs: 0 })
}

/**
 * A folder of its own for one run, since `vips` reads and writes files. The worker passes one on
 * the local disk (`apps/worker/+main.ts`); a test passes a fake.
 */
export interface ImageScratch {
  /** Makes a new folder, writes `bytes` into it, and answers the folder and the file's path. */
  open(bytes: Uint8Array): Promise<{ dir: string; input: string }>
  read(path: string): Promise<Uint8Array>
  /** Removes the folder and everything in it. */
  close(dir: string): Promise<void>
}

export interface ImageProcessJobDeps {
  sql: postgres.Sql
  /** `null` when the worker has no file store settings: the job fails and is retried. */
  files: ServerFiles | null
  /** `null` when the worker has no disk to work on: the job fails and is retried. */
  scratch: ImageScratch | null
  /** `processImage` unless a test passes its own. */
  process?: typeof processImage
  log?: Pick<Logger, `warn`>
}

interface StoredVariant {
  objectKey: string
  contentType: string
  width: number
  height: number
}

/**
 * Makes the image's narrowest width, stores and records it, and queues {@link IMAGE_WIDTHS_JOB}
 * in the same transaction, so the admin shows the photo while the wider widths are made. A run
 * that finds the width recorded already (a retry after that transaction) queues nothing again. A
 * refused image, or a first run that produces no variants at all, is finished as refused here, as
 * the second job would finish it.
 */
export function imageProcessJob(deps: ImageProcessJobDeps): JobHandler {
  return imageJob(deps, IMAGE_FIRST_WIDTHS, true)
}

/**
 * Makes the image's wider widths and finishes it. An image that is gone (its picture was replaced)
 * does nothing. One processed already only has its original deleted, so a run again, or one after
 * a crash between the transaction and that delete, changes nothing else. A crash before the
 * transaction stores the same variants again under the same keys. A refused image (not an image,
 * too large, or lost while decoding twice in a row) is marked so, drops every variant the first
 * job stored, and loses its original too.
 */
export function imageWidthsJob(deps: ImageProcessJobDeps): JobHandler {
  return imageJob(deps, IMAGE_LATER_WIDTHS, false)
}

function imageJob(
  deps: ImageProcessJobDeps,
  widths: readonly number[],
  first: boolean,
): JobHandler {
  const process = deps.process ?? processImage
  return async (event) => {
    const id = event.aggregateId
    const [image] = await deps.sql<
      { objectKey: string; processedAt: Date | null; lastErrorCode: string | null }[]
    >`
      SELECT object_key, processed_at,
        (SELECT last_error_code FROM outbox_events WHERE id = ${event.id}) AS last_error_code
      FROM images WHERE id = ${id}
    `
    if (!image) return
    const files = deps.files
    if (!files) throw new Error(`the worker has no file store settings`)
    const scratch = deps.scratch
    if (!scratch) throw new Error(`the worker has no folder to process images in`)
    // Objects the store fails to delete wait in `file_deletions` for the worker.
    const forget = (key: string) =>
      deleteOrQueue(files, key, (objectKey) => queueFileDeletion(deps.sql, objectKey), deps.log)
    // Queue failed-run variants without deleting immediately: a concurrent worker may commit the
    // same deterministic key, and `cleanUpAttachments` skips keys present in `image_variants`.
    const queueVariantCleanup = async (objectKey: string) => {
      try {
        await queueFileDeletion(deps.sql, objectKey)
      } catch (error) {
        deps.log?.warn(`could not queue failed image variant deletion`, { key: objectKey, error })
      }
    }
    if (image.processedAt) return await forget(image.objectKey)
    const bytes = await files.read(image.objectKey)
    if (bytes === null) throw new Error(`the image's original is not in the store`)
    // A photo narrower than a later width gets it at its own width, which the first job made.
    const made = new Set(
      (await deps.sql<{ objectKey: string }[]>`
        SELECT object_key FROM image_variants WHERE image_id = ${id}
      `).map((row) => row.objectKey),
    )

    const { dir, input } = await scratch.open(bytes)
    const variants: StoredVariant[] = []
    let refused: ImageRefusal | null = null
    try {
      const result = await decodeOnce(
        deps.sql,
        event.id,
        image.lastErrorCode,
        () =>
          process(input, dir, {
            widths,
            maxPixels: IMAGE_PIXEL_LIMIT,
            signal: AbortSignal.timeout(IMAGE_PROCESS_TIMEOUT_MS),
          }),
      )
      if (!result.success) refused = result.error
      try {
        for (const variant of result.output ?? []) {
          const objectKey = `${image.objectKey}/${variant.path.split(`/`).pop()}`
          if (made.has(objectKey)) continue
          await files.put(objectKey, await scratch.read(variant.path))
          const { type: contentType, width, height } = variant
          variants.push({ objectKey, contentType, width, height })
        }
      } catch (error) {
        for (const variant of variants) await queueVariantCleanup(variant.objectKey)
        throw error
      }
      // A run that produced nothing while no earlier width exists cannot become ready.
      if (result.success && variants.length === 0 && made.size === 0) {
        refused = ImageRefusal.Unreadable
      }
    } finally {
      await scratch.close(dir)
    }

    const finish = !first || refused !== null
    let outcome: { gone: boolean; dropped: string[] }
    try {
      outcome = await deps.sql.begin(async (tx) => {
        // `users` before `images`, as `setUserPicture` and account deletion take them (their trigger
        // deletes the replaced image): the opposite order deadlocks with them.
        await tx`SELECT id FROM users WHERE picture_id = ${id} ORDER BY id FOR UPDATE`
        const [row] = await tx<{ processedAt: Date | null }[]>`
          SELECT processed_at FROM images WHERE id = ${id} FOR UPDATE
        `
        if (!row || row.processedAt) return { gone: !row, dropped: [] as string[] }
        let dropped: string[] = []
        if (finish) {
          await tx`UPDATE images SET processed_at = now(), refused = ${refused} WHERE id = ${id}`
          if (refused !== null) {
            dropped = (await tx<{ objectKey: string }[]>`
              DELETE FROM image_variants WHERE image_id = ${id} RETURNING object_key
            `).map((one) => one.objectKey)
          }
          const owners = await tx<{ id: number }[]>`
            UPDATE users SET updated_at = now(),
              picture_state = ${refused === null ? PictureState.Ready : PictureState.Refused}
            WHERE picture_id = ${id}
            RETURNING id
          `
          for (const owner of owners) await announcePictureState(tx, owner.id)
        }
        let added = 0
        for (const variant of variants) {
          const inserted = await tx`
            INSERT INTO image_variants (object_key, image_id, content_type, width, height)
            VALUES (${variant.objectKey}, ${id}, ${variant.contentType}, ${variant.width},
              ${variant.height})
            ON CONFLICT (object_key) DO NOTHING
          `
          await tx`DELETE FROM file_deletions WHERE object_key = ${variant.objectKey}`
          added += inserted.count
        }
        if (!finish && added > 0) await enqueueJob(tx, IMAGE_WIDTHS_JOB, id, { inMs: 0 })
        return { gone: false, dropped }
      })
    } catch (error) {
      if (isKnownUncommittedPgError(error)) {
        for (const variant of variants) await queueVariantCleanup(variant.objectKey)
      }
      throw error
    }
    const { gone, dropped } = outcome
    // Its picture was replaced meanwhile: these copies belong to no row. (One another run finished
    // first keeps them: they are its variants, under the same keys.)
    if (gone) {
      for (const variant of variants) await forget(variant.objectKey)
    }
    if (gone || finish) await forget(image.objectKey)
    for (const objectKey of dropped) {
      await files.delete(objectKey)
      await deps.sql`DELETE FROM file_deletions WHERE object_key = ${objectKey}`
    }
  }
}

/**
 * Whether `error` carries a Postgres SQLSTATE proving the transaction did not commit.
 * Connection-loss (`08xxx`), ambiguous commit (`40003` `statement_completion_unknown`), and server
 * shutdown/crash (`57P01`/`57P02`/`57P03`) are excluded.
 */
function isKnownUncommittedPgError(error: unknown): boolean {
  if (typeof error !== `object` || error === null || !(`code` in error)) return false
  const { code } = error
  if (typeof code !== `string` || !/^[0-9A-Z]{5}$/.test(code)) return false
  return code !== `40003` && !code.startsWith(`08`) && code !== `57P01` && code !== `57P02` &&
    code !== `57P03`
}

/**
 * Runs `decode`, or refuses the image as too large when the job's last {@link MAX_LOST_DECODES}
 * runs ended inside it with no answer: `vips` was killed, or the whole worker stopped, both of
 * which running out of memory does. The job's attempt count cannot tell, since it also counts the
 * runs a file store that is down failed. So the count is kept as the job's error code, written
 * before decoding. Any run that fails with an answer has its own error's name written over it by
 * the outbox, and one that succeeds clears it, so only lost runs in a row add up.
 */
async function decodeOnce(
  sql: postgres.Sql,
  jobId: string,
  lastErrorCode: string | null,
  decode: () => Promise<ImageResult>,
): Promise<ImageResult> {
  const lost = lastErrorCode?.startsWith(LOST_DECODE)
    ? Number(lastErrorCode.slice(LOST_DECODE.length))
    : 0
  if (lost >= MAX_LOST_DECODES) return { success: false, error: ImageRefusal.TooLarge }
  const code = `${LOST_DECODE}${lost + 1}`
  await sql`UPDATE outbox_events SET last_error_code = ${code} WHERE id = ${jobId}`
  try {
    return await decode()
  } catch (error) {
    // The time limit stops `vips` with SIGTERM; SIGKILL is the system's, when memory runs out.
    if (error instanceof Error && error.message.startsWith(`vips was stopped by SIGKILL`)) {
      error.name = code
    }
    throw error
  }
}
