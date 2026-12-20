import type postgres from "postgres"
import {
  CATALOG_AUDIT_KINDS,
  CATALOG_ITEM_ENTITY,
  CATALOG_ITEMS_MAX,
  type CatalogColour,
  type CatalogCombination,
  CatalogError,
  type CatalogItem,
  type CatalogItemFields,
  type CatalogItemRow,
  type CatalogItemStatus,
  type CatalogPhoto,
  type CatalogSize,
  type CatalogText,
  CatalogVersionConflictError,
} from "@domain/catalog"
import { itemPageChanged, queueCatalogIndexNow } from "./catalog-indexnow-job.ts"
import {
  audit,
  type CatalogActor,
  photoState,
  SHOWN,
  stable,
  STOCK_COUNTS,
  stockOf,
  type Tx,
  writeCatalogTx,
} from "./catalog-sql.ts"

/**
 * Queries for `catalog_items` and its owned parts (`catalog_item_colours`, `catalog_item_sizes`,
 * `catalog_sold_out`).
 *
 * @module
 */

/** A `catalog_items` row as Postgres answers it (camelCase through the client's transform). */
interface ItemRowRaw {
  id: string
  slug: string
  categoryId: string | null
  name: CatalogText
  description: CatalogText
  material: CatalogText
  fit: CatalogText
  care: CatalogText
  /** `INT8` is read as text, and turned into a number below. */
  price: string
  status: CatalogItemStatus
  publishedAt: Date | null
  createdAt: Date
  updatedAt: Date
  version: number
}

/** The columns of an item, its price as text. */
const ITEM_COLUMNS = `id, slug, category_id, name, description, material, fit, care,
  price::text AS price, status, published_at, created_at, updated_at, version`

/** An item's fields, as the editor sends them, out of a stored item. */
function fieldsOf(item: CatalogItem): CatalogItemFields {
  const { slug, categoryId, name, description, material, fit, care, price } = item
  const { colours, sizes, soldOut } = item
  return {
    slug,
    categoryId,
    name,
    description,
    material,
    fit,
    care,
    price,
    colours,
    sizes,
    soldOut,
  }
}

/** An item's sizes in its order, each with its size chart's ranges. */
export async function readCatalogSizes(
  sql: postgres.Sql | postgres.TransactionSql,
  itemId: string,
): Promise<CatalogSize[]> {
  const rows = await sql<{
    id: string
    label: string
    heightMinCm: number | null
    heightMaxCm: number | null
    weightMinKg: number | null
    weightMaxKg: number | null
  }[]>`
    SELECT id, label, height_min_cm, height_max_cm, weight_min_kg, weight_max_kg
    FROM catalog_item_sizes WHERE item_id = ${itemId} ORDER BY position
  `
  const range = (min: number | null, max: number | null) =>
    min === null || max === null ? null : { min, max }
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    heightCm: range(row.heightMinCm, row.heightMaxCm),
    weightKg: range(row.weightMinKg, row.weightMaxKg),
  }))
}

/** Reads an item with its colours, sizes, sold-out combinations and photos, or `null`. */
export async function readCatalogItem(
  sql: postgres.Sql | postgres.TransactionSql,
  id: string,
): Promise<CatalogItem | null> {
  const [row] = await sql<ItemRowRaw[]>`
    SELECT ${sql.unsafe(ITEM_COLUMNS)} FROM catalog_items WHERE id = ${id}
  `
  if (!row) return null
  const colours = await sql<CatalogColour[]>`
    SELECT id, name, swatch FROM catalog_item_colours WHERE item_id = ${id} ORDER BY position
  `
  const sizes = await readCatalogSizes(sql, id)
  const soldOut = await sql<CatalogCombination[]>`
    SELECT o.colour_id, o.size_id FROM catalog_sold_out o
    LEFT JOIN catalog_item_colours c ON c.id = o.colour_id
    LEFT JOIN catalog_item_sizes s ON s.id = o.size_id
    WHERE o.item_id = ${id} ORDER BY c.position NULLS FIRST, s.position NULLS FIRST
  `
  const photos = await sql<
    (Omit<CatalogPhoto, `state`> & { shown: boolean; refused: number | null })[]
  >`
    SELECT p.id, p.colour_id, p.alt, ${sql.unsafe(SHOWN)} AS shown, im.refused
    FROM catalog_photos p JOIN images im ON im.id = p.id
    WHERE p.item_id = ${id} ORDER BY p.position
  `
  return {
    id: row.id,
    slug: row.slug,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    material: row.material,
    fit: row.fit,
    care: row.care,
    price: Number(row.price),
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    colours: colours.map(({ id, name, swatch }) => ({ id, name, swatch })),
    sizes,
    soldOut: soldOut.map(({ colourId, sizeId }) => ({ colourId, sizeId })),
    photos: photos.map(({ id, colourId, alt, ...image }) => ({
      id,
      colourId,
      alt,
      state: photoState(image),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  }
}

/** Every item, most recently changed first. */
export async function listItems(sql: postgres.Sql): Promise<CatalogItemRow[]> {
  const rows = await sql<
    (Omit<CatalogItemRow, `price` | `stock` | `publishedAt` | `updatedAt`> & {
      price: string
      combinations: number
      soldOutCount: number
      publishedAt: Date | null
      updatedAt: Date
    })[]
  >`
    SELECT i.id, i.slug, i.name, i.category_id, i.price::text AS price, i.status,
      i.published_at, i.updated_at,
      (SELECT count(*)::int FROM catalog_photos p WHERE p.item_id = i.id) AS photo_count,
      (
        SELECT p.id FROM catalog_photos p JOIN images im ON im.id = p.id
        WHERE p.item_id = i.id AND p.position = 0 AND im.refused IS NULL
          AND ${sql.unsafe(SHOWN)}
      ) AS cover_id,
      ${sql.unsafe(STOCK_COUNTS)}
    FROM catalog_items i
    ORDER BY i.updated_at DESC, i.id
    LIMIT ${CATALOG_ITEMS_MAX}
  `
  return rows.map(({ combinations, soldOutCount, ...row }) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    categoryId: row.categoryId,
    price: Number(row.price),
    status: row.status,
    stock: stockOf(Number(combinations), soldOutCount),
    coverId: row.coverId,
    photoCount: row.photoCount,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }))
}

/**
 * Adds an item as a draft. A create retried with the same id and fields answers the item the
 * first one made and writes nothing more; any other reuse of an id is refused.
 */
export async function createItem(
  sql: postgres.Sql,
  id: string,
  fields: CatalogItemFields,
  actor: CatalogActor,
): Promise<CatalogItem> {
  return await writeCatalogTx(sql, async (tx) => {
    // Creates wait for each other, so the count below cannot let two past the limit.
    await tx`LOCK TABLE catalog_items IN SHARE ROW EXCLUSIVE MODE`
    const first = await readCatalogItem(tx, id)
    if (first) {
      if (first.version === 1 && stable(fieldsOf(first)) === stable(fields)) return first
      throw new CatalogError(`ID_ALREADY_EXISTS`, `An item with this id exists already.`)
    }
    await checkCategory(tx, fields.categoryId)
    const [{ count }] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM catalog_items
    `
    if (count >= CATALOG_ITEMS_MAX) {
      throw new CatalogError(
        `TOO_MANY`,
        `The catalog keeps ${CATALOG_ITEMS_MAX} items at most. Delete one first.`,
      )
    }
    await tx`
      INSERT INTO catalog_items (
        id, slug, category_id, name, description, material, fit, care, price
      ) VALUES (
        ${id}, ${fields.slug}, ${fields.categoryId}, ${tx.json(fields.name)},
        ${tx.json(fields.description)}, ${tx.json(fields.material)}, ${tx.json(fields.fit)},
        ${tx.json(fields.care)}, ${fields.price}
      )
    `
    await writeParts(tx, id, fields)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.itemCreated, CATALOG_ITEM_ENTITY, id, {
      slug: fields.slug,
    })
    return (await readCatalogItem(tx, id))!
  })
}

/**
 * Saves every field of the item at `version`: its texts, price, colours, sizes and stock. A
 * published item whose price, sold-out combinations, slug or category changed gets its
 * `catalog.indexnow` job.
 */
export async function updateItem(
  sql: postgres.Sql,
  id: string,
  version: number,
  fields: CatalogItemFields,
  actor: CatalogActor,
): Promise<CatalogItem> {
  return await writeCatalogTx(sql, async (tx) => {
    const row = await currentItem(tx, id, version)
    const before = row.status === `published` ? await readCatalogItem(tx, id) : null
    await checkCategory(tx, fields.categoryId)
    if (row.status === `published` && fields.categoryId === null) {
      throw new CatalogError(
        `CATEGORY_REQUIRED`,
        `A published item needs a category. Pick one, or hide the item first.`,
        `categoryId`,
      )
    }
    await tx`
      UPDATE catalog_items SET
        slug = ${fields.slug}, category_id = ${fields.categoryId}, name = ${tx.json(fields.name)},
        description = ${tx.json(fields.description)}, material = ${tx.json(fields.material)},
        fit = ${tx.json(fields.fit)}, care = ${tx.json(fields.care)}, price = ${fields.price},
        updated_at = now(), version = version + 1
      WHERE id = ${id}
    `
    await writeParts(tx, id, fields)
    await audit(tx, actor, CATALOG_AUDIT_KINDS.itemUpdated, CATALOG_ITEM_ENTITY, id, {
      slug: fields.slug,
    })
    const after = (await readCatalogItem(tx, id))!
    if (before && itemPageChanged(before, after)) await queueCatalogIndexNow(tx, id)
    return after
  })
}

/**
 * Publishes the item at `version`, or hides it. Publishing needs a category; the first publish
 * sets `published_at`, which never moves again. Only a published item can be hidden. A change
 * of status gets the item's `catalog.indexnow` job.
 */
export async function setStatus(
  sql: postgres.Sql,
  id: string,
  version: number,
  status: `published` | `hidden`,
  actor: CatalogActor,
): Promise<CatalogItem> {
  return await writeCatalogTx(sql, async (tx) => {
    const row = await currentItem(tx, id, version)
    if (status === `published` && row.categoryId === null) {
      throw new CatalogError(
        `CATEGORY_REQUIRED`,
        `Pick the item's category before you publish it.`,
        `categoryId`,
      )
    }
    if (status === `hidden` && row.status !== `published`) {
      throw new CatalogError(`NOT_PUBLISHED`, `Only a published item can be hidden.`)
    }
    if (row.status !== status) {
      await tx`
        UPDATE catalog_items SET status = ${status},
          published_at = COALESCE(published_at, now()), updated_at = now(),
          version = version + 1
        WHERE id = ${id}
      `
      const kind = status === `published`
        ? CATALOG_AUDIT_KINDS.itemPublished
        : CATALOG_AUDIT_KINDS.itemHidden
      await audit(tx, actor, kind, CATALOG_ITEM_ENTITY, id, { slug: row.slug })
      await queueCatalogIndexNow(tx, id)
    }
    return (await readCatalogItem(tx, id))!
  })
}

/** Deletes the item at `version`, with its colours, sizes and photos. */
export async function deleteItem(
  sql: postgres.Sql,
  id: string,
  version: number,
  actor: CatalogActor,
): Promise<void> {
  await writeCatalogTx(sql, async (tx) => {
    const row = await currentItem(tx, id, version)
    await tx`DELETE FROM catalog_items WHERE id = ${id}`
    await audit(tx, actor, CATALOG_AUDIT_KINDS.itemDeleted, CATALOG_ITEM_ENTITY, id, {
      slug: row.slug,
    })
  })
}

/**
 * Replaces the item's colours, sizes and sold-out combinations with `fields`'. A colour or size
 * that is gone takes its sold-out rows along, and its photos show every colour again. An id that
 * belongs to another item's colour or size is refused.
 */
async function writeParts(tx: Tx, itemId: string, fields: CatalogItemFields): Promise<void> {
  const colourIds = fields.colours.map((colour) => colour.id)
  const sizeIds = fields.sizes.map((size) => size.id)
  await tx`
    DELETE FROM catalog_item_colours
    WHERE item_id = ${itemId} AND NOT (id = ANY(${colourIds}::uuid[]))
  `
  await tx`
    DELETE FROM catalog_item_sizes
    WHERE item_id = ${itemId} AND NOT (id = ANY(${sizeIds}::uuid[]))
  `
  const foreign = () =>
    new CatalogError(
      `INVALID_REQUEST`,
      `A colour or size belongs to another item. Reload the page.`,
    )
  for (const [position, colour] of fields.colours.entries()) {
    const written = await tx`
      INSERT INTO catalog_item_colours (id, item_id, name, swatch, position)
      VALUES (${colour.id}, ${itemId}, ${tx.json(colour.name)}, ${colour.swatch}, ${position})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, swatch = EXCLUDED.swatch,
        position = EXCLUDED.position
      WHERE catalog_item_colours.item_id = EXCLUDED.item_id
      RETURNING id
    `
    if (written.length === 0) throw foreign()
  }
  for (const [position, size] of fields.sizes.entries()) {
    const written = await tx`
      INSERT INTO catalog_item_sizes (id, item_id, label, position, height_min_cm, height_max_cm,
        weight_min_kg, weight_max_kg)
      VALUES (${size.id}, ${itemId}, ${size.label}, ${position}, ${size.heightCm?.min ?? null},
        ${size.heightCm?.max ?? null}, ${size.weightKg?.min ?? null}, ${size.weightKg?.max ?? null})
      ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, position = EXCLUDED.position,
        height_min_cm = EXCLUDED.height_min_cm, height_max_cm = EXCLUDED.height_max_cm,
        weight_min_kg = EXCLUDED.weight_min_kg, weight_max_kg = EXCLUDED.weight_max_kg
      WHERE catalog_item_sizes.item_id = EXCLUDED.item_id
      RETURNING id
    `
    if (written.length === 0) throw foreign()
  }
  await tx`DELETE FROM catalog_sold_out WHERE item_id = ${itemId}`
  if (fields.soldOut.length > 0) {
    const rows = fields.soldOut.map((combination) => ({
      item_id: itemId,
      colour_id: combination.colourId,
      size_id: combination.sizeId,
    }))
    await tx`INSERT INTO catalog_sold_out ${tx(rows, `item_id`, `colour_id`, `size_id`)}`
  }
}

/** Refuses a category that does not exist. */
async function checkCategory(tx: Tx, categoryId: string | null): Promise<void> {
  if (categoryId === null) return
  const [row] = await tx`SELECT 1 FROM catalog_categories WHERE id = ${categoryId}`
  if (!row) {
    throw new CatalogError(
      `CATEGORY_NOT_FOUND`,
      `This category does not exist any more. Pick another.`,
      `categoryId`,
    )
  }
}

/**
 * Locks the item for the rest of the transaction and checks it is still at `version`. Throws
 * `ITEM_NOT_FOUND` when it is gone, or {@link CatalogVersionConflictError} with its version.
 */
async function currentItem(
  tx: Tx,
  id: string,
  version: number,
): Promise<{ slug: string; status: CatalogItemStatus; categoryId: string | null }> {
  const [row] = await tx<
    { slug: string; status: CatalogItemStatus; categoryId: string | null; version: number }[]
  >`
    SELECT slug, status, category_id, version FROM catalog_items WHERE id = ${id} FOR UPDATE
  `
  if (!row) throw new CatalogError(`ITEM_NOT_FOUND`, `This item does not exist any more.`)
  if (row.version !== version) throw new CatalogVersionConflictError(row.version)
  return row
}
