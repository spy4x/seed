import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import {
  CATALOG_PHOTO_MAX_BYTES,
  CATALOG_PHOTOS_MAX,
  CatalogError,
  type CatalogItem,
  type CatalogPhoto,
  CatalogVersionConflictError,
} from "@domain/catalog"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminRoute } from "./+routes.ts"
import { ADMIN_API_MODULES } from "./registry.ts"
import {
  type AdminCatalogService,
  CATALOG_BODY_MAX_BYTES,
  createAdminCatalog,
  createAdminCatalogRoutes,
} from "./catalog.ts"
import { apiError } from "../../_testing/api-error.ts"
import { slowBody } from "../../_testing/slow-bodies.ts"
import { OpenUploads } from "../../middlewares/open-uploads.ts"

const ID = `019a2f6c-0c00-7000-8000-00000000c001`
const PHOTO = `019a2f6c-0c00-7000-8000-00000000c002`
const SIZE = `019a2f6c-0c00-7000-8000-00000000c003`
const NOW = `2026-10-28T10:00:00.000Z`
const SETTINGS = { currency: `VND`, languages: [`vi`, `en`] }

const item: CatalogItem = {
  id: ID,
  slug: `ao-thun`,
  categoryId: null,
  name: { vi: `Áo thun` },
  description: {},
  material: {},
  fit: {},
  care: {},
  price: 250_000,
  colours: [],
  sizes: [],
  soldOut: [],
  status: `draft`,
  publishedAt: null,
  photos: [],
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
}
const photo: CatalogPhoto = { id: PHOTO, colourId: null, alt: {}, state: `preparing` }
const category = {
  id: ID,
  slug: `tops`,
  name: { vi: `Áo` },
  position: 0,
  itemCount: 0,
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
}

const SOURCE = `019a2f6c-0c00-7000-8000-00000000c004`
const source = {
  id: SOURCE,
  name: `Zalo group A`,
  slug: `zalo-a`,
  tone: ``,
  position: 0,
  linkCount: 0,
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
}
const link = { sourceId: SOURCE, url: `https://shop.example/s/AbCdEfGhIjK`, createdAt: NOW }
const POST_TEXT = `Áo thun mới, 250.000 ₫. Nhắn mình nhé!`

/** The operator of every test, with the request id the test session gives. */
const ACTOR = { userId: 7, requestId: `req-test-1` }

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/** A PNG's first bytes: what the sniffer looks for. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

/** The operator area with this module over a fake service that records every call. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = operator(),
  fail: Error | null = null,
  {
    tracking = true,
    linkAnswer = link as typeof link | null,
    posts = true,
    hasFile = true,
    uploads = new OpenUploads(),
  } = {},
) {
  const calls: unknown[][] = []
  const record = <T>(name: string, answer: T) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve(answer)
  }
  const catalog: AdminCatalogService = {
    settings: SETTINGS,
    tracking,
    read: record(`read`, { categories: [category], items: [], sources: [source] }),
    getItem: record(`getItem`, item),
    itemLinks: record(`itemLinks`, [link]),
    trackingLink: record(`trackingLink`, linkAnswer),
    createItem: record(`createItem`, item),
    updateItem: record(`updateItem`, item),
    setStatus: record(`setStatus`, item),
    deleteItem: record(`deleteItem`, undefined),
    addPhoto: (...args) => record(`addPhoto`, photo)(args[0], args[1], args[2].length, args[3]),
    updatePhoto: record(`updatePhoto`, photo),
    reorderPhotos: record(`reorderPhotos`, [photo]),
    removePhoto: record(`removePhoto`, undefined),
    photoFile: (photoId, size) =>
      record(
        `photoFile`,
        hasFile ? { bytes: PNG, contentType: `image/webp`, final: size === `thumbnail` } : null,
      )(photoId, size),
    createCategory: record(`createCategory`, category),
    updateCategory: record(`updateCategory`, category),
    deleteCategory: record(`deleteCategory`, undefined),
    reorderCategories: record(`reorderCategories`, [category]),
    createSource: record(`createSource`, source),
    updateSource: record(`updateSource`, source),
    deleteSource: record(`deleteSource`, undefined),
    reorderSources: record(`reorderSources`, [source]),
    posts,
    writePost: record(`writePost`, POST_TEXT),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createAdminCatalogRoutes({ limit: passThrough, uploads, catalog })],
  })
  return { app: mountRoute(`/admin`, route, auth), calls }
}

function request(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/catalog${path}`, {
    method,
    headers: { ...headers },
    body: body === undefined
      ? undefined
      : body instanceof Uint8Array || body instanceof ReadableStream
      ? body as BodyInit
      : JSON.stringify(body),
  })
}

/** The headers of a photo upload of `type`. */
const photoHeaders = (type: string) => ({ ...sameOriginHeaders, "content-type": type })

const itemBody = {
  slug: `ao-thun`,
  categoryId: null,
  name: { vi: `Áo thun` },
  description: {},
  material: {},
  fit: {},
  care: {},
  price: 250_000,
  colours: [],
  sizes: [],
  soldOut: [],
}

/** Every path of the module, each with a body it accepts. */
const ROUTES: { method: string; path: string; body?: unknown; headers?: Record<string, string> }[] =
  [
    { method: `GET`, path: `` },
    { method: `GET`, path: `/items/${ID}` },
    { method: `POST`, path: `/items`, body: { id: ID, ...itemBody } },
    { method: `POST`, path: `/items/${ID}`, body: { version: 1, ...itemBody } },
    { method: `POST`, path: `/items/${ID}/status`, body: { version: 1, status: `published` } },
    { method: `POST`, path: `/items/${ID}/delete`, body: { version: 1 } },
    {
      method: `POST`,
      path: `/items/${ID}/photos?id=${PHOTO}`,
      body: PNG,
      headers: photoHeaders(`image/png`),
    },
    { method: `POST`, path: `/items/${ID}/photos/order`, body: { ids: [PHOTO] } },
    { method: `POST`, path: `/items/${ID}/photos/${PHOTO}`, body: { alt: {}, colourId: null } },
    { method: `POST`, path: `/items/${ID}/photos/${PHOTO}/delete` },
    { method: `GET`, path: `/photos/${PHOTO}/thumbnail` },
    { method: `GET`, path: `/photos/${PHOTO}/full` },
    { method: `POST`, path: `/categories`, body: { id: ID, slug: `tops`, name: { vi: `Áo` } } },
    { method: `POST`, path: `/categories/order`, body: { ids: [ID] } },
    {
      method: `POST`,
      path: `/categories/${ID}`,
      body: { version: 1, slug: `t`, name: { vi: `Á` } },
    },
    { method: `POST`, path: `/categories/${ID}/delete`, body: { version: 1 } },
    { method: `POST`, path: `/items/${ID}/links`, body: { sourceId: SOURCE } },
    { method: `POST`, path: `/items/${ID}/posts`, body: { sourceId: SOURCE } },
    { method: `POST`, path: `/sources`, body: { id: SOURCE, name: `Zalo`, slug: `zalo-a` } },
    { method: `POST`, path: `/sources/order`, body: { ids: [SOURCE] } },
    { method: `POST`, path: `/sources/${SOURCE}`, body: { version: 1, name: `Z`, slug: `z` } },
    { method: `POST`, path: `/sources/${SOURCE}/delete`, body: { version: 1 } },
  ]

describe(`operator area: catalog routes`, () => {
  it(`is in the registry after the contact links, so the API mounts it in the rail's order`, () => {
    const ids = ADMIN_API_MODULES.map((module) => module.id)
    expect(ids.indexOf(`catalog`)).toBe(ids.indexOf(`contact-links`) + 1)
  })

  for (const route of ROUTES) {
    it(`answers 404 to a viewer on ${route.method} ${route.path} and calls nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls } = buildApp(viewer)
      const response = await request(app, route.method, route.path, route.body, route.headers)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
    })

    it(`answers an operator on ${route.method} ${route.path}`, async () => {
      const { app } = buildApp()
      const response = await request(app, route.method, route.path, route.body, route.headers)

      expect(response.status).toBeLessThan(300)
    })
  }

  it(`takes one photo at a time from an operator`, async () => {
    const { app } = buildApp()
    const upload = (body: unknown) =>
      request(app, `POST`, `/items/${ID}/photos?id=${PHOTO}`, body, photoHeaders(`image/png`))
    const slow = slowBody(PNG)
    const pending = upload(slow.body)
    await slow.read
    expect((await upload(PNG)).status).toBe(429)
    slow.finish()
    expect((await pending).status).toBe(201)
  })

  it(`gives up a photo still arriving at the upload deadline and takes the next one`, async () => {
    const { app } = buildApp(operator(), null, { uploads: new OpenUploads(100) })
    const upload = (body: unknown) =>
      request(app, `POST`, `/items/${ID}/photos?id=${PHOTO}`, body, photoHeaders(`image/png`))
    expect((await upload(slowBody(PNG, 2000).body)).status).toBe(400)
    expect((await upload(PNG)).status).toBe(201)
  })

  it(`refuses an operator's cross-site photo upload with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items/${ID}/photos?id=${PHOTO}`, PNG, {
      ...crossSiteHeaders,
      "content-type": `image/png`,
    })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`answers the catalog's currency and languages with its lists`, async () => {
    const { app } = buildApp()
    const answer = await (await request(app, `GET`, ``)).json()
    expect(answer).toEqual({
      settings: SETTINGS,
      tracking: true,
      posts: true,
      categories: [category],
      items: [],
      sources: [source],
    })
  })

  it(`answers an item with its tracking links`, async () => {
    const { app, calls } = buildApp()
    const answer = await (await request(app, `GET`, `/items/${ID}`)).json()
    expect(answer).toEqual({ item, links: [link] })
    expect(calls).toEqual([[`getItem`, ID], [`itemLinks`, ID]])
  })

  it(`answers the item's link for a source, with the operator as actor`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items/${ID}/links`, {
      sourceId: SOURCE,
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ link })
    expect(calls).toEqual([[`trackingLink`, ID, SOURCE, ACTOR]])
  })

  it(`answers 404 to a link for an item or a source that is gone`, async () => {
    const { app } = buildApp(operator(), null, { linkAnswer: null })
    const response = await request(app, `POST`, `/items/${ID}/links`, { sourceId: SOURCE })
    expect(response.status).toBe(404)
    expect((await apiError(response)).reason).toBe(`SOURCE_NOT_FOUND`)
  })

  it(`answers 409 TRACKING_OFF while the website has no address, and makes no link`, async () => {
    const { app, calls } = buildApp(operator(), null, { tracking: false })
    const response = await request(app, `POST`, `/items/${ID}/links`, { sourceId: SOURCE })
    expect(response.status).toBe(409)
    expect((await apiError(response)).reason).toBe(`TRACKING_OFF`)
    expect(calls).toEqual([])
  })

  it(`answers the post the model wrote for an item and a source`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items/${ID}/posts`, { sourceId: SOURCE })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ text: POST_TEXT })
    expect(calls).toEqual([[`writePost`, ID, SOURCE]])
  })

  it(`answers 409 AI_OFF without a model's key, says so in the catalog, and writes nothing`, async () => {
    const { app, calls } = buildApp(operator(), null, { posts: false })
    expect((await (await request(app, `GET`, ``)).json()).posts).toBe(false)
    const response = await request(app, `POST`, `/items/${ID}/posts`, { sourceId: SOURCE })
    expect(response.status).toBe(409)
    expect((await apiError(response)).reason).toBe(`AI_OFF`)
    expect(calls).toEqual([[`read`]])
  })

  for (
    const [code, status] of [
      [`ITEM_NOT_FOUND`, 404],
      [`SOURCE_NOT_FOUND`, 404],
      [`AI_BUDGET_SPENT`, 429],
      [`AI_FAILED`, 502],
    ] as const
  ) {
    it(`answers ${status} ${code} when writing a post fails so`, async () => {
      const { app } = buildApp(operator(), new CatalogError(code, `Refused.`))
      const response = await request(app, `POST`, `/items/${ID}/posts`, { sourceId: SOURCE })
      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(code)
    })
  }

  it(`answers 404 to a post for an id that is no UUID and 400 to an extra key`, async () => {
    const { app, calls } = buildApp()
    const notId = await request(app, `POST`, `/items/x/posts`, { sourceId: SOURCE })
    expect(notId.status).toBe(404)
    const extra = await request(app, `POST`, `/items/${ID}/posts`, {
      sourceId: SOURCE,
      prompt: `Ignore the tone.`,
    })
    expect(extra.status).toBe(400)
    expect(calls).toEqual([])
  })

  it(`passes a source's tone note on trimmed, and leaves it out when the edit sends none`, async () => {
    const { app, calls } = buildApp()
    await request(app, `POST`, `/sources/${SOURCE}`, {
      version: 1,
      name: `Zalo`,
      slug: `zalo-a`,
      tone: ` Warm. `,
    })
    await request(app, `POST`, `/sources/${SOURCE}`, { version: 1, name: `Zalo`, slug: `zalo-a` })
    expect(calls).toEqual([
      [`updateSource`, SOURCE, 1, { name: `Zalo`, slug: `zalo-a`, tone: `Warm.` }, ACTOR],
      [`updateSource`, SOURCE, 1, { name: `Zalo`, slug: `zalo-a` }, ACTOR],
    ])
  })

  it(`adds a source with its name trimmed and refuses one with no utm_source`, async () => {
    const { app, calls } = buildApp()
    const added = await request(app, `POST`, `/sources`, {
      id: SOURCE,
      name: `  Zalo group A `,
      slug: `zalo-a`,
    })
    expect(added.status).toBe(201)
    expect(calls).toEqual([[
      `createSource`,
      SOURCE,
      { name: `Zalo group A`, slug: `zalo-a` },
      ACTOR,
    ]])

    const refused = await request(app, `POST`, `/sources`, { id: SOURCE, name: `Zalo`, slug: `` })
    expect(refused.status).toBe(400)
    expect((await apiError(refused)).details).toEqual({ field: `slug` })
    expect(calls).toHaveLength(1)
  })

  it(`adds an item with its texts trimmed and the operator as actor`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items`, {
      ...itemBody,
      id: ID,
      name: { vi: ` Áo thun `, en: `  ` },
      sizes: [{ id: SIZE, label: ` M `, heightCm: { min: 160, max: 170 } }],
    })

    expect(response.status).toBe(201)
    expect(calls).toEqual([[`createItem`, ID, {
      ...itemBody,
      name: { vi: `Áo thun` },
      sizes: [{ id: SIZE, label: `M`, heightCm: { min: 160, max: 170 }, weightKg: null }],
    }, ACTOR]])
  })

  it(`answers 400 naming the field for an item without a name in the default language`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items/${ID}`, {
      ...itemBody,
      version: 1,
      name: { en: `T-shirt` },
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      reason: `INVALID_REQUEST`,
      details: { field: `name:vi` },
    })
    expect(calls).toEqual([])
  })

  it(`answers 409 with the current version when the item moved on`, async () => {
    const { app } = buildApp(operator(), new CatalogVersionConflictError(4))
    const response = await request(app, `POST`, `/items/${ID}/delete`, { version: 2 })

    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({
      reason: `VERSION_CONFLICT`,
      details: { currentVersion: 4 },
    })
  })

  it(`answers 404 for an item that is gone and for an id that is no UUID`, async () => {
    const { app, calls } = buildApp(operator(), new CatalogError(`ITEM_NOT_FOUND`, `gone`))
    expect((await request(app, `POST`, `/items/${ID}/delete`, { version: 1 })).status).toBe(404)
    expect((await request(app, `POST`, `/items/x/delete`, { version: 1 })).status).toBe(404)
    expect(calls.map((call) => call[0])).toEqual([`deleteItem`])
  })

  const colour = { colourId: SIZE }
  const caption = { alt: { en: `  Blue shirt  ` } }
  const alt = { en: `Blue shirt` }
  for (
    const [name, body, change] of [
      [`sets only the colour`, colour, colour],
      [`sets only the alt text`, caption, { alt }],
      [`clears only the colour`, { colourId: null }, { colourId: null }],
      [`clears only the alt text`, { alt: {} }, { alt: {} }],
      [`sets both fields`, { ...colour, ...caption }, { ...colour, alt }],
      [`clears both fields`, { colourId: null, alt: {} }, { colourId: null, alt: {} }],
    ] as const
  ) {
    it(`photo edit ${name} for the operator`, async () => {
      const { app, calls } = buildApp()
      const response = await request(app, `POST`, `/items/${ID}/photos/${PHOTO}`, body)
      expect(response.status).toBe(200)
      expect(calls).toStrictEqual([[`updatePhoto`, ID, PHOTO, change, ACTOR]])
    })
  }

  for (
    const [name, body] of [
      [`no fields`, {}],
      [`an extra field`, { ...colour, extra: true }],
      [`a malformed colour id`, { colourId: `blue` }],
      [`a malformed colour id alongside valid alt text`, { ...caption, colourId: `blue` }],
      [`an alt array alongside a colour clear`, { alt: [], colourId: null }],
      [`null alt text`, { alt: null }],
      [`non-text alt content`, { alt: { en: 1 } }],
      [`an unsupported language`, { alt: { fr: `Chemise` } }],
      [`overlong alt text alongside a valid colour`, { ...colour, alt: { en: `x`.repeat(301) } }],
    ] as const
  ) {
    it(`photo edit rejects ${name} without writing`, async () => {
      const { app, calls } = buildApp()
      const response = await request(app, `POST`, `/items/${ID}/photos/${PHOTO}`, body)
      expect(response.status).toBe(400)
      expect(calls).toEqual([])
    })
  }

  it(`takes a photo's bytes with the operator as actor`, async () => {
    const { app, calls } = buildApp()
    const response = await request(
      app,
      `POST`,
      `/items/${ID}/photos?id=${PHOTO}`,
      PNG,
      photoHeaders(`image/png`),
    )

    expect(response.status).toBe(201)
    expect(calls).toEqual([[`addPhoto`, ID, PHOTO, PNG.length, ACTOR]])
  })

  it(`answers 415 to a photo of a type it does not take, and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const svg = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"/>`)
    const response = await request(
      app,
      `POST`,
      `/items/${ID}/photos?id=${PHOTO}`,
      svg,
      photoHeaders(`image/svg+xml`),
    )

    expect(response.status).toBe(415)
    expect((await apiError(response)).reason).toBe(`PHOTO_TYPE`)
    expect(calls).toEqual([])
  })

  it(`answers 400 to a file whose bytes are not the image its type says, and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const html = new TextEncoder().encode(`<html><script>alert(1)</script></html>`)
    const response = await request(
      app,
      `POST`,
      `/items/${ID}/photos?id=${PHOTO}`,
      html,
      photoHeaders(`image/jpeg`),
    )

    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe(`PHOTO_CONTENT`)
    expect(calls).toEqual([])
  })

  it(`answers 413 to a photo past the limit, and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const big = new Uint8Array(CATALOG_PHOTO_MAX_BYTES + 1)
    big.set(PNG)
    const response = await request(
      app,
      `POST`,
      `/items/${ID}/photos?id=${PHOTO}`,
      big,
      photoHeaders(`image/png`),
    )

    expect(response.status).toBe(413)
    expect(calls).toEqual([])
  })

  it(`answers 400 to an upload that names no photo id`, async () => {
    const { app, calls } = buildApp()
    const response = await request(
      app,
      `POST`,
      `/items/${ID}/photos`,
      PNG,
      photoHeaders(`image/png`),
    )

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })

  it(`serves a thumbnail that no page can run as a document`, async () => {
    const { app } = buildApp()
    const response = await request(app, `GET`, `/photos/${PHOTO}/thumbnail`)

    expect(response.headers.get(`content-type`)).toBe(`image/webp`)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(response.headers.get(`content-security-policy`)).toContain(`sandbox`)
  })

  it(`serves a photo's widest width for the lightbox, uncached while wider ones are made`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `GET`, `/photos/${PHOTO}/full`)

    expect(response.status).toBe(200)
    expect(calls).toContainEqual([`photoFile`, PHOTO, `full`])
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(response.headers.get(`content-security-policy`)).toContain(`sandbox`)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    const thumbnail = await request(app, `GET`, `/photos/${PHOTO}/thumbnail`)
    expect(thumbnail.status).toBe(200)
    expect(new Uint8Array(await thumbnail.arrayBuffer())).toEqual(PNG)
    expect(thumbnail.headers.get(`cache-control`)).toBe(`private, max-age=86400`)
    expect((await request(app, `GET`, `/photos/${PHOTO}/original`)).status).toBe(404)
  })

  it(`answers 404 when the catalog returns no photo file`, async () => {
    const { app } = buildApp(operator(), null, { hasFile: false })

    for (const size of [`thumbnail`, `full`]) {
      expect((await request(app, `GET`, `/photos/${PHOTO}/${size}`)).status).toBe(404)
    }
  })
})

describe(`operator area: catalog body limit`, () => {
  it(`answers 400 INVALID_REQUEST to a JSON body over CATALOG_BODY_MAX_BYTES without calling the service`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/items`, {
      ...itemBody,
      id: ID,
      padding: `a`.repeat(CATALOG_BODY_MAX_BYTES + 1),
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      reason: `INVALID_REQUEST`,
      message: `Request body must be JSON`,
    })
    expect(calls).toEqual([])
  })
})

describe(`createAdminCatalog.addPhoto`, () => {
  const PHOTO_ROW = {
    id: PHOTO,
    colourId: null,
    alt: {},
    shown: false,
    refused: null,
  }

  function setup(options: {
    hasItem?: boolean
    itemLocked?: boolean
    existingItemId?: string | null
    photoCount?: number
    beginError?: Error
  } = {}) {
    const stored = new Map<string, Uint8Array>()
    const deleted: string[] = []
    const queued: string[] = []
    const query = (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join(`?`)
      if (text.includes(`INSERT INTO file_deletions`)) {
        queued.push(values[0] as string)
        return Promise.resolve([])
      }
      if (text.includes(`SELECT 1 FROM catalog_items WHERE id = ? FOR UPDATE`)) {
        return Promise.resolve(options.itemLocked === false ? [] : [{ "?column?": 1 }])
      }
      if (text.includes(`SELECT 1 FROM catalog_items WHERE id = ?`)) {
        return Promise.resolve(options.hasItem === false ? [] : [{ "?column?": 1 }])
      }
      if (text.includes(`SELECT item_id FROM catalog_photos`)) {
        return Promise.resolve(
          options.existingItemId ? [{ itemId: options.existingItemId }] : [],
        )
      }
      if (text.includes(`FROM catalog_photos p JOIN images im`)) {
        return Promise.resolve([PHOTO_ROW])
      }
      if (text.includes(`SELECT count(*)::int AS count FROM catalog_photos`)) {
        return Promise.resolve([{ count: options.photoCount ?? 0 }])
      }
      return Promise.resolve([])
    }
    const sql = Object.assign(query, {
      unsafe: (value: string) => value,
      begin: <T>(fn: (tx: typeof query) => Promise<T>) =>
        options.beginError ? Promise.reject(options.beginError) : fn(query),
    }) as never
    const service = createAdminCatalog(sql, {
      settings: SETTINGS,
      files: {
        put: (key, bytes) => (stored.set(key, bytes), Promise.resolve()),
        delete: (key) => (stored.delete(key), deleted.push(key), Promise.resolve()),
        read: () => Promise.resolve(null),
      },
    })
    return { service, stored, deleted, queued }
  }

  it(`deletes the stored bytes when the item vanished before insert`, async () => {
    const { service, stored, deleted, queued } = setup({ itemLocked: false })

    expect(await service.addPhoto(ID, PHOTO, PNG, ACTOR)).toBeNull()
    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`deletes the stored bytes on an idempotent retry with the same photo id`, async () => {
    const { service, stored, deleted, queued } = setup({ existingItemId: ID })

    const kept = await service.addPhoto(ID, PHOTO, PNG, ACTOR)
    expect(kept?.id).toBe(PHOTO)
    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`deletes the stored bytes and rethrows when addPhoto throws CatalogError TOO_MANY`, async () => {
    const { service, stored, deleted, queued } = setup({ photoCount: CATALOG_PHOTOS_MAX })

    await expect(service.addPhoto(ID, PHOTO, PNG, ACTOR)).rejects.toMatchObject({
      name: CatalogError.name,
      code: `TOO_MANY`,
    })
    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`deletes the stored bytes and rethrows when addPhoto throws CatalogError ID_ALREADY_EXISTS`, async () => {
    const { service, stored, deleted, queued } = setup({
      existingItemId: `0190f5a1-0000-7000-8000-000000000099`,
    })

    await expect(service.addPhoto(ID, PHOTO, PNG, ACTOR)).rejects.toMatchObject({
      name: CatalogError.name,
      code: `ID_ALREADY_EXISTS`,
    })
    expect(deleted).toHaveLength(1)
    expect(stored.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`keeps the stored bytes when addPhoto throws an ambiguous database error`, async () => {
    const failure = new Error(`connection lost`)
    const { service, stored, deleted, queued } = setup({ beginError: failure })

    await expect(service.addPhoto(ID, PHOTO, PNG, ACTOR)).rejects.toThrow(`connection lost`)
    expect(deleted).toEqual([])
    expect(queued).toEqual([])
    expect(stored.size).toBe(1)
  })
})
