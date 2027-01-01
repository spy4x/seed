import type postgres from "postgres"
import {
  CATALOG_AUDIT_KINDS,
  CATALOG_ITEM_ENTITY,
  CATALOG_SOURCE_ENTITY,
  CATALOG_SOURCES_MAX,
  CatalogError,
  type CatalogLinkSource,
  type CatalogSourceFields,
  type CatalogText,
  CatalogVersionConflictError,
} from "@domain/catalog"
import { assertSameSet, audit, type CatalogActor, type Tx, writeCatalogTx } from "./catalog-sql.ts"
import { newLinkCode } from "./tracking.ts"

/**
 * Queries for `catalog_link_sources` and `catalog_tracking_links`.
 *
 * @module
 */

/** A tracking link as the database holds it. */
export interface StoredTrackingLink {
  id: string
  sourceId: string
  code: string
  /** Set once Umami holds the link, under the link's own id. */
  umamiLinkId: string | null
  createdAt: Date
}

/** What `PostgresCatalog.trackingLink` answers. */
export interface TrackingLinkMade {
  link: StoredTrackingLink
  /** Whether this call made the link. */
  created: boolean
  /** The item's and the source's names, for the link's name in Umami. */
  names: { item: CatalogText; source: string }
}

const LINK_COLUMNS = `l.id, l.source_id, l.code, l.umami_link_id, l.created_at`

/** Every tracking link source in order, with how many items have a link for each. */
export function listSources(sql: postgres.Sql): Promise<CatalogLinkSource[]> {
  return readSources(sql)
}

/**
 * Adds a source after the others. A create retried with the same id and fields answers the
 * source the first one made; any other reuse of an id is refused.
 */
export async function createSource(
  sql: postgres.Sql,
  id: string,
  fields: CatalogSourceFields,
  actor: CatalogActor,
): Promise<CatalogLinkSource> {
  return await writeSources(sql, async (tx) => {
    const tone = fields.tone ?? ``
    const [first] = await tx<{ slug: string; name: string; tone: string; version: number }[]>`
      SELECT slug, name, tone, version FROM catalog_link_sources WHERE id = ${id}
    `
    if (first) {
      if (
        first.version === 1 && first.slug === fields.slug && first.name === fields.name &&
        first.tone === tone
      ) {
        return (await readSources(tx, id))[0]
      }
      throw new CatalogError(`ID_ALREADY_EXISTS`, `A source with this id exists already.`)
    }
    const [{ count }] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM catalog_link_sources
    `
    if (count >= CATALOG_SOURCES_MAX) {
      throw new CatalogError(
        `TOO_MANY`,
        `The catalog keeps ${CATALOG_SOURCES_MAX} sources at most. Delete one first.`,
      )
    }
    await tx`
      INSERT INTO catalog_link_sources (id, slug, name, tone, position)
      VALUES (${id}, ${fields.slug}, ${fields.name}, ${tone}, ${count})
    `
    await audit(tx, actor, CATALOG_AUDIT_KINDS.sourceCreated, CATALOG_SOURCE_ENTITY, id, {
      name: fields.name,
      slug: fields.slug,
    })
    return (await readSources(tx, id))[0]
  })
}

/**
 * Saves the source's name and `utm_source`, and its tone note when `fields` has one, at `version`.
 * Its links keep their addresses and carry the new `utm_source` from the next visit on.
 */
export async function updateSource(
  sql: postgres.Sql,
  id: string,
  version: number,
  fields: CatalogSourceFields,
  actor: CatalogActor,
): Promise<CatalogLinkSource> {
  return await writeSources(sql, async (tx) => {
    await currentSource(tx, id, version)
    await tx`
      UPDATE catalog_link_sources SET slug = ${fields.slug}, name = ${fields.name},
        tone = COALESCE(${fields.tone ?? null}, tone), updated_at = now(), version = version + 1
      WHERE id = ${id}
    `
    await audit(tx, actor, CATALOG_AUDIT_KINDS.sourceUpdated, CATALOG_SOURCE_ENTITY, id, {
      name: fields.name,
      slug: fields.slug,
    })
    return (await readSources(tx, id))[0]
  })
}

/** Deletes the source at `version` and its links, whose addresses then answer 404. */
export async function deleteSource(
  sql: postgres.Sql,
  id: string,
  version: number,
  actor: CatalogActor,
): Promise<void> {
  await writeSources(sql, async (tx) => {
    const row = await currentSource(tx, id, version)
    const [{ links }] = await tx<{ links: number }[]>`
      SELECT count(*)::int AS links FROM catalog_tracking_links WHERE source_id = ${id}
    `
    await tx`DELETE FROM catalog_link_sources WHERE id = ${id}`
    await tx`
      UPDATE catalog_link_sources SET position = position - 1 WHERE position > ${row.position}
    `
    await audit(tx, actor, CATALOG_AUDIT_KINDS.sourceDeleted, CATALOG_SOURCE_ENTITY, id, {
      name: row.name,
      slug: row.slug,
      links: String(links),
    })
  })
}

/** Puts the sources in the order of `ids`, which must name each once. Versions do not move. */
export async function reorderSources(
  sql: postgres.Sql,
  ids: readonly string[],
  actor: CatalogActor,
): Promise<CatalogLinkSource[]> {
  await writeSources(sql, async (tx) => {
    const rows = await tx<{ id: string; name: string }[]>`SELECT id, name FROM catalog_link_sources`
    const byId = new Map(rows.map((row) => [row.id, row.name]))
    assertSameSet([...byId.keys()], ids, `sources`)
    const names = ids.map((id) => byId.get(id)!)
    await tx`
      UPDATE catalog_link_sources AS source SET position = ordered.position - 1
      FROM unnest(${[...ids]}::uuid[]) WITH ORDINALITY AS ordered(id, position)
      WHERE source.id = ordered.id AND source.position <> ordered.position - 1
    `
    await tx`
      INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, details)
      VALUES (
        ${CATALOG_AUDIT_KINDS.sourcesReordered}, ${actor.userId}, ${actor.requestId},
        ${CATALOG_SOURCE_ENTITY}, ${tx.json({ ids: [...ids], names })}
      )
    `
  })
  return await listSources(sql)
}

/** The item's tracking links, one per source that has one. */
export async function itemLinks(sql: postgres.Sql, itemId: string): Promise<StoredTrackingLink[]> {
  return await sql<StoredTrackingLink[]>`
    SELECT ${sql.unsafe(LINK_COLUMNS)} FROM catalog_tracking_links l
    WHERE l.item_id = ${itemId}
    ORDER BY l.created_at, l.id
  `
}

/**
 * The item's link for the source, made with `id` and `code` when it has none. A second call, or
 * two at once, answer the first link: `created` says whether this call made it, and only that
 * call writes the audit row. A `code` another link holds is replaced by a new one once; a second
 * clash throws. Answers `null` when the item or the source does not exist.
 */
export async function trackingLink(
  sql: postgres.Sql,
  itemId: string,
  sourceId: string,
  made: { id: string; code: string },
  actor: CatalogActor,
): Promise<TrackingLinkMade | null> {
  return await sql.begin(async (tx) => {
    // The item and the source stay while the link is made; a deletion waits for this.
    const [item] = await tx<{ name: CatalogText }[]>`
      SELECT name FROM catalog_items WHERE id = ${itemId} FOR SHARE
    `
    if (!item) return null
    const [source] = await tx<{ slug: string; name: string }[]>`
      SELECT slug, name FROM catalog_link_sources WHERE id = ${sourceId} FOR SHARE
    `
    if (!source) return null
    const names = { item: item.name, source: source.name }
    // A code another link holds draws a new one once; a second clash in a row is a fault.
    for (const code of [made.code, newLinkCode()]) {
      const [inserted] = await tx<StoredTrackingLink[]>`
        INSERT INTO catalog_tracking_links (id, item_id, source_id, code)
        VALUES (${made.id}, ${itemId}, ${sourceId}, ${code})
        ON CONFLICT DO NOTHING
        RETURNING ${tx.unsafe(LINK_COLUMNS.replaceAll(`l.`, ``))}
      `
      if (inserted) {
        await audit(tx, actor, CATALOG_AUDIT_KINDS.linkCreated, CATALOG_ITEM_ENTITY, itemId, {
          source: source.slug,
          code,
        })
        return { link: inserted, created: true, names }
      }
      const [existing] = await tx<StoredTrackingLink[]>`
        SELECT ${tx.unsafe(LINK_COLUMNS)} FROM catalog_tracking_links l
        WHERE l.item_id = ${itemId} AND l.source_id = ${sourceId}
      `
      if (existing) return { link: existing, created: false, names }
    }
    throw new Error(`Two tracking link codes in a row were taken`)
  }) as TrackingLinkMade | null
}

/** Records that Umami holds the link, under the link's own id. */
export async function markUmamiLinked(sql: postgres.Sql, id: string): Promise<void> {
  await sql`UPDATE catalog_tracking_links SET umami_link_id = id WHERE id = ${id}`
}

/** Runs `body` in a transaction that holds the sources' write lock. */
async function writeSources<T>(sql: postgres.Sql, body: (tx: Tx) => Promise<T>): Promise<T> {
  return await writeCatalogTx(sql, async (tx) => {
    await tx`LOCK TABLE catalog_link_sources IN SHARE ROW EXCLUSIVE MODE`
    return await body(tx)
  })
}

async function readSources(
  sql: postgres.Sql | postgres.TransactionSql,
  id?: string,
): Promise<CatalogLinkSource[]> {
  const rows = await sql<(Omit<CatalogLinkSource, `createdAt` | `updatedAt`> & {
    createdAt: Date
    updatedAt: Date
  })[]>`
    SELECT s.id, s.slug, s.name, s.tone, s.position, s.created_at, s.updated_at, s.version,
      (SELECT count(*)::int FROM catalog_tracking_links l WHERE l.source_id = s.id) AS link_count
    FROM catalog_link_sources s
    ${id === undefined ? sql`` : sql`WHERE s.id = ${id}`}
    ORDER BY s.position, s.id
  `
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    tone: row.tone,
    position: row.position,
    linkCount: row.linkCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  }))
}

/** Locks the source for the rest of the transaction and checks it is still at `version`. */
async function currentSource(
  tx: Tx,
  id: string,
  version: number,
): Promise<{ name: string; slug: string; position: number }> {
  const [row] = await tx<{ name: string; slug: string; position: number; version: number }[]>`
    SELECT name, slug, position, version FROM catalog_link_sources WHERE id = ${id} FOR UPDATE
  `
  if (!row) throw new CatalogError(`SOURCE_NOT_FOUND`, `This source does not exist any more.`)
  if (row.version !== version) throw new CatalogVersionConflictError(row.version)
  return row
}
