/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { QuotaDecision } from "@spy4x/server/quota"
import {
  CATALOG_AUDIT_KINDS,
  CATALOG_INDEXNOW_JOB,
  CATALOG_PHOTOS_MAX,
  CATALOG_SOURCE_ENTITY,
  CatalogError,
  type CatalogItemFields,
  catalogPhotoObjectKey,
  CatalogVersionConflictError,
} from "@domain/catalog"
import { SITE_LANGUAGES } from "@domain/identity"
import { type CatalogActor, PostgresCatalog } from "@server/catalog/postgres-catalog.ts"
import {
  readPublicCatalog,
  readPublicItem,
  readPublicPhotoFile,
  readTrackingTarget,
} from "@server/catalog/public-catalog.ts"
import { SAMPLE_CATALOG_SOURCES, seedSampleCatalog } from "@server/catalog/sample-catalog.ts"
import { DEFAULT_ITEM_PATH, type UmamiLinks } from "@server/catalog/tracking.ts"
import { catalogIndexNowJob } from "@server/catalog/catalog-indexnow-job.ts"
import type { IndexNowSetup } from "@server/jobs/indexnow.ts"
import { IMAGE_PROCESS_JOB } from "@server/files/images.ts"
import { createAdminCatalog } from "../../apps/api/routes/admin/catalog.ts"
import {
  CATALOG_AI_PRINCIPAL,
  createCatalogAiMeter,
} from "../../apps/api/routes/admin/catalog-posts.ts"
import {
  createPublicCatalogReads,
  createPublicCatalogRoute,
} from "../../apps/api/routes/catalog.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"
import { scansOf, type Statement } from "./query-plan.ts"

/**
 * The catalog against a real Postgres with every migration applied: the admin's writes and
 * their audit rows, the version check, retried creates, colours, sizes and sold-out sizes, photos
 * and their images, categories, and what the public website may read.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

/**
 * Runs `body` in a fresh database, with every query the client sends pushed to `queries`, and to
 * `sent` with its parameters.
 */
async function withSchema(
  body: (sql: postgres.Sql, queries: string[], sent: Statement[]) => Promise<void>,
): Promise<void> {
  const queries: string[] = []
  const sent: Statement[] = []
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `catalog_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
    debug: (_connection, query, parameters) => {
      queries.push(query)
      sent.push({ query, parameters })
    },
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql, queries, sent)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

async function operator(sql: postgres.Sql): Promise<CatalogActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
  `
  return { userId: id, requestId: `req-${id}` }
}

async function auditKinds(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ eventKind: string }[]>`
    SELECT event_kind FROM audit_events WHERE entity_type LIKE 'catalog_%' ORDER BY id
  `
  return rows.map((row) => row.eventKind)
}

/** An item's fields: two colours, two sizes, the red S sold out. */
function jacket(patch: Partial<CatalogItemFields> = {}) {
  const red = uuidV7()
  const blue = uuidV7()
  const small = uuidV7()
  const medium = uuidV7()
  const fields: CatalogItemFields = {
    slug: `zip-jacket`,
    categoryId: null,
    name: { en: `Zip jacket`, vi: `Áo khoác zip` },
    description: { en: `Warm.` },
    material: {},
    fit: {},
    care: {},
    price: 450_000,
    colours: [
      { id: red, name: { en: `Red` }, swatch: `#aa0000` },
      { id: blue, name: { en: `Blue` }, swatch: `#0000aa` },
    ],
    sizes: [
      {
        id: small,
        label: `S`,
        heightCm: { min: 150, max: 162 },
        weightKg: { min: 40, max: 52 },
      },
      { id: medium, label: `M`, heightCm: null, weightKg: null },
    ],
    soldOut: [{ colourId: red, sizeId: small }],
    ...patch,
  }
  return { fields, red, blue, small, medium }
}

/** The upload every photo added straight through the repository is stored under. */
const UPLOAD = `019a2f6c-0c00-7000-8000-0000000000a1`

/** Where a photo added straight through the repository keeps its original. */
function original(photoId: string): string {
  return catalogPhotoObjectKey(photoId, UPLOAD)
}

/** The key the photo's image row points at: the original the worker makes its widths from. */
async function imageKey(sql: postgres.Sql, photoId: string): Promise<string | undefined> {
  const [row] = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM images WHERE id = ${photoId}
  `
  return row?.objectKey
}

/**
 * Marks the photo processed, with one AVIF and one WebP width under its original's key, as the
 * worker would.
 */
async function process(sql: postgres.Sql, photoId: string): Promise<void> {
  const key = await imageKey(sql, photoId)
  await sql`UPDATE images SET processed_at = now() WHERE id = ${photoId}`
  await sql`
    INSERT INTO image_variants (object_key, image_id, content_type, width, height) VALUES
      (${`${key}/480.webp`}, ${photoId}, 'image/webp', 480, 640),
      (${`${key}/480.avif`}, ${photoId}, 'image/avif', 480, 640)
  `
}

/** The code of the {@link CatalogError} `run` rejects with. */
async function refusal(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof CatalogError) return error.code
    throw error
  }
  throw new Error(`nothing was refused`)
}

Deno.test(`an item keeps its colours, sizes and sold-out sizes, with one audit row`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const { fields } = jacket()
    const id = uuidV7()
    const item = await catalog.createItem(id, fields, actor)
    expect(item).toMatchObject({ ...fields, id, status: `draft`, publishedAt: null, version: 1 })
    expect(await auditKinds(sql)).toEqual([CATALOG_AUDIT_KINDS.itemCreated])

    // A retry with the same fields answers the same item and writes nothing more.
    expect(await catalog.createItem(id, fields, actor)).toEqual(item)
    expect(await auditKinds(sql)).toHaveLength(1)
    expect(await refusal(() => catalog.createItem(id, { ...fields, price: 1 }, actor))).toBe(
      `ID_ALREADY_EXISTS`,
    )
    expect(await refusal(() => catalog.createItem(uuidV7(), jacket().fields, actor))).toBe(
      `SLUG_TAKEN`,
    )

    const [row] = await catalog.listItems()
    expect(row).toMatchObject({ id, stock: `some-sold-out`, photoCount: 0, coverId: null })
  })
})

Deno.test(`photo edits keep omitted fields and clear only explicit values`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const { fields, red, blue } = jacket()
    const item = await catalog.createItem(uuidV7(), fields, actor)
    const id = uuidV7()
    const { photo } = (await catalog.addPhoto(item.id, id, original(id), actor))!
    const initial = { alt: { en: `Front` }, colourId: red }
    expect(await catalog.updatePhoto(item.id, id, initial, actor)).toEqual({ ...photo, ...initial })

    const alt = { en: `Back`, vi: `Mặt sau` }
    const edited = await catalog.updatePhoto(item.id, id, { alt }, actor).catch((error) => error)
    expect(edited).toEqual({ ...photo, alt, colourId: red })
    const latest = { ...photo, alt, colourId: blue }
    expect(await catalog.updatePhoto(item.id, id, { colourId: blue }, actor)).toEqual(latest)
    expect(await catalog.updatePhoto(item.id, id, {}, actor)).toEqual(latest)

    const other = await catalog.createItem(uuidV7(), jacket({ slug: `other` }).fields, actor)
    for (const colourId of [other.colours[0].id, uuidV7()]) {
      const change = { alt: {}, colourId }
      expect(await refusal(() => catalog.updatePhoto(item.id, id, change, actor))).toBe(
        `INVALID_REQUEST`,
      )
      expect((await catalog.getItem(item.id))!.photos).toEqual([latest])
    }

    expect(await catalog.updatePhoto(item.id, id, { colourId: null }, actor)).toEqual({
      ...photo,
      alt,
    })
    expect(await catalog.updatePhoto(item.id, id, { alt: {} }, actor)).toEqual(photo)
  })
})

Deno.test(`a save names the version it saw, and keeps only the sold-out sizes it was sent`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const { fields, blue, small } = jacket()
    const item = await catalog.createItem(uuidV7(), fields, actor)
    const photo = uuidV7()
    await catalog.addPhoto(item.id, photo, original(photo), actor)
    await catalog.updatePhoto(item.id, photo, { alt: {}, colourId: fields.colours[0].id }, actor)

    const onlyBlue = {
      ...fields,
      colours: fields.colours.filter((colour) => colour.id === blue),
      soldOut: [{ colourId: blue, sizeId: small }],
    }
    const saved = await catalog.updateItem(item.id, 1, onlyBlue, actor)
    expect(saved.version).toBe(2)
    expect(saved.colours.map((colour) => colour.id)).toEqual([blue])
    expect(saved.soldOut).toEqual([{ colourId: blue, sizeId: small }])
    // The photo showed the removed colour: it now shows every colour.
    expect(saved.photos[0].colourId).toBeNull()
    const restocked = await catalog.updateItem(item.id, 2, { ...onlyBlue, soldOut: [] }, actor)
    expect(restocked.soldOut).toEqual([])

    await expect(catalog.updateItem(item.id, 1, onlyBlue, actor)).rejects.toThrow(
      CatalogVersionConflictError,
    )
    // Another item's colour id is never taken over.
    const other = await catalog.createItem(uuidV7(), jacket({ slug: `other` }).fields, actor)
    const stolen = { ...onlyBlue, colours: [{ ...other.colours[0] }], soldOut: [] }
    expect(await refusal(() => catalog.updateItem(item.id, 3, stolen, actor))).toBe(
      `INVALID_REQUEST`,
    )
    expect((await catalog.getItem(other.id))!.colours).toEqual(other.colours)
  })
})

Deno.test(`publishing needs a category, sets the first publish time once, and hides`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    expect(await refusal(() => catalog.setStatus(item.id, 1, `published`, actor))).toBe(
      `CATEGORY_REQUIRED`,
    )
    expect(await refusal(() => catalog.setStatus(item.id, 1, `hidden`, actor))).toBe(
      `NOT_PUBLISHED`,
    )

    const category = await catalog.createCategory(uuidV7(), {
      slug: `jackets`,
      name: { en: `Jackets` },
    }, actor)
    const filed = await catalog.updateItem(
      item.id,
      1,
      jacket({ categoryId: category.id }).fields,
      actor,
    )
    const published = await catalog.setStatus(item.id, filed.version, `published`, actor)
    expect(published.status).toBe(`published`)
    expect(published.publishedAt).not.toBeNull()

    const hidden = await catalog.setStatus(item.id, published.version, `hidden`, actor)
    const again = await catalog.setStatus(item.id, hidden.version, `published`, actor)
    expect(again.publishedAt).toBe(published.publishedAt)
    expect(
      await refusal(() =>
        catalog.updateItem(item.id, again.version, jacket({ categoryId: null }).fields, actor)
      ),
    ).toBe(`CATEGORY_REQUIRED`)
    expect(await refusal(() => catalog.deleteCategory(category.id, 1, actor))).toBe(
      `CATEGORY_NOT_EMPTY`,
    )
    expect((await auditKinds(sql)).filter((kind) => kind.startsWith(`catalog.item_`))).toEqual([
      CATALOG_AUDIT_KINDS.itemCreated,
      CATALOG_AUDIT_KINDS.itemUpdated,
      CATALOG_AUDIT_KINDS.itemPublished,
      CATALOG_AUDIT_KINDS.itemHidden,
      CATALOG_AUDIT_KINDS.itemPublished,
    ])
  })
})

Deno.test(`a photo queues its processing, keeps its order, and takes its image when removed`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const [a, b, c] = [uuidV7(), uuidV7(), uuidV7()]
    for (const id of [a, b, c]) {
      const added = await catalog.addPhoto(item.id, id, original(id), actor)
      expect(added).toMatchObject({ added: true, photo: { id, state: `preparing` } })
    }
    // A retried upload answers the photo it made.
    expect(await catalog.addPhoto(item.id, a, original(a), actor)).toMatchObject({
      added: false,
    })
    const jobs = await sql<{ aggregateId: string }[]>`
      SELECT aggregate_id FROM outbox_events WHERE event_kind = ${IMAGE_PROCESS_JOB}
    `
    expect(jobs.map((job) => job.aggregateId).sort()).toEqual([a, b, c].sort())

    const reordered = await catalog.reorderPhotos(item.id, [c, a, b], actor)
    expect(reordered.map((photo) => photo.id)).toEqual([c, a, b])
    expect(await refusal(() => catalog.reorderPhotos(item.id, [c, a], actor))).toBe(`ORDER_STALE`)

    await process(sql, c)
    expect((await catalog.listItems())[0]).toMatchObject({ coverId: c, photoCount: 3 })
    expect(await catalog.photoWidth(c, `narrowest`)).toEqual({
      objectKey: `${original(c)}/480.webp`,
      contentType: `image/webp`,
      final: true,
    })

    await catalog.removePhoto(item.id, c, actor)
    expect((await catalog.getItem(item.id))!.photos.map((photo) => photo.id)).toEqual([a, b])
    const [image] = await sql`SELECT 1 FROM images WHERE id = ${c}`
    expect(image).toBeUndefined()
    const queued = await sql<{ objectKey: string }[]>`
      SELECT object_key FROM file_deletions ORDER BY object_key
    `
    expect(queued.map((row) => row.objectKey)).toEqual([
      original(c),
      `${original(c)}/480.avif`,
      `${original(c)}/480.webp`,
    ])

    // Deleting the item takes the rest of its photos and their images along.
    const { version } = (await catalog.getItem(item.id))!
    await catalog.deleteItem(item.id, version, actor)
    const [{ count }] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM images`
    expect(count).toBe(0)
  })
})

Deno.test(`a photo is ready for the admin once its narrowest width is stored, before the website shows it`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const category = await catalog.createCategory(uuidV7(), {
      slug: `jackets`,
      name: { en: `Jackets` },
    }, actor)
    const item = await catalog.createItem(
      uuidV7(),
      jacket({ categoryId: category.id }).fields,
      actor,
    )
    const photo = uuidV7()
    await catalog.addPhoto(item.id, photo, original(photo), actor)
    await catalog.setStatus(item.id, item.version, `published`, actor)

    // What the first image job stores: the narrowest width, with the image not processed yet.
    const key = original(photo)
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height) VALUES
        (${`${key}/480.webp`}, ${photo}, 'image/webp', 480, 640)
    `

    expect((await catalog.getItem(item.id))!.photos[0].state).toBe(`ready`)
    // The lightbox takes the widest WebP stored so far, which may still grow.
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height) VALUES
        (${`${key}/960.webp`}, ${photo}, 'image/webp', 960, 1280),
        (${`${key}/1600.avif`}, ${photo}, 'image/avif', 1600, 2133)
    `
    expect(await catalog.photoWidth(photo, `widest`)).toEqual({
      objectKey: `${key}/960.webp`,
      contentType: `image/webp`,
      final: false,
    })
    expect((await catalog.listItems())[0].coverId).toBe(photo)
    expect((await readPublicItem(sql, `zip-jacket`))!.photos).toEqual([])
  })
})

Deno.test(`the admin catalog serves neither a thumbnail nor a full image for a profile picture`, async () => {
  await withSchema(async (sql) => {
    const files = {
      put: () => Promise.resolve(),
      delete: () => Promise.resolve(),
      read: () => Promise.resolve(new Uint8Array([1])),
    }
    const settings = { currency: `USD`, languages: [`en`] }
    const catalog = createAdminCatalog(sql, { settings, files })
    const picture = uuidV7()
    await sql`
      INSERT INTO images (id, object_key, processed_at)
      VALUES (${picture}, ${`pictures/${picture}`}, now())
    `
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height)
      VALUES (${`pictures/${picture}/480.webp`}, ${picture}, 'image/webp', 480, 480)
    `

    expect(await catalog.photoFile(picture, `thumbnail`)).toBeNull()
    expect(await catalog.photoFile(picture, `full`)).toBeNull()
  })
})

Deno.test(`an item keeps ${CATALOG_PHOTOS_MAX} photos at most`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    for (let n = 0; n < CATALOG_PHOTOS_MAX; n++) {
      const id = uuidV7()
      await catalog.addPhoto(item.id, id, original(id), actor)
    }
    const extra = uuidV7()
    expect(
      await refusal(() => catalog.addPhoto(item.id, extra, original(extra), actor)),
    ).toBe(`TOO_MANY`)
    expect(await catalog.addPhoto(uuidV7(), extra, original(extra), actor)).toBeNull()
  })
})

/**
 * The admin's catalog service over `sql`, with a file store that records every key stored and
 * deleted. `onPut` runs inside each put, so a test can act while bytes are being stored. With
 * `deleteFails` every delete is recorded, then rejected, as by a store that does not answer.
 */
function uploads(
  sql: postgres.Sql,
  onPut: () => Promise<unknown> = () => Promise.resolve(),
  deleteFails = false,
) {
  const stored: string[] = []
  const deleted: string[] = []
  const files = {
    put: async (key: string) => {
      stored.push(key)
      await onPut()
    },
    delete: (key: string) => (
      deleted.push(key), deleteFails ? Promise.reject(new Error(`store down`)) : Promise.resolve()
    ),
    read: () => Promise.resolve(null),
  }
  const settings = { currency: `USD`, languages: [`en`, `vi`] }
  return { catalog: createAdminCatalog(sql, { settings, files }), stored, deleted }
}

/** A put that waits until `count` puts have started, so parallel uploads all store, then insert. */
function together(count: number): () => Promise<void> {
  let arrived = 0
  const { promise, resolve } = Promise.withResolvers<void>()
  return () => {
    if (++arrived === count) resolve()
    return promise
  }
}

/** How many rows `catalog_photos` has for `photoId`. */
async function photoRows(sql: postgres.Sql, photoId: string): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM catalog_photos WHERE id = ${photoId}
  `
  return count
}

const BYTES = new Uint8Array([1])

Deno.test(`a photo for a missing item stores nothing, and one whose item goes meanwhile deletes its bytes`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const missing = uploads(sql)
    expect(await missing.catalog.addPhoto(uuidV7(), uuidV7(), BYTES, actor)).toBeNull()
    expect(missing.stored).toEqual([])

    const item = await missing.catalog.createItem(uuidV7(), jacket().fields, actor)
    const gone = uploads(sql, () => sql`DELETE FROM catalog_items WHERE id = ${item.id}`)
    expect(await gone.catalog.addPhoto(item.id, uuidV7(), BYTES, actor)).toBeNull()
    expect(gone.stored).toHaveLength(1)
    expect(gone.deleted).toEqual(gone.stored)
  })
})

Deno.test(`a new photo keeps the bytes it stored under a key of its own upload`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const id = uuidV7()
    expect(await catalog.addPhoto(item.id, id, BYTES, actor)).toMatchObject({ id })
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatch(new RegExp(`^catalog/${id}/[0-9a-f-]{36}$`))
    expect(await imageKey(sql, id)).toBe(stored[0])
    expect(deleted).toEqual([])
  })
})

Deno.test(`a retried upload answers the same photo, keeps the first bytes and deletes its own`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const id = uuidV7()
    const first = await catalog.addPhoto(item.id, id, BYTES, actor)
    expect(await catalog.addPhoto(item.id, id, BYTES, actor)).toEqual(first)
    expect(stored).toHaveLength(2)
    expect(stored[0]).not.toBe(stored[1])
    expect(await imageKey(sql, id)).toBe(stored[0])
    expect(deleted).toEqual([stored[1]])
    expect(await photoRows(sql, id)).toBe(1)
  })
})

Deno.test(`two parallel uploads of one photo to one item keep one photo with bytes that exist`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql, together(2))
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const id = uuidV7()
    const answers = await Promise.all([
      catalog.addPhoto(item.id, id, BYTES, actor),
      catalog.addPhoto(item.id, id, BYTES, actor),
    ])
    expect(answers.map((photo) => photo?.id)).toEqual([id, id])
    expect(await photoRows(sql, id)).toBe(1)
    const kept = await imageKey(sql, id)
    expect(stored).toHaveLength(2)
    expect(stored).toContain(kept)
    expect(deleted).toEqual(stored.filter((key) => key !== kept))
  })
})

Deno.test(`two parallel uploads of one photo id to two items keep one, and refuse the other as taken`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql, together(2))
    const actor = await operator(sql)
    const items = [
      await catalog.createItem(uuidV7(), jacket().fields, actor),
      await catalog.createItem(uuidV7(), jacket({ slug: `linen-shirt` }).fields, actor),
    ]
    const id = uuidV7()
    const answers = await Promise.allSettled(
      items.map((item) => catalog.addPhoto(item.id, id, BYTES, actor)),
    )
    const won = answers.findIndex((answer) => answer.status === `fulfilled`)
    const lost = answers.find((answer) => answer.status === `rejected`)
    expect(won).not.toBe(-1)
    expect(lost?.reason).toBeInstanceOf(CatalogError)
    expect((lost?.reason as CatalogError).code).toBe(`ID_ALREADY_EXISTS`)

    const [row] = await sql<
      { itemId: string }[]
    >`SELECT item_id FROM catalog_photos WHERE id = ${id}`
    expect(row.itemId).toBe(items[won].id)
    const kept = await imageKey(sql, id)
    expect(stored).toHaveLength(2)
    expect(stored).toContain(kept)
    expect(deleted).toEqual(stored.filter((key) => key !== kept))
  })
})

Deno.test(`a photo id another item is inserting meanwhile is refused as taken, not as a database error`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const mine = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const theirs = await catalog.createItem(uuidV7(), jacket({ slug: `other` }).fields, actor)
    const id = uuidV7()

    // The other upload has inserted its rows and not committed yet, so this one sees no photo.
    const inserted = Promise.withResolvers<void>()
    const commit = Promise.withResolvers<void>()
    const other = sql.begin(async (tx) => {
      await tx`INSERT INTO images (id, object_key) VALUES (${id}, ${`catalog/${id}/theirs`})`
      await tx`INSERT INTO catalog_photos (id, item_id, position) VALUES (${id}, ${theirs.id}, 0)`
      inserted.resolve()
      await commit.promise
    })
    await inserted.promise
    const refused = refusal(() => catalog.addPhoto(mine.id, id, original(id), actor))

    // Commit only once this upload waits on the other's row, so it meets the unique key.
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      const [{ waiting }] = await sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
      `
      if (waiting > 0) break
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    expect(Date.now()).toBeLessThan(deadline)
    commit.resolve()
    await other
    expect(await refused).toBe(`ID_ALREADY_EXISTS`)
  })
})

Deno.test(`a photo over the item's limit is refused, and its bytes deleted`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    for (let n = 0; n < CATALOG_PHOTOS_MAX; n++) {
      await catalog.addPhoto(item.id, uuidV7(), BYTES, actor)
    }
    stored.length = 0
    expect(await refusal(() => catalog.addPhoto(item.id, uuidV7(), BYTES, actor))).toBe(`TOO_MANY`)
    expect(stored).toHaveLength(1)
    expect(deleted).toEqual(stored)
  })
})

/** The object keys waiting in `file_deletions`, in order. */
async function queuedDeletions(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM file_deletions ORDER BY object_key
  `
  return rows.map((row) => row.objectKey)
}

Deno.test(`bytes no photo keeps are queued for the worker when the store fails to delete them`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const failing = uploads(sql, undefined, true)
    const item = await failing.catalog.createItem(uuidV7(), jacket().fields, actor)
    const id = uuidV7()
    const first = await failing.catalog.addPhoto(item.id, id, BYTES, actor)
    // A retry of a kept photo still answers that photo.
    expect(await failing.catalog.addPhoto(item.id, id, BYTES, actor)).toEqual(first)
    expect(failing.deleted).toEqual([failing.stored[1]])

    // An item that goes while its photo is stored still answers null.
    const other = await failing.catalog.createItem(
      uuidV7(),
      jacket({ slug: `other` }).fields,
      actor,
    )
    const gone = uploads(sql, () => sql`DELETE FROM catalog_items WHERE id = ${other.id}`, true)
    expect(await gone.catalog.addPhoto(other.id, uuidV7(), BYTES, actor)).toBeNull()
    expect(gone.deleted).toEqual(gone.stored)

    expect(await queuedDeletions(sql)).toEqual([failing.stored[1], gone.stored[0]].sort())
  })
})

Deno.test(`a refused photo whose bytes the store fails to delete is queued, and still refused`, async () => {
  await withSchema(async (sql) => {
    const { catalog, stored, deleted } = uploads(sql, undefined, true)
    const actor = await operator(sql)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    for (let n = 0; n < CATALOG_PHOTOS_MAX; n++) {
      await catalog.addPhoto(item.id, uuidV7(), BYTES, actor)
    }
    stored.length = 0
    expect(await refusal(() => catalog.addPhoto(item.id, uuidV7(), BYTES, actor))).toBe(`TOO_MANY`)
    expect(deleted).toEqual(stored)
    expect(await queuedDeletions(sql)).toEqual(stored)
  })
})

Deno.test(`categories keep their order, and an empty one can be deleted`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const ids = [uuidV7(), uuidV7(), uuidV7()]
    for (const [n, id] of ids.entries()) {
      await catalog.createCategory(id, { slug: `c-${n}`, name: { en: `C ${n}` } }, actor)
    }
    expect(
      await refusal(() =>
        catalog.createCategory(uuidV7(), { slug: `c-0`, name: { en: `Again` } }, actor)
      ),
    ).toBe(`SLUG_TAKEN`)
    const reordered = await catalog.reorderCategories([ids[2], ids[0], ids[1]], actor)
    expect(reordered.map((category) => [category.id, category.position])).toEqual([
      [ids[2], 0],
      [ids[0], 1],
      [ids[1], 2],
    ])
    await catalog.deleteCategory(ids[2], 1, actor)
    expect((await catalog.listCategories()).map((category) => category.position)).toEqual([0, 1])
    await expect(catalog.updateCategory(ids[0], 2, { slug: `c-0`, name: { en: `C` } }, actor))
      .rejects.toThrow(CatalogVersionConflictError)
  })
})

Deno.test(`the website reads published items only, with the photos that are ready`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const category = await catalog.createCategory(uuidV7(), {
      slug: `jackets`,
      name: { en: `Jackets` },
    }, actor)
    const empty = await catalog.createCategory(uuidV7(), {
      slug: `empty`,
      name: { en: `Empty` },
    }, actor)
    const live = await catalog.createItem(
      uuidV7(),
      jacket({ categoryId: category.id }).fields,
      actor,
    )
    await catalog.setStatus(live.id, 1, `published`, actor)
    const draft = await catalog.createItem(
      uuidV7(),
      jacket({ slug: `draft`, categoryId: empty.id }).fields,
      actor,
    )
    const [ready, waiting, drafted, later] = [uuidV7(), uuidV7(), uuidV7(), uuidV7()]
    await catalog.addPhoto(live.id, waiting, original(waiting), actor)
    await catalog.addPhoto(live.id, ready, original(ready), actor)
    await catalog.addPhoto(live.id, later, original(later), actor)
    await catalog.addPhoto(draft.id, drafted, original(drafted), actor)
    // Uploaded before each upload had a key of its own: its widths are at `catalog/<id>/<file>`.
    const older = uuidV7()
    await catalog.addPhoto(live.id, older, `catalog/${older}`, actor)
    await process(sql, ready)
    await process(sql, drafted)
    await process(sql, later)
    await process(sql, older)

    const settings = { currency: `VND`, languages: [`vi`, `en`] }
    const site = await readPublicCatalog(sql, settings)
    expect(site.settings).toEqual(settings)
    expect(site.categories).toEqual([{ slug: `jackets`, name: { en: `Jackets` } }])
    expect(site.items.map((item) => item.slug)).toEqual([`zip-jacket`])
    expect(site.items[0]).toMatchObject({
      categorySlug: `jackets`,
      price: 450_000,
      stock: `some-sold-out`,
      cover: {
        id: ready,
        variants: [
          { file: `480.avif`, width: 480, height: 640, type: `image/avif` },
          { file: `480.webp`, width: 480, height: 640, type: `image/webp` },
        ],
      },
    })
    expect(JSON.stringify(site)).not.toContain(live.id)

    const page = await readPublicItem(sql, `zip-jacket`)
    expect(page?.photos.map((photo) => photo.id)).toEqual([ready, later, older])
    expect(page?.sizes.map((size) => size.label)).toEqual([`S`, `M`])
    expect(await readPublicItem(sql, `draft`)).toBeNull()

    // A width is found by its photo and file name, under whichever key its upload was stored.
    expect(await readPublicPhotoFile(sql, ready, `480.webp`)).toEqual({
      objectKey: `${original(ready)}/480.webp`,
      contentType: `image/webp`,
    })
    expect(await readPublicPhotoFile(sql, older, `480.avif`)).toEqual({
      objectKey: `catalog/${older}/480.avif`,
      contentType: `image/avif`,
    })
    expect(await readPublicPhotoFile(sql, drafted, `480.webp`)).toBeNull()
    expect(await readPublicPhotoFile(sql, ready, `../480.webp`)).toBeNull()
    expect(await readPublicPhotoFile(sql, ready, `80.webp`)).toBeNull()
    expect(await readPublicPhotoFile(sql, ready, `960.webp`)).toBeNull()

    await catalog.setStatus(live.id, 2, `hidden`, actor)
    expect((await readPublicCatalog(sql, settings)).items).toEqual([])
    expect(await readPublicPhotoFile(sql, ready, `480.webp`)).toBeNull()
  })
})

Deno.test(`the public photo route answers 404 until the photo's image is processed`, async () => {
  await withSchema(async (sql) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const category = await catalog.createCategory(uuidV7(), {
      slug: `coats`,
      name: { en: `Coats` },
    }, actor)
    const item = await catalog.createItem(
      uuidV7(),
      jacket({ slug: `coat`, categoryId: category.id }).fields,
      actor,
    )
    await catalog.setStatus(item.id, 1, `published`, actor)
    const photo = uuidV7()
    const key = original(photo)
    const bytes = new Uint8Array([1, 2, 3])
    await catalog.addPhoto(item.id, photo, key, actor)
    // First job stored the narrowest width; the second has not finished the image yet.
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height)
      VALUES (${`${key}/480.webp`}, ${photo}, 'image/webp', 480, 640)
    `
    const route = createPublicCatalogRoute(
      createPublicCatalogReads(
        sql,
        { currency: `VND`, languages: [`en`] },
        (objectKey) => Promise.resolve(objectKey === `${key}/480.webp` ? bytes : null),
      ),
    )

    expect(await readPublicPhotoFile(sql, photo, `480.webp`)).toBeNull()
    expect((await route.request(`/photos/${photo}/480.webp`)).status).toBe(404)

    await sql`UPDATE images SET processed_at = now() WHERE id = ${photo}`
    const ok = await route.request(`/photos/${photo}/480.webp`)
    expect(ok.status).toBe(200)
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(bytes)

    await sql`UPDATE images SET refused = 1 WHERE id = ${photo}`
    expect((await route.request(`/photos/${photo}/480.webp`)).status).toBe(404)
  })
})

Deno.test(`the website's list shows each item's sizes and colours, sold out when every combination is, in five queries`, async () => {
  await withSchema(async (sql, queries) => {
    const catalog = new PostgresCatalog(sql)
    const actor = await operator(sql)
    const category = await catalog.createCategory(uuidV7(), {
      slug: `clothes`,
      name: { en: `Clothes` },
    }, actor)
    const publish = async (fields: CatalogItemFields) => {
      const item = await catalog.createItem(uuidV7(), { ...fields, categoryId: category.id }, actor)
      await catalog.setStatus(item.id, 1, `published`, actor)
    }
    const settings = { currency: `VND`, languages: [`en`] }
    const listed = async () => {
      queries.length = 0
      const { items } = await readPublicCatalog(sql, settings)
      return { items, queries: queries.length }
    }

    // The S in both colours and the red M: the S and the red are sold out, the M and the blue not.
    const { fields, red, blue, small, medium } = jacket()
    await publish({
      ...fields,
      soldOut: [
        { colourId: red, sizeId: small },
        { colourId: blue, sizeId: small },
        { colourId: red, sizeId: medium },
      ],
    })
    const one = await listed()
    expect(one.items.map(({ sizes, colours }) => ({ sizes, colours }))).toEqual([{
      sizes: [{ label: `S`, soldOut: true }, { label: `M`, soldOut: false }],
      colours: [
        { name: { en: `Red` }, swatch: `#aa0000`, soldOut: true },
        { name: { en: `Blue` }, swatch: `#0000aa`, soldOut: false },
      ],
    }])

    const page = await readPublicItem(sql, `zip-jacket`)
    expect(page?.sizes).toEqual([
      {
        id: small,
        label: `S`,
        heightCm: { min: 150, max: 162 },
        weightKg: { min: 40, max: 52 },
        soldOut: true,
      },
      { id: medium, label: `M`, heightCm: null, weightKg: null, soldOut: false },
    ])
    expect(page?.colours.map(({ id, soldOut }) => ({ id, soldOut }))).toEqual([
      { id: red, soldOut: true },
      { id: blue, soldOut: false },
    ])

    // Sizes only: its one sold-out row has no colour and sells the size out.
    const [tall, short] = [uuidV7(), uuidV7()]
    await publish(
      jacket({
        slug: `tee`,
        colours: [],
        sizes: [
          { id: tall, label: `L`, heightCm: null, weightKg: null },
          { id: short, label: `XS`, heightCm: null, weightKg: null },
        ],
        soldOut: [{ colourId: null, sizeId: short }],
      }).fields,
    )
    // Colours only: the green is sold out, the grey not.
    const [green, grey] = [uuidV7(), uuidV7()]
    await publish(
      jacket({
        slug: `scarf`,
        colours: [
          { id: green, name: { en: `Green` }, swatch: `#00aa00` },
          { id: grey, name: { en: `Grey` }, swatch: `#888888` },
        ],
        sizes: [],
        soldOut: [{ colourId: green, sizeId: null }],
      }).fields,
    )

    const three = await listed()
    const bySlug = new Map(three.items.map((item) => [item.slug, item]))
    expect(bySlug.get(`tee`)).toMatchObject({
      stock: `some-sold-out`,
      sizes: [{ label: `L`, soldOut: false }, { label: `XS`, soldOut: true }],
      colours: [],
    })
    expect(bySlug.get(`scarf`)).toMatchObject({
      stock: `some-sold-out`,
      sizes: [],
      colours: [
        { name: { en: `Green` }, swatch: `#00aa00`, soldOut: true },
        { name: { en: `Grey` }, swatch: `#888888`, soldOut: false },
      ],
    })
    const scarf = await readPublicItem(sql, `scarf`)
    expect(scarf?.colours.map(({ id, soldOut }) => ({ id, soldOut }))).toEqual([
      { id: green, soldOut: true },
      { id: grey, soldOut: false },
    ])
    expect(three.queries).toBe(one.queries)
    expect(three.queries).toBe(5)
  })
})

Deno.test(`the website's list finds the sold-out rows of an item through their unique index`, async () => {
  await withSchema(async (sql, _queries, sent) => {
    await readPublicCatalog(sql, { currency: `VND`, languages: [`en`] })
    const reads = sent.filter(({ query }) => /ORDER BY (s|c)\.item_id/.test(query))
    expect(reads.length).toBe(2)

    for (const read of reads) {
      expect(await scansOf(sql, read, `catalog_sold_out`, `item_id`))
        .toEqual([`catalog_sold_out_unique by item_id`])
    }
  })
})

Deno.test(`the sample catalog seeds once, with five published items`, async () => {
  await withSchema(async (sql) => {
    await seedSampleCatalog(sql)
    await seedSampleCatalog(sql)
    const catalog = new PostgresCatalog(sql)
    const items = await catalog.listItems()
    expect(items).toHaveLength(6)
    expect(items.filter((item) => item.status === `published`)).toHaveLength(5)
    expect(items.filter((item) => item.stock === `sold-out`)).toHaveLength(1)
    expect(await catalog.listCategories()).toHaveLength(3)
    expect(await catalog.listSources()).toHaveLength(SAMPLE_CATALOG_SOURCES.length)
  })
})

Deno.test(`sources keep their order and utm_source, and a deleted one takes its links`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const [zalo, insta] = [uuidV7(), uuidV7()]
    await catalog.reorderSources([], actor)
    await catalog.createSource(zalo, { name: `Zalo group A`, slug: `zalo-a` }, actor)
    // A retried create answers the first; another source with the same utm_source is refused.
    await catalog.createSource(zalo, { name: `Zalo group A`, slug: `zalo-a` }, actor)
    await catalog.createSource(insta, { name: `Instagram`, slug: `instagram` }, actor)
    await expect(catalog.createSource(uuidV7(), { name: `Again`, slug: `zalo-a` }, actor))
      .rejects.toMatchObject({ code: `SLUG_TAKEN`, field: `slug` })
    const reordered = await catalog.reorderSources([insta, zalo], actor)
    expect(reordered.map((source) => [source.slug, source.position])).toEqual([
      [`instagram`, 0],
      [`zalo-a`, 1],
    ])
    const saved = await catalog.updateSource(
      zalo,
      1,
      { name: `Zalo group B`, slug: `zalo-b` },
      actor,
    )
    expect(saved).toMatchObject({ name: `Zalo group B`, slug: `zalo-b`, version: 2 })
    await expect(catalog.updateSource(zalo, 1, { name: `x`, slug: `x` }, actor)).rejects
      .toBeInstanceOf(CatalogVersionConflictError)

    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    await catalog.trackingLink(item.id, zalo, { id: uuidV7(), code: `AbCdEfGh_-1` }, actor)
    await catalog.deleteSource(zalo, 2, actor)
    expect((await catalog.listSources()).map((source) => [source.slug, source.position])).toEqual([
      [`instagram`, 0],
    ])
    expect(await catalog.itemLinks(item.id)).toEqual([])
    const events = await sql<{ eventKind: string; details: unknown }[]>`
      SELECT event_kind, details FROM audit_events WHERE entity_type = ${CATALOG_SOURCE_ENTITY}
      ORDER BY id
    `
    expect(events.map((event) => event.eventKind)).toEqual([
      CATALOG_AUDIT_KINDS.sourcesReordered,
      CATALOG_AUDIT_KINDS.sourceCreated,
      CATALOG_AUDIT_KINDS.sourceCreated,
      CATALOG_AUDIT_KINDS.sourcesReordered,
      CATALOG_AUDIT_KINDS.sourceUpdated,
      CATALOG_AUDIT_KINDS.sourceDeleted,
    ])
    // The names at the time of each change survive the rename and deletion.
    expect(events.map((event) => event.details)).toEqual([
      { ids: [], names: [] },
      { slug: `zalo-a`, name: `Zalo group A` },
      { slug: `instagram`, name: `Instagram` },
      { ids: [insta, zalo], names: [`Instagram`, `Zalo group A`] },
      { slug: `zalo-b`, name: `Zalo group B` },
      { slug: `zalo-b`, name: `Zalo group B`, links: `1` },
    ])
  })
})

Deno.test(`a source's tone note stays through an edit that sends none, and an empty one clears it`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const id = uuidV7()
    const fields = { name: `Zalo group A`, slug: `zalo-a` }
    expect(await catalog.createSource(id, fields, actor)).toMatchObject({ tone: `` })
    await catalog.updateSource(id, 1, { ...fields, tone: `Short and warm.` }, actor)
    expect(await catalog.updateSource(id, 2, fields, actor)).toMatchObject({
      tone: `Short and warm.`,
      version: 3,
    })
    expect(await catalog.updateSource(id, 3, { ...fields, tone: `` }, actor)).toMatchObject({
      tone: ``,
    })
  })
})

Deno.test(`two post requests at the edge of the token cap never both pass`, async () => {
  await withSchema(async (sql) => {
    const meter = createCatalogAiMeter(sql, {
      baseUrl: `https://llm.example/v1`,
      model: `small`,
      apiKey: `unused`,
      monthlyTokens: 1_000,
    })
    const reserve = () => meter.reserve(CATALOG_AI_PRINCIPAL, 600)
    const decisions = (await Promise.all([reserve(), reserve()])).map((state) => state.decision)
    expect(decisions.filter((decision) => decision === QuotaDecision.Allowed)).toHaveLength(1)
  })
})

Deno.test(`"Copy link" makes one link per item and source, however often it is pressed`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const source = uuidV7()
    await catalog.createSource(source, { name: `Zalo group A`, slug: `zalo-a` }, actor)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const created: { id: string; name: string; url: string; slug: string }[] = []
    let umamiUp = false
    const umami: UmamiLinks = {
      create: (link) => {
        created.push(link)
        return Promise.resolve(umamiUp)
      },
      address: (slug) => `https://stats.example/q/${slug}`,
      isUp: () => Promise.resolve(true),
    }
    const service = createAdminCatalog(sql, {
      settings: { currency: `VND`, languages: [`en`] },
      files: {
        put: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        read: () => Promise.resolve(null),
      },
      tracking: { siteUrl: `https://shop.example`, itemPath: `/{category}/{slug}`, umami: null },
      umami,
    })

    // Two presses at once, then one more: one row, one audit row, one address.
    const answers = await Promise.all([
      service.trackingLink(item.id, source, actor),
      service.trackingLink(item.id, source, actor),
    ])
    answers.push(await service.trackingLink(item.id, source, actor))
    const urls = new Set(answers.map((answer) => answer?.url))
    expect(urls.size).toBe(1)
    const url = [...urls][0]!
    expect(url).toMatch(/^https:\/\/shop\.example\/s\/[A-Za-z0-9_-]{11}$/)
    const [{ rows }] = await sql<{ rows: number }[]>`
      SELECT count(*)::int AS rows FROM catalog_tracking_links
    `
    expect(rows).toBe(1)
    expect((await auditKinds(sql)).filter((kind) => kind === CATALOG_AUDIT_KINDS.linkCreated))
      .toHaveLength(1)

    // Umami was down for those presses: each offered it the link again, with the link's own id.
    const code = url.split(`/s/`)[1]
    expect(created).toHaveLength(3)
    expect(new Set(created.map((link) => link.id)).size).toBe(1)
    expect(created[0]).toMatchObject({
      name: `Zip jacket · Zalo group A`,
      url: `https://shop.example/s/${code}?counted=1`,
      slug: code,
    })
    // Once Umami holds it, the link says so and Umami is not asked again.
    umamiUp = true
    await service.trackingLink(item.id, source, actor)
    await service.trackingLink(item.id, source, actor)
    expect(created).toHaveLength(4)
    const [stored] = await catalog.itemLinks(item.id)
    expect(stored.umamiLinkId).toBe(stored.id)
    expect(await service.itemLinks(item.id)).toEqual([
      { sourceId: source, url, createdAt: stored.createdAt.toISOString() },
    ])

    // A source or item that is gone makes no link.
    expect(await service.trackingLink(item.id, uuidV7(), actor)).toBeNull()
    expect(await service.trackingLink(uuidV7(), source, actor)).toBeNull()
  })
})

Deno.test(`"Copy link" draws a new code once when another link holds the first`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const [zalo, insta] = [uuidV7(), uuidV7()]
    await catalog.createSource(zalo, { name: `Zalo group A`, slug: `zalo-a` }, actor)
    await catalog.createSource(insta, { name: `Instagram`, slug: `instagram` }, actor)
    const item = await catalog.createItem(uuidV7(), jacket().fields, actor)
    const code = `AbCdEfGh_-1`
    await catalog.trackingLink(item.id, zalo, { id: uuidV7(), code }, actor)

    const made = await catalog.trackingLink(item.id, insta, { id: uuidV7(), code }, actor)
    expect(made?.created).toBe(true)
    expect(made?.link.code).toMatch(/^[A-Za-z0-9_-]{11}$/)
    expect(made?.link.code).not.toBe(code)
    expect((await catalog.itemLinks(item.id)).map((link) => link.code)).toEqual([
      code,
      made?.link.code,
    ])
    expect((await auditKinds(sql)).filter((kind) => kind === CATALOG_AUDIT_KINDS.linkCreated))
      .toHaveLength(2)
  })
})

Deno.test(`a link leads only to a published item, by the item's own slug`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const category = uuidV7()
    await catalog.createCategory(category, { slug: `jackets`, name: { en: `Jackets` } }, actor)
    const source = uuidV7()
    await catalog.createSource(source, { name: `Friends`, slug: `friends` }, actor)
    const item = await catalog.createItem(uuidV7(), jacket({ categoryId: category }).fields, actor)
    const code = `AbCdEfGh_-1`
    await catalog.trackingLink(item.id, source, { id: uuidV7(), code }, actor)

    expect(await readTrackingTarget(sql, code)).toBeNull()
    const published = await catalog.setStatus(item.id, item.version, `published`, actor)
    expect(await readTrackingTarget(sql, code)).toEqual({
      code,
      umamiLinkId: null,
      itemSlug: `zip-jacket`,
      categorySlug: `jackets`,
      sourceSlug: `friends`,
    })
    expect(await readTrackingTarget(sql, `ZZZZZZZZZZZ`)).toBeNull()
    await catalog.setStatus(item.id, published.version, `hidden`, actor)
    expect(await readTrackingTarget(sql, code)).toBeNull()
  })
})

const INDEXNOW: IndexNowSetup = {
  key: `indexnow-test-key-0123`,
  siteUrl: `https://www.example.com`,
}

/**
 * A fake IndexNow that answers `status` (or throws when it is `null`) and records the addresses of
 * every submission.
 */
function fakeIndexNow(status: number | null = 200) {
  const sent: string[][] = []
  const fetch = async (_input: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)).urlList)
    if (status === null) throw new TypeError(`connection refused`)
    return new Response(null, { status })
  }
  return { sent, fetch: fetch as typeof globalThis.fetch }
}

/**
 * Runs the `catalog.indexnow` rows of item `id` that wait, as the worker would, and closes them.
 * Answers how many ran.
 */
async function runIndexNow(
  sql: postgres.Sql,
  id: string,
  deps: Omit<Parameters<typeof catalogIndexNowJob>[0], `sql` | `pages`>,
): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM outbox_events
    WHERE event_kind = ${CATALOG_INDEXNOW_JOB} AND aggregate_id = ${id} AND processed_at IS NULL
  `
  const job = catalogIndexNowJob({
    sql,
    pages: { itemPath: DEFAULT_ITEM_PATH, languages: [`en`, `de`] },
    ...deps,
  })
  for (const row of rows) {
    await job({ id: row.id, aggregateId: id, eventKind: CATALOG_INDEXNOW_JOB } as OutboxEvent)
    await sql`UPDATE outbox_events SET processed_at = now() WHERE id = ${row.id}`
  }
  return rows.length
}

/** A published jacket in the `jackets` category, with no IndexNow job left waiting. */
async function publishedJacket(sql: postgres.Sql, actor: CatalogActor) {
  const catalog = new PostgresCatalog(sql)
  const category = uuidV7()
  await catalog.createCategory(category, { slug: `jackets`, name: { en: `Jackets` } }, actor)
  const parts = jacket({ categoryId: category })
  const item = await catalog.createItem(uuidV7(), parts.fields, actor)
  const published = await catalog.setStatus(item.id, item.version, `published`, actor)
  await runIndexNow(sql, item.id, { setup: null, log: () => {} })
  return { catalog, item: published, ...parts }
}

const JACKET_PAGES = [
  `https://www.example.com/jackets/zip-jacket`,
  ...(SITE_LANGUAGES.includes(`de`) ? [`https://www.example.com/de/jackets/zip-jacket`] : []),
]

Deno.test(`IndexNow hears an item's page once when it is published, and again when it is hidden (#898)`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const category = uuidV7()
    await catalog.createCategory(category, { slug: `jackets`, name: { en: `Jackets` } }, actor)
    const item = await catalog.createItem(uuidV7(), jacket({ categoryId: category }).fields, actor)
    const indexNow = fakeIndexNow()
    const run = () =>
      runIndexNow(sql, item.id, { setup: INDEXNOW, log: () => {}, fetch: indexNow.fetch })
    expect(await run()).toBe(0)

    const published = await catalog.setStatus(item.id, item.version, `published`, actor)
    expect(await catalog.setStatus(item.id, published.version, `published`, actor)).toEqual(
      published,
    )
    expect(await run()).toBe(1)
    expect(indexNow.sent).toEqual([JACKET_PAGES])

    await catalog.setStatus(item.id, published.version, `hidden`, actor)
    expect(await run()).toBe(1)
    expect(indexNow.sent).toEqual([JACKET_PAGES, JACKET_PAGES])
  })
})

Deno.test(`a published item's price or sold-out change is sent to IndexNow, a text-only edit is not (#898)`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const { catalog, item, fields, blue, medium } = await publishedJacket(sql, actor)
    const indexNow = fakeIndexNow()
    const run = () =>
      runIndexNow(sql, item.id, { setup: INDEXNOW, log: () => {}, fetch: indexNow.fetch })

    const described = await catalog.updateItem(item.id, item.version, {
      ...fields,
      description: { en: `Warmer than ever.` },
      name: { en: `Zip jacket, warm` },
    }, actor)
    expect(await run()).toBe(0)

    const repriced = await catalog.updateItem(item.id, described.version, {
      ...fields,
      price: 400_000,
    }, actor)
    expect(await run()).toBe(1)

    await catalog.updateItem(item.id, repriced.version, {
      ...fields,
      price: 400_000,
      soldOut: [...fields.soldOut, { colourId: blue, sizeId: medium }],
    }, actor)
    expect(await run()).toBe(1)
    expect(indexNow.sent).toEqual([JACKET_PAGES, JACKET_PAGES])
  })
})

Deno.test(`two changes before the worker runs queue one IndexNow job (#898)`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const { catalog, item, fields } = await publishedJacket(sql, actor)
    const first = await catalog.updateItem(item.id, item.version, { ...fields, price: 1 }, actor)
    await catalog.updateItem(item.id, first.version, { ...fields, price: 2 }, actor)
    expect(await runIndexNow(sql, item.id, { setup: null, log: () => {} })).toBe(1)
  })
})

Deno.test(`with IndexNow off a published item sends nothing (#898)`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const catalog = new PostgresCatalog(sql)
    const category = uuidV7()
    await catalog.createCategory(category, { slug: `jackets`, name: { en: `Jackets` } }, actor)
    const item = await catalog.createItem(uuidV7(), jacket({ categoryId: category }).fields, actor)
    await catalog.setStatus(item.id, item.version, `published`, actor)
    const indexNow = fakeIndexNow()
    expect(await runIndexNow(sql, item.id, { setup: null, log: () => {}, fetch: indexNow.fetch }))
      .toBe(1)
    expect(indexNow.sent).toEqual([])
  })
})

Deno.test(`a failing IndexNow is logged once without the key, and the item stays published (#898)`, async () => {
  await withSchema(async (sql) => {
    const actor = await operator(sql)
    const { catalog, item, fields } = await publishedJacket(sql, actor)
    let version = item.version
    for (const [price, status] of [[1, 403], [2, null]] as const) {
      version = (await catalog.updateItem(item.id, version, { ...fields, price }, actor)).version
      const lines: string[] = []
      const indexNow = fakeIndexNow(status)
      await runIndexNow(sql, item.id, {
        setup: INDEXNOW,
        log: (line) => lines.push(line),
        fetch: indexNow.fetch,
      })
      expect(indexNow.sent).toHaveLength(1)
      expect(lines).toHaveLength(1)
      expect(lines[0]).toContain(`IndexNow was not told about catalog item ${item.id}`)
      expect(lines[0]).not.toContain(INDEXNOW.key)
      expect((await catalog.getItem(item.id))!.status).toBe(`published`)
    }
  })
})
