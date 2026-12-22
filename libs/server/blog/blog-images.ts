/**
 * Images in a post (docs/blog.md, "Images in a post"): an operator uploads one from the editor, it
 * becomes an `images` row (`../files/images.ts`) the worker makes AVIF and WebP widths of, and the
 * website serves those widths at `/blog/images/<id>/<file>`. The original is never served.
 *
 * @module
 */

import type postgres from "postgres"
import {
  BLOG_IMAGE_AUDIT_KINDS,
  BLOG_IMAGE_ENTITY,
  BLOG_IMAGE_FILE_PATTERN,
  BLOG_IMAGE_WIDEST_FILE,
  BlogImageError,
  blogImageObjectKey,
} from "@domain/blog"
import { enqueueJob, JOB_AGGREGATE } from "../jobs/jobs.ts"
import { IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB, queueImage } from "../files/images.ts"
import type { ServerFiles } from "../files/files.ts"
import type { BlogActor } from "./postgres-blog-repository.ts"

/** One stored width of an image, read whole. `final` once the worker made every width. */
export interface BlogImageFile {
  bytes: Uint8Array
  contentType: string
  final: boolean
}

/**
 * Stores the image's bytes and queues its processing, with the operator's audit row, in one
 * transaction. The same id again answers `false` and stores and writes nothing: a retried upload
 * keeps the first one's bytes, which the worker makes the widths of. An id another kind of image
 * holds (a catalog photo, a profile picture) is refused with `ID_ALREADY_EXISTS`. The transaction
 * holds a lock on the id while it stores, so two uploads with one id at once keep one image.
 */
export async function addBlogImage(
  sql: postgres.Sql,
  files: Pick<ServerFiles, `put` | `delete`>,
  input: { id: string; bytes: Uint8Array; contentType: string },
  actor: BlogActor,
): Promise<boolean> {
  const { id, bytes, contentType } = input
  const key = blogImageObjectKey(id)
  const lock = sql`SELECT pg_advisory_xact_lock(hashtextextended(${`blog-image:${id}`}, 0))`
  let putAttempted = false
  try {
    return await sql.begin(async (tx) => {
      await tx`${lock}`
      const [known] = await tx<{ blog: boolean }[]>`
        SELECT EXISTS (SELECT 1 FROM blog_images WHERE id = ${id}) AS blog FROM images
        WHERE id = ${id}
      `
      if (known?.blog) return false
      if (known) {
        throw new BlogImageError(`ID_ALREADY_EXISTS`, `An image with this id exists already.`)
      }
      // A rejected PUT may have stored the bytes before its response was lost.
      putAttempted = true
      await files.put(key, bytes)
      await queueImage(tx, id, key)
      await tx`INSERT INTO blog_images (id, created_by) VALUES (${id}, ${actor.userId})`
      await tx`
        INSERT INTO audit_events
          (event_kind, actor_user_id, request_id, entity_type, entity_id, details)
        VALUES (
          ${BLOG_IMAGE_AUDIT_KINDS.uploaded}, ${actor.userId}, ${actor.requestId},
          ${BLOG_IMAGE_ENTITY}, ${id}, ${tx.json({ contentType, bytes: bytes.length })}
        )
      `
      return true
    }) as boolean
  } catch (error) {
    // Rollback released the lock. A retry may already own these bytes, or the commit may have
    // succeeded and only its response was lost. Keep the lock through deletion too.
    if (putAttempted) {
      await sql.begin(async (tx) => {
        await tx`${lock}`
        const [image] = await tx`SELECT 1 FROM blog_images WHERE id = ${id}`
        if (!image) await files.delete(key)
      }).catch(() => {})
    }
    throw error
  }
}

/**
 * One width of an uploaded image that the worker made, or `null` for an image that is not a blog
 * image, a file name that is no width, and an image with no width yet or refused. `widest.webp`
 * answers the widest WebP made so far; any other name is that width exactly, which never changes.
 * The original is never answered: only `image_variants` rows are read.
 */
export async function readBlogImageFile(
  sql: postgres.Sql,
  readFile: (key: string) => Promise<Uint8Array | null>,
  id: string,
  file: string,
): Promise<BlogImageFile | null> {
  if (!BLOG_IMAGE_FILE_PATTERN.test(file)) return null
  const widest = file === BLOG_IMAGE_WIDEST_FILE
  const exact = `${blogImageObjectKey(id)}/${file}`
  const [row] = await sql<{ objectKey: string; contentType: string; final: boolean }[]>`
    SELECT v.object_key, v.content_type, im.processed_at IS NOT NULL AS final
    FROM image_variants v
    JOIN blog_images b ON b.id = v.image_id
    JOIN images im ON im.id = v.image_id
    WHERE v.image_id = ${id} AND im.refused IS NULL
      AND ${widest ? sql`v.content_type = 'image/webp'` : sql`v.object_key = ${exact}`}
    ORDER BY v.width DESC
    LIMIT 1
  `
  if (!row) return null
  const bytes = await readFile(row.objectKey)
  if (!bytes) return null
  return { bytes, contentType: row.contentType, final: !widest || row.final }
}

/**
 * Queues the processing of every blog image the worker has not finished, unless a job for it waits
 * already. The public demo's nightly wipe empties the job table but keeps the blog's images
 * (docs/demo.md), so the worker calls this after it. Answers how many it queued; a second run
 * queues nothing more.
 */
export async function queueUnfinishedBlogImages(sql: postgres.Sql): Promise<number> {
  const images = await sql<{ id: string; started: boolean }[]>`
    SELECT im.id, EXISTS (SELECT 1 FROM image_variants v WHERE v.image_id = im.id) AS started
    FROM images im
    JOIN blog_images b ON b.id = im.id
    WHERE im.processed_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM outbox_events o
        WHERE o.processed_at IS NULL AND o.aggregate_type = ${JOB_AGGREGATE}
          AND o.aggregate_id = im.id
          AND o.event_kind IN (${IMAGE_PROCESS_JOB}, ${IMAGE_WIDTHS_JOB})
      )
  `
  for (const image of images) {
    await enqueueJob(sql, image.started ? IMAGE_WIDTHS_JOB : IMAGE_PROCESS_JOB, image.id, {
      inMs: 0,
    })
  }
  return images.length
}
