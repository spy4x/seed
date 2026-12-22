import type postgres from "postgres"
import {
  type CatalogAuditKind,
  CatalogError,
  type CatalogPhotoState,
  type CatalogStock,
} from "@domain/catalog"

/**
 * Shared SQL helpers for the catalog's admin repository: transaction wrapper, slug conflict
 * mapping, stock calculation, photo state, order checking and audit rows.
 *
 * @module
 */

/** The operator behind a write, for its audit row. */
export interface CatalogActor {
  /** `null` for the seed's sample items, which no operator wrote. */
  userId: number | null
  /** The request's id, so the audit row can be matched with the request log. */
  requestId: string | null
}

/** A Postgres transaction handle passed through catalog write helpers. */
export type Tx = postgres.TransactionSql

/**
 * Whether none, some or all of an item's combinations are sold out, from how many it has and how
 * many are sold out. A removed colour or size takes its sold-out rows along, so the count is exact.
 */
export function stockOf(combinations: number, soldOut: number): CatalogStock {
  return soldOut === 0 ? `in-stock` : soldOut >= combinations ? `sold-out` : `some-sold-out`
}

/** The SQL that counts an item's combinations and sold-out rows, for the item aliased `i`. */
export const STOCK_COUNTS = `
  GREATEST((SELECT count(*) FROM catalog_item_colours c WHERE c.item_id = i.id), 1)
    * GREATEST((SELECT count(*) FROM catalog_item_sizes s WHERE s.item_id = i.id), 1)
    AS combinations,
  (SELECT count(*)::int FROM catalog_sold_out o WHERE o.item_id = i.id) AS sold_out_count`

/** Whether an image has a stored width the admin can show yet, as SQL on `im`, an `images` row. */
export const SHOWN = `EXISTS (SELECT 1 FROM image_variants v WHERE v.image_id = im.id)`

/**
 * A photo's state from its image's row: ready for the admin once its narrowest width is stored,
 * while the worker still makes the wider ones the website waits for.
 */
export function photoState(
  image: { shown: boolean; refused: number | null },
): CatalogPhotoState {
  if (image.refused !== null) return `refused`
  return image.shown ? `ready` : `preparing`
}

/** The text of `value` with its keys sorted, so two equal objects give the same text. */
export function stable(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, inner) =>
      inner && typeof inner === `object` && !Array.isArray(inner)
        ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
        : inner,
  )
}

/** The constraints a second item or category with the same slug breaks. */
const SLUG_UNIQUE: Record<string, { message: string; code: string }> = {
  catalog_items_slug_unique: {
    message: `Another item has this address. Pick another.`,
    code: `itemSlugTaken`,
  },
  catalog_categories_slug_unique: {
    message: `Another category has this address. Pick another.`,
    code: `categorySlugTaken`,
  },
  catalog_link_sources_slug_unique: {
    message: `Another source has this utm_source. Pick another.`,
    code: `sourceSlugTaken`,
  },
}

/** `error` as `SLUG_TAKEN` when it is a slug's unique violation, else as is. */
function slugTaken(error: unknown): unknown {
  const pg = error as { code?: string; constraint_name?: string; constraint?: string }
  const taken = pg?.code === `23505`
    ? SLUG_UNIQUE[pg.constraint_name ?? pg.constraint ?? ``]
    : undefined
  return taken ? new CatalogError(`SLUG_TAKEN`, taken.message, `slug`, { code: taken.code }) : error
}

/** Runs `body` in a transaction, answering a slug taken by another as `SLUG_TAKEN`. */
export async function writeCatalogTx<T>(
  sql: postgres.Sql,
  body: (tx: Tx) => Promise<T>,
): Promise<T> {
  try {
    return await sql.begin(body) as T
  } catch (error) {
    throw slugTaken(error)
  }
}

/** Refuses an order that does not name every one of `known` exactly once. */
export function assertSameSet(
  known: readonly string[],
  ids: readonly string[],
  noun: string,
): void {
  const set = new Set(known)
  if (
    new Set(ids).size !== ids.length || ids.length !== set.size || ids.some((id) => !set.has(id))
  ) {
    throw new CatalogError(
      `ORDER_STALE`,
      `The ${noun} changed since this page loaded. Reload and try again.`,
    )
  }
}

/** Writes the operator's audit row of one change. */
export async function audit(
  tx: Tx,
  actor: CatalogActor,
  kind: CatalogAuditKind,
  entityType: string,
  entityId: string,
  details: Record<string, string | string[]>,
): Promise<void> {
  await tx`
    INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, entity_id, details)
    VALUES (
      ${kind}, ${actor.userId}, ${actor.requestId}, ${entityType}, ${entityId}, ${tx.json(details)}
    )
  `
}
