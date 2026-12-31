import type postgres from "postgres"
import type {
  CatalogColour,
  CatalogCombination,
  CatalogSettings,
  CatalogSize,
  CatalogText,
  PublicCatalogCategory,
  PublicCatalogColour,
  PublicCatalogItem,
  PublicCatalogItemSummary,
  PublicCatalogPhoto,
  PublicCatalogResponse,
  PublicCatalogSize,
} from "@domain/catalog"
import { STOCK_COUNTS, stockOf } from "./postgres-catalog.ts"

/**
 * The website's reads of the catalog: published items only, in categories, with the photos
 * the worker has made widths of. A draft or a hidden item never leaves here, nor do item and
 * category ids; colour and size ids do, for the sold-out marks. The SQL of the admin's writes is `postgres-catalog.ts`.
 *
 * @module
 */

interface SummaryRow {
  id: string
  slug: string
  categorySlug: string
  name: CatalogText
  price: string
  publishedAt: Date
  updatedAt: Date
  combinations: string
  soldOutCount: number
}

/** The published items, the ones of `slug` only when it is given, in the categories' order. */
async function readSummaries(sql: postgres.Sql, slug?: string): Promise<SummaryRow[]> {
  return await sql<SummaryRow[]>`
    SELECT i.id, i.slug, c.slug AS category_slug, i.name, i.price::text AS price, i.published_at,
      i.updated_at, ${sql.unsafe(STOCK_COUNTS)}
    FROM catalog_items i JOIN catalog_categories c ON c.id = i.category_id
    WHERE i.status = 'published' ${slug === undefined ? sql`` : sql`AND i.slug = ${slug}`}
    ORDER BY c.position, i.published_at DESC, i.id
  `
}

/**
 * The ready photos of the items `itemIds`, in each item's order, with every width: AVIF before
 * WebP, narrowest first. A photo still being prepared or refused is left out. With `coversOnly`,
 * each item's cover alone.
 */
async function readPhotos(
  sql: postgres.Sql,
  itemIds: readonly string[],
  coversOnly = false,
): Promise<Map<string, PublicCatalogPhoto[]>> {
  // The cover is the item's first ready photo: the list reads no other.
  const cover = coversOnly
    ? sql`AND p.id = (
      SELECT c.id FROM catalog_photos c
      JOIN images ci ON ci.id = c.id AND ci.processed_at IS NOT NULL AND ci.refused IS NULL
      WHERE c.item_id = p.item_id
      ORDER BY c.position LIMIT 1
    )`
    : sql``
  const rows = await sql<{
    itemId: string
    id: string
    colourId: string | null
    alt: CatalogText
    objectKey: string
    contentType: string
    width: number
    height: number
  }[]>`
    SELECT p.item_id, p.id, p.colour_id, p.alt, v.object_key, v.content_type, v.width, v.height
    FROM catalog_photos p
    JOIN images im ON im.id = p.id AND im.processed_at IS NOT NULL AND im.refused IS NULL
    JOIN image_variants v ON v.image_id = p.id
    WHERE p.item_id = ANY(${[...itemIds]}::uuid[]) ${cover}
    ORDER BY p.item_id, p.position, v.content_type, v.width
  `
  const byItem = new Map<string, PublicCatalogPhoto[]>()
  for (const row of rows) {
    const photos = byItem.get(row.itemId) ?? []
    let photo = photos.at(-1)
    if (photo?.id !== row.id) {
      photo = { id: row.id, colourId: row.colourId, alt: row.alt, variants: [] }
      photos.push(photo)
    }
    photo.variants.push({
      file: row.objectKey.slice(row.objectKey.lastIndexOf(`/`) + 1),
      width: row.width,
      height: row.height,
      type: row.contentType,
    })
    byItem.set(row.itemId, photos)
  }
  return byItem
}

/** Groups rows by their `itemId`, keeping their order, and drops that field. */
function byItem<T extends { itemId: string }>(rows: T[]): Map<string, Omit<T, `itemId`>[]> {
  const grouped = new Map<string, Omit<T, `itemId`>[]>()
  for (const { itemId, ...row } of rows) grouped.set(itemId, [...grouped.get(itemId) ?? [], row])
  return grouped
}

/**
 * The sizes of the items `itemIds`, in each item's order, with their size chart. A size is sold
 * out when every combination holding it is: as many sold-out rows as the item has colours, or one.
 */
async function readSizes(
  sql: postgres.Sql,
  itemIds: readonly string[],
): Promise<Map<string, (CatalogSize & PublicCatalogSize)[]>> {
  return byItem(
    await sql<({ itemId: string } & CatalogSize & PublicCatalogSize)[]>`
      SELECT s.item_id, s.id, s.label,
        CASE WHEN s.height_min_cm IS NULL THEN NULL
          ELSE jsonb_build_object('min', s.height_min_cm, 'max', s.height_max_cm) END AS height_cm,
        CASE WHEN s.weight_min_kg IS NULL THEN NULL
          ELSE jsonb_build_object('min', s.weight_min_kg, 'max', s.weight_max_kg) END AS weight_kg,
        (SELECT count(*) FROM catalog_sold_out o
            WHERE o.item_id = s.item_id AND o.size_id = s.id)
          >= GREATEST((SELECT count(*) FROM catalog_item_colours c WHERE c.item_id = s.item_id), 1)
          AS sold_out
      FROM catalog_item_sizes s
      WHERE s.item_id = ANY(${[...itemIds]}::uuid[])
      ORDER BY s.item_id, s.position
    `,
  )
}

/** The colours of the items `itemIds`, in each item's order; sold out as {@link readSizes} says. */
async function readColours(
  sql: postgres.Sql,
  itemIds: readonly string[],
): Promise<Map<string, (CatalogColour & PublicCatalogColour)[]>> {
  return byItem(
    await sql<({ itemId: string } & CatalogColour & PublicCatalogColour)[]>`
      SELECT c.item_id, c.id, c.name, c.swatch,
        (SELECT count(*) FROM catalog_sold_out o
            WHERE o.item_id = c.item_id AND o.colour_id = c.id)
          >= GREATEST((SELECT count(*) FROM catalog_item_sizes s WHERE s.item_id = c.item_id), 1)
          AS sold_out
      FROM catalog_item_colours c
      WHERE c.item_id = ANY(${[...itemIds]}::uuid[])
      ORDER BY c.item_id, c.position
    `,
  )
}

function summaryOf(
  row: SummaryRow,
  cover: PublicCatalogPhoto | null,
  sizes: readonly PublicCatalogSize[],
  colours: readonly PublicCatalogColour[],
): PublicCatalogItemSummary {
  return {
    slug: row.slug,
    categorySlug: row.categorySlug,
    name: row.name,
    price: Number(row.price),
    stock: stockOf(Number(row.combinations), row.soldOutCount),
    cover,
    sizes: sizes.map(({ label, soldOut }) => ({ label, soldOut })),
    colours: colours.map(({ name, swatch, soldOut }) => ({ name, swatch, soldOut })),
    publishedAt: row.publishedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/**
 * The website's catalog: its settings, the categories that hold a published item, and every
 * published item with its cover, sizes and colours. Five queries, whatever the number of items.
 */
export async function readPublicCatalog(
  sql: postgres.Sql,
  settings: CatalogSettings,
): Promise<PublicCatalogResponse> {
  const rows = await readSummaries(sql)
  const ids = rows.map((row) => row.id)
  const photos = await readPhotos(sql, ids, true)
  const sizes = await readSizes(sql, ids)
  const colours = await readColours(sql, ids)
  const categories = await sql<PublicCatalogCategory[]>`
    SELECT c.slug, c.name FROM catalog_categories c
    WHERE EXISTS (
      SELECT 1 FROM catalog_items i WHERE i.category_id = c.id AND i.status = 'published'
    )
    ORDER BY c.position, c.id
  `
  return {
    settings,
    categories: categories.map(({ slug, name }) => ({ slug, name })),
    items: rows.map((row) =>
      summaryOf(
        row,
        photos.get(row.id)?.[0] ?? null,
        sizes.get(row.id) ?? [],
        colours.get(row.id) ?? [],
      )
    ),
  }
}

/** One published item with everything its page shows, or `null`. */
export async function readPublicItem(
  sql: postgres.Sql,
  slug: string,
): Promise<PublicCatalogItem | null> {
  const [row] = await readSummaries(sql, slug)
  if (!row) return null
  const [texts] = await sql<
    Pick<PublicCatalogItem, `description` | `material` | `fit` | `care`>[]
  >`
    SELECT description, material, fit, care FROM catalog_items WHERE id = ${row.id}
  `
  const colours = (await readColours(sql, [row.id])).get(row.id) ?? []
  const sizes = (await readSizes(sql, [row.id])).get(row.id) ?? []
  const soldOut = await sql<CatalogCombination[]>`
    SELECT colour_id, size_id FROM catalog_sold_out WHERE item_id = ${row.id}
  `
  const photos = (await readPhotos(sql, [row.id])).get(row.id) ?? []
  return {
    ...summaryOf(row, photos[0] ?? null, sizes, colours),
    description: texts.description,
    material: texts.material,
    fit: texts.fit,
    care: texts.care,
    colours,
    sizes,
    soldOut: soldOut.map(({ colourId, sizeId }) => ({ colourId, sizeId })),
    photos,
  }
}

/** A width's file name: its width and its type, such as `960.webp`. */
const VARIANT_FILE = /^[1-9][0-9]{0,4}\.(avif|webp)$/

/**
 * Where one width of a published item's processed photo is kept and its type, or `null` for a
 * photo that is still preparing or refused, of an item that is not published, or a file that is no
 * width.
 */
export async function readPublicPhotoFile(
  sql: postgres.Sql,
  photoId: string,
  file: string,
): Promise<{ objectKey: string; contentType: string } | null> {
  if (!VARIANT_FILE.test(file)) return null
  // The width sits under its upload's key (`catalog/<id>/<upload>/<file>`, or `catalog/<id>/<file>`
  // for a photo uploaded before uploads had keys of their own), so it is found by its file name.
  const [row] = await sql<{ objectKey: string; contentType: string }[]>`
    SELECT v.object_key, v.content_type
    FROM image_variants v
    JOIN catalog_photos p ON p.id = v.image_id
    JOIN images im ON im.id = p.id AND im.processed_at IS NOT NULL AND im.refused IS NULL
    JOIN catalog_items i ON i.id = p.item_id AND i.status = 'published'
    WHERE v.image_id = ${photoId} AND right(v.object_key, ${file.length + 1}) = ${`/${file}`}
  `
  return row ?? null
}

/** Where a tracking link leads: the published item and the source, by the link's code. */
export interface TrackingTarget {
  code: string
  /** Set once Umami holds the link. */
  umamiLinkId: string | null
  itemSlug: string
  categorySlug: string | null
  sourceSlug: string
}

/**
 * The tracking link with `code`, or `null` when there is none or its item is not
 * published: a draft's or hidden item's link answers like an unknown one.
 */
export async function readTrackingTarget(
  sql: postgres.Sql,
  code: string,
): Promise<TrackingTarget | null> {
  const [row] = await sql<TrackingTarget[]>`
    SELECT l.code, l.umami_link_id, i.slug AS item_slug, c.slug AS category_slug,
      s.slug AS source_slug
    FROM catalog_tracking_links l
    JOIN catalog_items i ON i.id = l.item_id
    LEFT JOIN catalog_categories c ON c.id = i.category_id
    JOIN catalog_link_sources s ON s.id = l.source_id
    WHERE l.code = ${code} AND i.status = 'published'
  `
  return row ?? null
}
