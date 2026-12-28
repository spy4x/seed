import type postgres from "postgres"
import {
  CATALOG_AUDIT_KINDS,
  CATALOG_ITEM_ENTITY,
  CATALOG_PHOTOS_MAX,
  CatalogError,
  type CatalogPhoto,
  type CatalogText,
} from "@domain/catalog"
import { queueImage } from "../files/images.ts"
import { readCatalogItem } from "./catalog-items.ts"
import {
  assertSameSet,
  audit,
  type CatalogActor,
  photoState,
  SHOWN,
  type Tx,
} from "./catalog-sql.ts"

/**
 * Queries for `catalog_photos` and their processed image variants.
 *
 * @module
 */

/** Whether the item exists, before its photo's bytes are stored. */
export async function hasItem(sql: postgres.Sql, id: string): Promise<boolean> {
  const [row] = await sql`SELECT 1 FROM catalog_items WHERE id = ${id}`
  return row !== undefined
}

/**
 * Keeps the photo already stored at `objectKey` as the item's last photo and queues its
 * processing, in one transaction. A photo retried with the same id answers the first one with
 * `added: false`. Answers `null` when the item is gone. Either way the caller deletes the bytes
 * it stored. A photo id another item holds, or is adding at this moment, is `ID_ALREADY_EXISTS`.
 */
export async function addPhoto(
  sql: postgres.Sql,
  itemId: string,
  photoId: string,
  objectKey: string,
  actor: CatalogActor,
): Promise<{ photo: CatalogPhoto; added: boolean } | null> {
  return await sql.begin(async (tx) => {
    const [item] = await tx`SELECT 1 FROM catalog_items WHERE id = ${itemId} FOR UPDATE`
    if (!item) return null
    const [first] = await tx<{ itemId: string }[]>`
      SELECT item_id FROM catalog_photos WHERE id = ${photoId}
    `
    if (first) {
      if (first.itemId !== itemId) {
        throw new CatalogError(`ID_ALREADY_EXISTS`, `A photo with this id exists already.`)
      }
      return { photo: (await readPhoto(tx, photoId))!, added: false }
    }
    const [{ count }] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM catalog_photos WHERE item_id = ${itemId}
    `
    if (count >= CATALOG_PHOTOS_MAX) {
      throw new CatalogError(
        `TOO_MANY`,
        `An item keeps ${CATALOG_PHOTOS_MAX} photos at most. Remove one first.`,
      )
    }
    await queueImage(tx, photoId, objectKey)
    await tx`
      INSERT INTO catalog_photos (id, item_id, position)
      VALUES (${photoId}, ${itemId}, ${count})
    `
    await touch(tx, itemId)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.photoAdded, CATALOG_ITEM_ENTITY, itemId, {
      photoId,
    })
    return { photo: (await readPhoto(tx, photoId))!, added: true }
  }).catch((error) => {
    throw photoIdTaken(error)
  }) as { photo: CatalogPhoto; added: boolean } | null
}

/**
 * `error` as `ID_ALREADY_EXISTS` when it is a photo id's unique violation, else as is. Two uploads
 * of one id to two items lock different items, so both can find the id free; the later insert
 * then meets the earlier one's row.
 */
function photoIdTaken(error: unknown): unknown {
  const pg = error as { code?: string; constraint_name?: string; constraint?: string }
  const constraint = pg?.code === `23505` ? pg.constraint_name ?? pg.constraint : undefined
  return constraint === `images_pkey` || constraint === `catalog_photos_pkey`
    ? new CatalogError(`ID_ALREADY_EXISTS`, `A photo with this id exists already.`)
    : error
}

/** Keeps omitted fields. An empty alt map or a null colour clears that field. */
export async function updatePhoto(
  sql: postgres.Sql,
  itemId: string,
  photoId: string,
  change: { alt?: CatalogText; colourId?: string | null },
  actor: CatalogActor,
): Promise<CatalogPhoto> {
  return await sql.begin(async (tx) => {
    await lockItem(tx, itemId)
    await photoOf(tx, itemId, photoId)
    if (change.colourId !== undefined && change.colourId !== null) {
      const [colour] = await tx`
        SELECT 1 FROM catalog_item_colours WHERE id = ${change.colourId} AND item_id = ${itemId}
      `
      if (!colour) {
        throw new CatalogError(
          `INVALID_REQUEST`,
          `That colour is not one of this item's. Reload the page.`,
          `colourId`,
        )
      }
    }
    await tx`
      UPDATE catalog_photos SET
        alt = ${change.alt === undefined ? tx`alt` : tx.json(change.alt)},
        colour_id = ${change.colourId === undefined ? tx`colour_id` : change.colourId}
      WHERE id = ${photoId}
    `
    await touch(tx, itemId)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.photoUpdated, CATALOG_ITEM_ENTITY, itemId, {
      photoId,
    })
    return (await readPhoto(tx, photoId))!
  }) as CatalogPhoto
}

/**
 * Puts the item's photos in the order of `ids`, which must name each of them once; the first is
 * the cover. A list that is not the current set is refused with `ORDER_STALE`.
 */
export async function reorderPhotos(
  sql: postgres.Sql,
  itemId: string,
  ids: readonly string[],
  actor: CatalogActor,
): Promise<CatalogPhoto[]> {
  return await sql.begin(async (tx) => {
    await lockItem(tx, itemId)
    const rows = await tx<{ id: string }[]>`
      SELECT id FROM catalog_photos WHERE item_id = ${itemId}
    `
    assertSameSet(rows.map((row) => row.id), ids, `photos`)
    await tx`
      UPDATE catalog_photos AS photo SET position = ordered.position - 1
      FROM unnest(${[...ids]}::uuid[]) WITH ORDINALITY AS ordered(id, position)
      WHERE photo.id = ordered.id AND photo.position <> ordered.position - 1
    `
    await touch(tx, itemId)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.photosReordered, CATALOG_ITEM_ENTITY, itemId, {
      ids: [...ids],
    })
    return (await readCatalogItem(tx, itemId))!.photos
  }) as CatalogPhoto[]
}

/** Removes the photo; the ones after it move up. Its image and every width go with it. */
export async function removePhoto(
  sql: postgres.Sql,
  itemId: string,
  photoId: string,
  actor: CatalogActor,
): Promise<void> {
  await sql.begin(async (tx) => {
    await lockItem(tx, itemId)
    const position = await photoOf(tx, itemId, photoId)
    await tx`DELETE FROM catalog_photos WHERE id = ${photoId}`
    await tx`
      UPDATE catalog_photos SET position = position - 1
      WHERE item_id = ${itemId} AND position > ${position}
    `
    await touch(tx, itemId)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.photoRemoved, CATALOG_ITEM_ENTITY, itemId, {
      photoId,
    })
  })
}

/**
 * The narrowest width of a catalog photo, for the admin's thumbnails, or its widest, for its
 * lightbox; WebP first, or `null` until one is stored. `final` once every width is made,
 * so the widest no longer changes.
 */
export async function photoWidth(
  sql: postgres.Sql,
  photoId: string,
  which: `narrowest` | `widest`,
): Promise<{ objectKey: string; contentType: string; final: boolean } | null> {
  const [row] = await sql<{ objectKey: string; contentType: string; final: boolean }[]>`
    SELECT v.object_key, v.content_type, im.processed_at IS NOT NULL AS final
    FROM image_variants v
    JOIN catalog_photos p ON p.id = v.image_id
    JOIN images im ON im.id = v.image_id
    WHERE v.image_id = ${photoId}
    ORDER BY (v.content_type = 'image/webp') DESC,
      ${which === `widest` ? sql`v.width DESC` : sql`v.width`}
    LIMIT 1
  `
  return row ?? null
}

/** Locks the item for a photo change, or throws `ITEM_NOT_FOUND`. */
async function lockItem(tx: Tx, id: string): Promise<void> {
  const [row] = await tx`SELECT 1 FROM catalog_items WHERE id = ${id} FOR UPDATE`
  if (!row) throw new CatalogError(`ITEM_NOT_FOUND`, `This item does not exist any more.`)
}

/** The position of the item's photo, or `PHOTO_NOT_FOUND`. */
async function photoOf(tx: Tx, itemId: string, photoId: string): Promise<number> {
  const [row] = await tx<{ position: number }[]>`
    SELECT position FROM catalog_photos WHERE id = ${photoId} AND item_id = ${itemId}
  `
  if (!row) throw new CatalogError(`PHOTO_NOT_FOUND`, `This photo does not exist any more.`)
  return row.position
}

/** One photo as the admin reads it. */
async function readPhoto(
  sql: postgres.Sql | postgres.TransactionSql,
  id: string,
): Promise<CatalogPhoto | null> {
  const [row] = await sql<
    (Omit<CatalogPhoto, `state`> & { shown: boolean; refused: number | null })[]
  >`
    SELECT p.id, p.colour_id, p.alt, ${sql.unsafe(SHOWN)} AS shown, im.refused
    FROM catalog_photos p JOIN images im ON im.id = p.id WHERE p.id = ${id}
  `
  if (!row) return null
  const { shown, refused, ...photo } = row
  return { ...photo, state: photoState({ shown, refused }) }
}

/** Marks the item changed, for the website's sitemap, without moving its version. */
async function touch(tx: Tx, itemId: string): Promise<void> {
  await tx`UPDATE catalog_items SET updated_at = now() WHERE id = ${itemId}`
}
