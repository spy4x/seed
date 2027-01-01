import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { PublicCatalogResponse } from "@domain/catalog"
import { CATALOG_OFF, type CatalogSetup } from "@server/catalog/setup.ts"
import {
  createPublicCatalogRoute,
  mountPublicCatalogRoute,
  type PublicCatalogReads,
} from "./catalog.ts"
import { createKvStore } from "@spy4x/platform/rate-limit"
import {
  createPublicReadRateLimit,
  PUBLIC_READS_PER_IP,
} from "../middlewares/public-read-rate-limit.ts"

const PHOTO = `019a2f6c-0c00-7000-8000-00000000c002`
const BYTES = new Uint8Array([1, 2, 3])
const CODE = `AbCdEfGh_-1`
const ITEM_URL = `https://shop.example/shirts/linen?utm_source=zalo-a`
const catalog: PublicCatalogResponse = {
  settings: { currency: `USD`, languages: [`en`] },
  categories: [],
  items: [],
}

/** The route over fake reads that know one photo width and no item. */
function app() {
  const asked: unknown[][] = []
  const reads: PublicCatalogReads = {
    catalog: () => Promise.resolve(catalog),
    item: (slug) => (asked.push([`item`, slug]), Promise.resolve(null)),
    photo: (id, file) => {
      asked.push([`photo`, id, file])
      return Promise.resolve(
        id === PHOTO && file === `480.webp` ? { bytes: BYTES, contentType: `image/webp` } : null,
      )
    },
    link: (code, counted) => {
      asked.push([`link`, code, counted])
      return Promise.resolve(code === CODE ? ITEM_URL : null)
    },
  }
  return { route: createPublicCatalogRoute(reads), reads, asked }
}

describe(`public catalog routes`, () => {
  it(`answers the published catalog`, async () => {
    const response = await app().route.request(`/`)
    expect(await response.json()).toEqual(catalog)
  })

  it(`answers 404 for an item slug containing NUL without reading the item`, async () => {
    const { route, asked } = app()
    const response = await route.request(`/items/x%00y`)
    expect(response.status).toBe(404)
    expect(asked).toEqual([])
  })

  it(`answers 404 for an item that is not published`, async () => {
    const { route, asked } = app()
    expect((await route.request(`/items/ao-thun`)).status).toBe(404)
    expect(asked).toEqual([[`item`, `ao-thun`]])
  })

  it(`serves a photo width that no page can run as a document`, async () => {
    const response = await app().route.request(`/photos/${PHOTO}/480.webp`)
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(response.headers.get(`content-security-policy`)).toContain(`sandbox`)
    expect(response.headers.get(`cache-control`)).toBe(`public, max-age=86400`)
  })

  it(`answers 404 for a photo id that is no UUID without reading anything`, async () => {
    const { route, asked } = app()
    expect((await route.request(`/photos/..%2Fsecret/480.webp`)).status).toBe(404)
    expect(asked).toEqual([])
  })

  it(`answers where a tracking link leads, never cached`, async () => {
    const { route, asked } = app()
    const response = await route.request(`/links/${CODE}?counted=1`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ location: ITEM_URL })
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(asked).toEqual([[`link`, CODE, true]])
  })

  it(`answers 404 for an unknown code, and for one of another shape without reading`, async () => {
    const { route, asked } = app()
    expect((await route.request(`/links/ZZZZZZZZZZZ`)).status).toBe(404)
    expect((await route.request(`/links/short`)).status).toBe(404)
    expect((await route.request(`/links/${encodeURIComponent(`https://evil.example`)}`)).status)
      .toBe(404)
    expect(asked).toEqual([[`link`, `ZZZZZZZZZZZ`, false]])
  })
})

describe(`public catalog read limit`, () => {
  it(`refuses a client past its read limit on every path with 429 and Retry-After, and counts each IP apart`, async () => {
    const entries = new Map<string, unknown>()
    const route = createPublicCatalogRoute(
      app().reads,
      createPublicReadRateLimit({
        store: () =>
          createKvStore({
            backend: {
              get: (key) => Promise.resolve(entries.get(key)),
              set: (key, value) => Promise.resolve(void entries.set(key, value)),
              delete: (key) => Promise.resolve(void entries.delete(key)),
            },
          }),
        onStoreError: (error) => {
          throw error
        },
        clock: () => 1_000_000,
      }),
    )
    const from = (ip: string, path: string) =>
      route.request(new Request(`http://local${path}`, { headers: { "x-real-ip": ip } }))
    const paths = [`/`, `/items/ao-thun`, `/links/${CODE}`, `/photos/${PHOTO}/480.webp`]
    for (let i = 0; i < PUBLIC_READS_PER_IP; i++) {
      expect((await from(`192.0.2.1`, paths[i % 4])).status).not.toBe(429)
    }

    for (const path of paths) {
      const refused = await from(`192.0.2.1`, path)
      expect(refused.status).toBe(429)
      expect(Number(refused.headers.get(`retry-after`))).toBeGreaterThan(0)
    }
    expect((await from(`192.0.2.2`, paths[3])).status).toBe(200)
  })
})

describe(`public catalog switch`, () => {
  /** The API's path prefix with the public catalog mounted as `setup` says. */
  function apiApp(setup: CatalogSetup) {
    let built = 0
    const api = new Hono().basePath(`/api`)
    mountPublicCatalogRoute(api, setup, () => (built++, app().reads))
    return { api, built: () => built }
  }

  it(`answers 404 on the catalog's routes with the catalog off, and builds no reads`, async () => {
    const { api, built } = apiApp(CATALOG_OFF)
    expect((await api.request(`/api/catalog`)).status).toBe(404)
    expect((await api.request(`/api/catalog/photos/${PHOTO}/480.webp`)).status).toBe(404)
    expect(built()).toBe(0)
  })

  it(`mounts the catalog's routes at /api/catalog with the catalog on`, async () => {
    const { api } = apiApp({ ...CATALOG_OFF, on: true })
    const response = await api.request(`/api/catalog`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(catalog)
    expect((await api.request(`/api/catalog/photos/${PHOTO}/480.webp`)).status).toBe(200)
  })
})
