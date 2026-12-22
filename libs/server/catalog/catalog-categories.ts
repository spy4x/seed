import type postgres from "postgres"
import {
  CATALOG_AUDIT_KINDS,
  CATALOG_CATEGORIES_MAX,
  CATALOG_CATEGORY_ENTITY,
  type CatalogCategory,
  type CatalogCategoryFields,
  CatalogError,
  type CatalogText,
  CatalogVersionConflictError,
} from "@domain/catalog"
import {
  assertSameSet,
  audit,
  type CatalogActor,
  stable,
  type Tx,
  writeCatalogTx,
} from "./catalog-sql.ts"

/**
 * Queries for `catalog_categories`.
 *
 * @module
 */

/** Every category in order, with how many items each holds. */
export function listCategories(sql: postgres.Sql): Promise<CatalogCategory[]> {
  return readCategories(sql)
}

/**
 * Adds a category after the others. A create retried with the same id and fields answers the
 * category the first one made; any other reuse of an id is refused.
 */
export async function createCategory(
  sql: postgres.Sql,
  id: string,
  fields: CatalogCategoryFields,
  actor: CatalogActor,
): Promise<CatalogCategory> {
  return await writeCategories(sql, async (tx) => {
    const [first] = await tx<{ slug: string; name: CatalogText; version: number }[]>`
      SELECT slug, name, version FROM catalog_categories WHERE id = ${id}
    `
    if (first) {
      if (
        first.version === 1 && first.slug === fields.slug &&
        stable(first.name) === stable(fields.name)
      ) {
        return (await readCategories(tx, id))[0]
      }
      throw new CatalogError(`ID_ALREADY_EXISTS`, `A category with this id exists already.`)
    }
    const [{ count }] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM catalog_categories
    `
    if (count >= CATALOG_CATEGORIES_MAX) {
      throw new CatalogError(
        `TOO_MANY`,
        `The catalog keeps ${CATALOG_CATEGORIES_MAX} categories at most. Delete one first.`,
      )
    }
    await tx`
      INSERT INTO catalog_categories (id, slug, name, position)
      VALUES (${id}, ${fields.slug}, ${tx.json(fields.name)}, ${count})
    `
    await audit(tx, actor, CATALOG_AUDIT_KINDS.categoryCreated, CATALOG_CATEGORY_ENTITY, id, {
      slug: fields.slug,
    })
    return (await readCategories(tx, id))[0]
  })
}

/** Saves the category's address and name at `version`. */
export async function updateCategory(
  sql: postgres.Sql,
  id: string,
  version: number,
  fields: CatalogCategoryFields,
  actor: CatalogActor,
): Promise<CatalogCategory> {
  return await writeCategories(sql, async (tx) => {
    await currentCategory(tx, id, version)
    await tx`
      UPDATE catalog_categories SET slug = ${fields.slug}, name = ${tx.json(fields.name)},
        updated_at = now(), version = version + 1
      WHERE id = ${id}
    `
    await audit(tx, actor, CATALOG_AUDIT_KINDS.categoryUpdated, CATALOG_CATEGORY_ENTITY, id, {
      slug: fields.slug,
    })
    return (await readCategories(tx, id))[0]
  })
}

/** Deletes an empty category at `version`; one that holds items is refused. */
export async function deleteCategory(
  sql: postgres.Sql,
  id: string,
  version: number,
  actor: CatalogActor,
): Promise<void> {
  await writeCategories(sql, async (tx) => {
    const row = await currentCategory(tx, id, version)
    const [held] = await tx`SELECT 1 FROM catalog_items WHERE category_id = ${id} LIMIT 1`
    if (held) {
      throw new CatalogError(
        `CATEGORY_NOT_EMPTY`,
        `Move or delete this category's items first.`,
      )
    }
    await tx`DELETE FROM catalog_categories WHERE id = ${id}`
    await tx`UPDATE catalog_categories SET position = position - 1 WHERE position > ${row.position}`
    await audit(tx, actor, CATALOG_AUDIT_KINDS.categoryDeleted, CATALOG_CATEGORY_ENTITY, id, {
      slug: row.slug,
    })
  })
}

/**
 * Puts the categories in the order of `ids`, which must name each once. Positions change,
 * versions do not: an edit open elsewhere still saves.
 */
export async function reorderCategories(
  sql: postgres.Sql,
  ids: readonly string[],
  actor: CatalogActor,
): Promise<CatalogCategory[]> {
  await writeCategories(sql, async (tx) => {
    const rows = await tx<{ id: string }[]>`SELECT id FROM catalog_categories`
    assertSameSet(rows.map((row) => row.id), ids, `categories`)
    await tx`
      UPDATE catalog_categories AS category SET position = ordered.position - 1
      FROM unnest(${[...ids]}::uuid[]) WITH ORDINALITY AS ordered(id, position)
      WHERE category.id = ordered.id AND category.position <> ordered.position - 1
    `
    await tx`
      INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, details)
      VALUES (
        ${CATALOG_AUDIT_KINDS.categoriesReordered}, ${actor.userId}, ${actor.requestId},
        ${CATALOG_CATEGORY_ENTITY}, ${tx.json({ ids: [...ids] })}
      )
    `
  })
  return await listCategories(sql)
}

/** Runs `body` in a transaction that holds the categories' write lock. */
async function writeCategories<T>(sql: postgres.Sql, body: (tx: Tx) => Promise<T>): Promise<T> {
  return await writeCatalogTx(sql, async (tx) => {
    await tx`LOCK TABLE catalog_categories IN SHARE ROW EXCLUSIVE MODE`
    return await body(tx)
  })
}

/** Every category in order, or only `id`, with how many items each holds. */
async function readCategories(
  sql: postgres.Sql | postgres.TransactionSql,
  id?: string,
): Promise<CatalogCategory[]> {
  const rows = await sql<(Omit<CatalogCategory, `createdAt` | `updatedAt`> & {
    createdAt: Date
    updatedAt: Date
  })[]>`
    SELECT c.id, c.slug, c.name, c.position, c.created_at, c.updated_at, c.version,
      (SELECT count(*)::int FROM catalog_items i WHERE i.category_id = c.id) AS item_count
    FROM catalog_categories c
    ${id === undefined ? sql`` : sql`WHERE c.id = ${id}`}
    ORDER BY c.position, c.id
  `
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    position: row.position,
    itemCount: row.itemCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  }))
}

/**
 * Locks the category for the rest of the transaction and checks it is still at `version`.
 */
async function currentCategory(
  tx: Tx,
  id: string,
  version: number,
): Promise<{ slug: string; position: number }> {
  const [row] = await tx<{ slug: string; position: number; version: number }[]>`
    SELECT slug, position, version FROM catalog_categories WHERE id = ${id} FOR UPDATE
  `
  if (!row) throw new CatalogError(`CATEGORY_NOT_FOUND`, `This category does not exist any more.`)
  if (row.version !== version) throw new CatalogVersionConflictError(row.version)
  return row
}
