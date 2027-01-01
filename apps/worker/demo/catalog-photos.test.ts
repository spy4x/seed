import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { decodeBase64 } from "@std/encoding/base64"
import { matchesContentType, SNIFF_BYTES } from "@spy4x/server/storage"
import { CatalogError } from "@domain/catalog"
import { SAMPLE_CATALOG_ITEMS } from "@server/catalog/sample-catalog.ts"
import { CATALOG_PHOTOS } from "./catalog-photo-data.ts"
import { seedCatalogPhotos } from "./catalog-photos.ts"

describe(`the sample catalog's pictures`, () => {
  it(`has a 900 x 1200 WebP of at most 20 KB with alt text for every sample item`, () => {
    for (const { fields } of SAMPLE_CATALOG_ITEMS) {
      const { slug } = fields
      const photo = CATALOG_PHOTOS[slug]
      expect({ slug, drawn: photo !== undefined }).toEqual({ slug, drawn: true })
      const bytes = decodeBase64(photo.webp)
      expect(matchesContentType(bytes.subarray(0, SNIFF_BYTES), `image/webp`)).toBe(true)
      expect(bytes.length).toBeLessThanOrEqual(20 * 1024)
      // A lossy WebP's first chunk is `VP8 `, with 14-bit width and height at bytes 26 and 28.
      const view = new DataView(bytes.buffer, bytes.byteOffset)
      expect(new TextDecoder().decode(bytes.subarray(12, 16))).toBe(`VP8 `)
      expect([view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff])
        .toEqual([900, 1200])
      expect(photo.alt).not.toBe(``)
    }
  })
})

describe(`seedCatalogPhotos`, () => {
  const FIRST = SAMPLE_CATALOG_ITEMS[0]

  function setup(options: {
    itemLocked?: boolean
    beginError?: Error
  } = {}) {
    const stored = new Map<string, Uint8Array>()
    const deleted: string[] = []
    const queued: string[] = []
    const itemRow = {
      id: FIRST.id,
      slug: FIRST.fields.slug,
      categoryId: FIRST.fields.categoryId,
      name: FIRST.fields.name,
      description: FIRST.fields.description,
      material: FIRST.fields.material,
      fit: FIRST.fields.fit,
      care: FIRST.fields.care,
      price: `1000`,
      status: 1,
      publishedAt: null,
      createdAt: new Date(0),
      updatedAt: new Date(0),
      version: 1,
    }
    const query = (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join(`?`)
      if (text.includes(`INSERT INTO file_deletions`)) {
        queued.push(values[0] as string)
        return Promise.resolve([])
      }
      if (text.includes(`SELECT 1 FROM catalog_items WHERE id = ? FOR UPDATE`)) {
        return Promise.resolve(options.itemLocked === false ? [] : [{ "?column?": 1 }])
      }
      if (text.includes(`FROM catalog_items WHERE id = ?`)) {
        return Promise.resolve(values[1] === FIRST.id ? [itemRow] : [])
      }
      return Promise.resolve([])
    }
    const sql = Object.assign(query, {
      unsafe: (value: string) => value,
      begin: <T>(fn: (tx: typeof query) => Promise<T>) =>
        options.beginError ? Promise.reject(options.beginError) : fn(query),
    }) as never
    const files = {
      put: (key: string, bytes: Uint8Array) => (stored.set(key, bytes), Promise.resolve()),
      delete: (key: string) => (stored.delete(key), deleted.push(key), Promise.resolve()),
    }
    return { sql, files, stored, deleted, queued }
  }

  it(`deletes the stored picture when the item vanished before insert`, async () => {
    const { sql, files, stored, deleted, queued } = setup({ itemLocked: false })

    await seedCatalogPhotos(sql, files)

    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`deletes the stored picture and rethrows when addPhoto throws CatalogError`, async () => {
    const duplicate = Object.assign(new Error(`duplicate`), {
      code: `23505`,
      constraint_name: `catalog_photos_pkey`,
    })
    const { sql, files, stored, deleted, queued } = setup({ beginError: duplicate })

    await expect(seedCatalogPhotos(sql, files)).rejects.toMatchObject({
      name: CatalogError.name,
      code: `ID_ALREADY_EXISTS`,
    })
    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`keeps the stored picture when addPhoto throws an ambiguous database error`, async () => {
    const { sql, files, stored, deleted, queued } = setup({
      beginError: new Error(`connection lost`),
    })

    await expect(seedCatalogPhotos(sql, files)).rejects.toThrow(`connection lost`)
    expect(deleted).toEqual([])
    expect(queued).toEqual([])
    expect(stored.size).toBe(1)
  })
})
