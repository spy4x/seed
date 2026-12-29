import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createToastStore } from "@spy4x/preact-signals/toast"
import type { AdminCatalogResponse, CatalogItem } from "@domain/catalog"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import { CATALOG_PREPARING_READS, createCatalogState } from "./state.ts"
import { adminText, languages } from "../../i18n.ts"
import { translatedError } from "@ui/shell/message.ts"

const ok = <T>(data: T) => ({ ok: true, status: 200, data }) as AdminApiResult<T>
const fail = (status: number, message: string, details?: unknown) =>
  ({ ok: false, status, error: { status, message, details } }) as AdminApiResult<never>

const ID = `0195f0b4-3c1e-7a00-8000-0000000000a1`
const NEW = `0195f0b4-3c1e-7a00-8000-0000000000c3`
const NOW = `2026-10-28T10:00:00.000Z`

const CATALOG: AdminCatalogResponse = {
  settings: { currency: `VND`, languages: [`vi`, `en`] },
  categories: [],
  items: [],
  sources: [],
  tracking: true,
  posts: false,
}

const ITEM: CatalogItem = {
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
  version: 2,
}

/** A state over a fake API that answers each `METHOD path` from `answers`, recording every call. */
function build(
  answers: Record<
    string,
    (body: string) => AdminApiResult<unknown> | Promise<AdminApiResult<unknown>>
  > = {},
  copied: string[] | null = [],
  newId = () => NEW,
) {
  const calls: string[] = []
  const request = ((path: string, init?: RequestInit) => {
    const key = `${init?.method ?? `GET`} ${path.split(`?`)[0]}`
    // A JSON body is recorded as is; a photo's bytes by the type they are sent as.
    const body = typeof init?.body === `string`
      ? init.body
      : init?.body && new Headers(init.headers).get(`content-type`)
    calls.push(`${key}${body ? ` ${body}` : ``}`)
    const answer = answers[key] ??
      (() =>
        key === `GET /api/admin/catalog`
          ? ok(CATALOG)
          : key === `GET /api/admin/catalog/items/${ID}`
          ? ok({ item: ITEM })
          : ok({ item: { ...ITEM, version: 3 } }))
    return Promise.resolve(answer(body ?? ``))
  }) as AdminFetch
  const toasts = createToastStore()
  // `null` stands for a clipboard that refuses.
  const copy = (text: string) => Promise.resolve(copied ? (copied.push(text), true) : false)
  const state = createCatalogState(request, toasts, newId, copy)
  return { state, calls, toasts }
}

// https://github.com/spy4x/seed/issues/2732
it(`retries a lost item create with the same id and gives the next draft a fresh id`, async () => {
  const ids = [NEW, ID]
  const sent: string[] = []
  const { state } = build(
    {
      [`POST /api/admin/catalog/items`]: (body) => {
        sent.push(body)
        return sent.length === 1
          ? fail(0, `Network error`)
          : ok({ item: { ...ITEM, id: JSON.parse(body).id, version: 1 } })
      },
    },
    [],
    () => ids.shift()!,
  )
  await state.openItem(null)
  const draft = { ...state.itemEditor.value.value, slug: `ao`, price: 1, name: { vi: `Áo` } }
  state.editItem(draft)
  expect(await state.saveItem()).toBeNull()
  expect(await state.saveItem()).toBe(NEW)
  expect(sent[1]).toBe(sent[0])

  await state.openItem(null)
  state.editItem({ ...draft, slug: `quan` })
  await state.saveItem()
  expect(JSON.parse(sent[2]).id).toBe(ID)
})

it(`retries a lost category create with the same id and gives the next draft a fresh id`, async () => {
  const ids = [NEW, ID]
  const sent: string[] = []
  const { state } = build(
    {
      [`POST /api/admin/catalog/categories`]: (body) => {
        sent.push(body)
        return sent.length === 1 ? fail(0, `Network error`) : ok({})
      },
    },
    [],
    () => ids.shift()!,
  )
  await state.load()
  state.openCategory(null)
  const draft = { name: { vi: `Áo` }, slug: `ao`, slugEdited: true }
  state.editCategory(draft)
  expect(await state.saveCategory()).toBe(false)
  expect(await state.saveCategory()).toBe(true)
  expect(JSON.parse(sent[0]).id).toBe(NEW)
  expect(sent[1]).toBe(sent[0])

  state.openCategory(null)
  state.editCategory({ ...draft, slug: `quan` })
  await state.saveCategory()
  expect(JSON.parse(sent[2]).id).toBe(ID)
})

for (const result of [ok({}), fail(422, `Address taken`)]) {
  it(`leaves a new category draft alone when the previous save answers ${result.status}`, async () => {
    const late = Promise.withResolvers<AdminApiResult<unknown>>()
    const { state } = build({ [`POST /api/admin/catalog/categories`]: () => late.promise })
    await state.load()
    state.openCategory(null)
    state.editCategory({ name: { vi: `Áo` }, slug: `ao`, slugEdited: true })
    const saving = state.saveCategory()
    state.openCategory(null)
    state.editCategory({ name: { vi: `Quần` }, slug: `quan`, slugEdited: true })
    late.resolve(result)
    expect(await saving).toBe(false)
    expect(state.categoryEditor.value.value.slug).toBe(`quan`)
    expect(state.categoryEditor.value.errors).toEqual({})
  })
}

it(`updates an existing category at its own address with its saved version`, async () => {
  const category = {
    id: ID,
    name: { vi: `Áo` },
    slug: `ao`,
    position: 0,
    itemCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
    version: 2,
  }
  const { state, calls } = build({
    [`GET /api/admin/catalog`]: () => ok({ ...CATALOG, categories: [category] }),
  })
  await state.load()
  state.openCategory(ID)
  state.editCategory({ ...state.categoryEditor.value.value, slug: `ao-moi` })
  expect(await state.saveCategory()).toBe(true)
  expect(calls).toContain(
    `POST /api/admin/catalog/categories/${ID} {"name":{"vi":"Áo"},"slug":"ao-moi","version":2}`,
  )
})

it(`refuses an item without a name in the default language before it asks the API`, async () => {
  const { state, calls } = build()
  await state.openItem(null)
  state.editItem({ ...state.itemEditor.value.value, slug: `x`, price: 100, name: { en: `Tee` } })
  calls.length = 0

  expect(await state.saveItem()).toBeNull()
  expect(Object.keys(state.itemEditor.value.errors)).toEqual([`name:vi`])
  expect(calls).toEqual([])
})

it(`saves an item at the version it read, with nothing left unsaved`, async () => {
  const { state, calls } = build()
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })
  expect(state.itemUnsaved()).toBe(true)
  calls.length = 0

  expect(await state.saveItem()).toBe(ID)
  expect(calls[0]).toMatch(new RegExp(`^POST /api/admin/catalog/items/${ID} .*"price":300000`))
  expect(calls[0]).toContain(`"version":2`)
  expect(state.itemEditor.value.item?.version).toBe(3)
  expect(state.itemUnsaved()).toBe(false)
})

it(`leaves the item opened while a save was out alone when that save answers`, async () => {
  let answer = (_: AdminApiResult<unknown>) => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => answer = resolve)
  const { state } = build({ [`POST /api/admin/catalog/items/${ID}`]: () => late })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })

  const saving = state.saveItem()
  await state.openItem(null)
  const opened = state.itemEditor.value
  answer(ok({ item: { ...ITEM, version: 3 } }))

  expect(await saving).toBeNull()
  expect(state.itemEditor.value).toEqual(opened)
})

it(`sends no one to a new item whose save answers after another item opened`, async () => {
  let answer = (_: AdminApiResult<unknown>) => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => answer = resolve)
  const { state } = build({ [`POST /api/admin/catalog/items`]: () => late })
  await state.openItem(null)
  state.editItem({ ...state.itemEditor.value.value, slug: `ao`, price: 1, name: { vi: `Áo` } })

  const saving = state.saveItem()
  await state.openItem(ID)
  const opened = state.itemEditor.value
  answer(ok({ item: { ...ITEM, id: NEW, version: 1 } }))

  expect(await saving).toBeNull()
  expect(state.itemEditor.value).toEqual(opened)
  expect(state.itemEditor.value.item?.id).toBe(ID)
})

it(`leaves a second new item, saving too, alone when the first one's save answers`, async () => {
  let answer = (_: AdminApiResult<unknown>) => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => answer = resolve)
  // The second save never answers, so only the first one's answer can touch the editor.
  const answers = [late, new Promise<AdminApiResult<unknown>>(() => {})]
  const { state } = build({ [`POST /api/admin/catalog/items`]: () => answers.shift()! })
  await state.openItem(null)
  state.editItem({ ...state.itemEditor.value.value, slug: `ao`, price: 1, name: { vi: `Áo` } })

  const saving = state.saveItem()
  await state.openItem(null)
  state.editItem({ ...state.itemEditor.value.value, slug: `quan`, price: 2, name: { vi: `Quần` } })
  void state.saveItem()
  const opened = state.itemEditor.value
  expect(opened.saving).toBe(true)
  answer(ok({ item: { ...ITEM, id: NEW, version: 1 } }))

  expect(await saving).toBeNull()
  expect(state.itemEditor.value).toEqual(opened)
})

it(`leaves the same item opened afresh alone when an earlier save is refused`, async () => {
  let answer = (_: AdminApiResult<unknown>) => {}
  const late = new Promise<AdminApiResult<unknown>>((resolve) => answer = resolve)
  const { state } = build({ [`POST /api/admin/catalog/items/${ID}`]: () => late })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })

  const saving = state.saveItem()
  await state.openItem(ID)
  const opened = state.itemEditor.value
  answer(fail(409, `Changed meanwhile.`))

  expect(await saving).toBeNull()
  expect(state.itemEditor.value).toEqual(opened)
})

it(`shows the API's refusal on the field it names`, async () => {
  const { state } = build({
    [`POST /api/admin/catalog/items`]: () => fail(409, `This address is taken.`, { field: `slug` }),
  })
  await state.openItem(null)
  state.editItem({ ...state.itemEditor.value.value, slug: `ao`, price: 1, name: { vi: `Áo` } })

  expect(await state.saveItem()).toBeNull()
  expect(state.itemEditor.value.errors).toEqual({ slug: `This address is taken.` })
})

const ITEM_PATH = `/api/admin/catalog/items/${ID}`
const PUBLISHED: CatalogItem = { ...ITEM, status: `published`, publishedAt: NOW, categoryId: NEW }
const HIDDEN = { ...PUBLISHED, status: `hidden`, version: 3 }

it(`keeps the draft's version through a photo refresh so a conflicting save is refused`, async () => {
  const photos: CatalogItem[`photos`] = [{ id: NEW, colourId: null, alt: {}, state: `ready` }]
  let item = ITEM
  const { state, calls } = build({
    [`GET ${ITEM_PATH}`]: () => ok({ item }),
    [`POST ${ITEM_PATH}`]: (body) =>
      JSON.parse(body).version === item.version ? ok({ item }) : fail(409, `Changed elsewhere`),
  })
  await state.openItem(ID)
  item = { ...ITEM, price: 500_000, version: 3, photos }
  const reading = state.readItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })
  await reading
  expect(state.itemEditor.value.item?.photos).toEqual(photos)
  expect(await state.saveItem()).toBeNull()
  expect(calls.at(-1)).toContain(`"price":300000`)
  expect(calls.at(-1)).toContain(`"version":2`)
  expect(state.itemEditor.value.item?.price).toBe(250_000)
  expect(state.itemEditor.value.value.price).toBe(300_000)
  expect(state.itemEditor.value.errors.form).toBe(`Changed elsewhere`)
  expect(state.itemUnsaved()).toBe(true)
})

it(`keeps edits through a refresh while a save is awaiting refusal`, async () => {
  const save = Promise.withResolvers<AdminApiResult<unknown>>()
  let item = ITEM
  const { state } = build({
    [`GET ${ITEM_PATH}`]: () => ok({ item }),
    [`POST ${ITEM_PATH}`]: () => save.promise,
  })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })
  const saving = state.saveItem()
  item = { ...ITEM, price: 500_000, version: 3 }
  await state.readItem(ID)
  save.resolve(fail(409, `Changed elsewhere`))
  expect(await saving).toBeNull()
  expect(state.itemEditor.value.value.price).toBe(300_000)
  expect(state.itemEditor.value.item?.version).toBe(2)
})

it(`refreshes clean fields and hides at the refreshed version`, async () => {
  let item = PUBLISHED
  const { state, calls } = build({
    [`GET ${ITEM_PATH}`]: () => ok({ item }),
    [`POST ${ITEM_PATH}/status`]: () => ok({ item: { ...item, status: `hidden`, version: 4 } }),
  })
  await state.openItem(ID)
  item = { ...PUBLISHED, version: 3, price: 500_000 }
  await state.readItem(ID)
  expect(state.itemEditor.value.value.price).toBe(500_000)
  expect(await state.hide()).toBe(true)
  expect(calls).toContain(`POST ${ITEM_PATH}/status {"version":3,"status":"hidden"}`)
  expect(state.itemEditor.value.item?.version).toBe(4)
  expect(state.itemUnsaved()).toBe(false)
})

it(`keeps a draft on a failed refresh and ignores a late read for another item`, async () => {
  let result: AdminApiResult<unknown> = ok({ item: ITEM })
  const { state } = build({ [`GET ${ITEM_PATH}`]: () => result })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 300_000 })
  result = fail(503, `Unavailable`)
  await state.readItem(ID)
  expect(state.itemEditor.value.errors.form).toBe(`Unavailable`)
  expect(state.itemEditor.value.value.price).toBe(300_000)
  expect(state.itemEditor.value.item?.version).toBe(2)
  result = ok({ item: ITEM })
  const reading = state.readItem(ID)
  await state.openItem(null)
  await reading
  expect(state.itemEditor.value.item).toBeNull()
})

it(`hides without sending the draft and saves it later at the hidden version`, async () => {
  const { state, calls } = build({
    [`GET ${ITEM_PATH}`]: () => ok({ item: PUBLISHED }),
    [`POST ${ITEM_PATH}/status`]: () => ok({ item: HIDDEN }),
  })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 400_000 })
  expect(await state.hide()).toBe(true)
  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([
    `POST ${ITEM_PATH}/status {"version":2,"status":"hidden"}`,
  ])
  expect(state.itemEditor.value.item?.status).toBe(`hidden`)
  expect(state.itemEditor.value.value.price).toBe(400_000)
  expect(state.itemUnsaved()).toBe(true)
  expect(await state.saveItem()).toBe(ID)
  const write = calls.find((call) => call.startsWith(`POST ${ITEM_PATH} `))
  expect(write).toContain(`"version":3`)
  expect(write).toContain(`"price":400000`)
})

it(`refuses a second hide and keeps the draft when the first is refused`, async () => {
  const { state, calls } = build({
    [`GET ${ITEM_PATH}`]: () => ok({ item: PUBLISHED }),
    [`POST ${ITEM_PATH}/status`]: () => fail(409, `Changed`),
  })
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 400_000 })
  calls.length = 0
  expect(await Promise.all([state.hide(), state.hide()])).toEqual([false, false])
  expect(calls).toHaveLength(1)
  expect(state.itemEditor.value.errors.form).toBe(`Changed`)
  expect(state.itemEditor.value.item?.version).toBe(2)
  expect(state.itemEditor.value.value.price).toBe(400_000)
  expect(state.itemUnsaved()).toBe(true)
})

for (const result of [ok({ item: HIDDEN }), fail(409, `Changed`)]) {
  it(`leaves a reopened draft alone when hide returns ${result.status}`, async () => {
    const hide = Promise.withResolvers<AdminApiResult<unknown>>()
    const { state, calls } = build({
      [`GET ${ITEM_PATH}`]: () => ok({ item: PUBLISHED }),
      [`POST ${ITEM_PATH}/status`]: () => hide.promise,
    })
    await state.openItem(ID)
    const hiding = state.hide()
    await state.openItem(ID)
    state.editItem({ ...state.itemEditor.value.value, price: 400_000 })
    calls.length = 0
    hide.resolve(result)
    await hiding
    expect(state.itemEditor.value.item?.version).toBe(2)
    expect(state.itemEditor.value.value.price).toBe(400_000)
    expect(state.itemEditor.value.errors).toEqual({})
    expect(calls).toEqual(result.ok ? [`GET /api/admin/catalog`] : [])
  })
}

it(`saves unsaved changes before it publishes`, async () => {
  const { state, calls } = build()
  await state.openItem(ID)
  state.editItem({ ...state.itemEditor.value.value, price: 1 })
  calls.length = 0

  expect(await state.publish()).toBe(true)
  const writes = calls.filter((call) => call.startsWith(`POST`))
  expect(writes.map((call) => call.split(` `).slice(0, 2).join(` `))).toEqual([
    `POST /api/admin/catalog/items/${ID}`,
    `POST /api/admin/catalog/items/${ID}/status`,
  ])
  expect(writes[1]).toContain(`"version":3,"status":"published"`)
})

it(`uploads each photo with its own type, and refuses a file it does not take in words`, async () => {
  const { state, calls } = build()
  await state.openItem(ID)
  calls.length = 0
  const photo = new File([new Uint8Array([1])], `IMG_1.HEIC`, { type: `` })
  const text = new File([`hi`], `notes.txt`, { type: `text/plain` })

  await state.upload([photo, text])
  expect(calls.filter((call) => call.startsWith(`POST`))).toEqual([
    `POST /api/admin/catalog/items/${ID}/photos image/heic`,
  ])
  expect(state.itemEditor.value.photos).toEqual({
    uploading: 0,
    busy: false,
    error: `notes.txt is not a JPEG, PNG, WebP or HEIC photo.`,
  })
})

it(`reads an item with a photo being prepared again, but not forever`, async () => {
  const preparing = { ...ITEM, photos: [{ id: NEW, colourId: null, alt: {}, state: `preparing` }] }
  const { state, calls } = build({
    [`GET /api/admin/catalog/items/${ID}`]: () => ok({ item: preparing }),
  })
  await state.openItem(ID)
  calls.length = 0
  let reads = 0
  while (await state.readWhilePreparing()) reads++
  expect(reads).toBe(CATALOG_PREPARING_READS)
  expect(calls).toHaveLength(CATALOG_PREPARING_READS)
})

it(`keeps reading past a minute while photos keep becoming ready`, async () => {
  const photo = (id: string, ready: boolean) =>
    ({ id, colourId: null, alt: {}, state: ready ? `ready` : `preparing` }) as const
  const ids = Array.from({ length: 4 }, (_, i) => `0195f0b4-3c1e-7a00-8000-00000000010${i}`)
  let read = 0
  const { state, calls } = build({
    // One more photo is ready every 20 reads: the batch takes longer than a minute.
    [`GET /api/admin/catalog/items/${ID}`]: () => {
      const ready = Math.floor(read++ / 20)
      return ok({ item: { ...ITEM, photos: ids.map((id, i) => photo(id, i < ready)) } })
    },
  })
  await state.openItem(ID)
  calls.length = 0
  let reads = 0
  while (await state.readWhilePreparing()) reads++

  // The last photo is ready on the 80th read again, well past the 30 a minute allows.
  expect(state.itemEditor.value.item!.photos.every((one) => one.state === `ready`)).toBe(true)
  expect(reads).toBe(80)
})

it(`makes a photo the cover by sending it first in the order`, async () => {
  const photos = [`a`, `b`, `c`].map((id) => ({ id, colourId: null, alt: {}, state: `ready` }))
  const { state, calls } = build({
    [`GET /api/admin/catalog/items/${ID}`]: () => ok({ item: { ...ITEM, photos } }),
  })
  await state.openItem(ID)
  calls.length = 0

  expect(await state.movePhoto(2, 0)).toBe(true)
  expect(calls[0]).toBe(`POST /api/admin/catalog/items/${ID}/photos/order {"ids":["c","a","b"]}`)
})

const SOURCE = `0195f0b4-3c1e-7a00-8000-0000000000e1`
const LINK = `https://shop.example/s/AbCdEfGh_-1`

it(`copies an item's link for a source and keeps it in its row`, async () => {
  const copied: string[] = []
  const { state, calls } = build({
    [`POST /api/admin/catalog/items/${ID}/links`]: () =>
      ok({ link: { sourceId: SOURCE, url: LINK, createdAt: NOW } }),
  }, copied)
  await state.openItem(ID)
  calls.length = 0
  expect(await state.copyLink(SOURCE)).toBe(true)
  expect(calls).toEqual([`POST /api/admin/catalog/items/${ID}/links {"sourceId":"${SOURCE}"}`])
  expect(copied).toEqual([LINK])
  expect(state.itemEditor.value.links).toEqual({ [SOURCE]: LINK })
  expect(state.itemEditor.value.copying).toBeNull()
})

it(`reads the open item's share-link numbers, and calls them unavailable when our API fails`, async () => {
  const numbers = { state: `ready`, views: 12, orderClicks: 2, sources: [] }
  let answer: AdminApiResult<unknown> = ok(numbers)
  const { state, calls } = build({
    [`GET /api/admin/website-stats/items/${ID}`]: () => answer,
  })
  await state.openItem(ID)
  expect(state.itemEditor.value.stats).toBe(`loading`)
  await state.readItemStats(ID)
  expect(calls.at(-1)).toBe(`GET /api/admin/website-stats/items/${ID}`)
  expect(state.itemEditor.value.stats).toEqual(numbers)
  answer = fail(500, `Something went wrong`)
  await state.readItemStats(ID)
  expect(state.itemEditor.value.stats).toEqual({ state: `failed` })
  // An answer for an item no longer open is dropped.
  await state.openItem(null)
  answer = ok(numbers)
  await state.readItemStats(ID)
  expect(state.itemEditor.value.stats).toBe(`loading`)
})

it(`shows the link in its row when the clipboard refuses it`, async () => {
  const { state, toasts } = build({
    [`POST /api/admin/catalog/items/${ID}/links`]: () =>
      ok({ link: { sourceId: SOURCE, url: LINK, createdAt: NOW } }),
  }, null)
  await state.openItem(ID)
  expect(await state.copyLink(SOURCE)).toBe(false)
  expect(state.itemEditor.value.links).toEqual({ [SOURCE]: LINK })
  expect(toasts.list.value.at(-1)?.title).toBe(`Couldn't copy the link`)
})

it(`asks for one link at a time, and says why one was refused`, async () => {
  const { state, calls, toasts } = build({
    [`POST /api/admin/catalog/items/${ID}/links`]: () => fail(409, `Set MPA_DOMAIN and deploy.`),
  })
  await state.openItem(ID)
  calls.length = 0
  const [first, second] = await Promise.all([state.copyLink(SOURCE), state.copyLink(SOURCE)])
  expect([first, second]).toEqual([false, false])
  expect(calls).toHaveLength(1)
  expect(toasts.list.value.at(-1)?.body).toBe(`Set MPA_DOMAIN and deploy.`)
  expect(state.itemEditor.value.copying).toBeNull()
})

it(`reads an item's links with the item`, async () => {
  const { state } = build({
    [`GET /api/admin/catalog/items/${ID}`]: () =>
      ok({ item: ITEM, links: [{ sourceId: SOURCE, url: LINK, createdAt: NOW }] }),
  })
  await state.openItem(ID)
  expect(state.itemEditor.value.links).toEqual({ [SOURCE]: LINK })
})

const POSTS = `POST /api/admin/catalog/items/${ID}/posts`
const OTHER = `0195f0b4-3c1e-7a00-8000-0000000000e2`

it(`writes a post for a source, keeps its text and sends only the source`, async () => {
  const { state, calls } = build({ [POSTS]: () => ok({ text: `Áo thun mới về!` }) })
  await state.openItem(ID)
  calls.length = 0
  expect(await state.writePost(SOURCE)).toBe(true)
  expect(calls).toEqual([`${POSTS} {"sourceId":"${SOURCE}"}`])
  expect(state.itemEditor.value.texts).toEqual({ [SOURCE]: `Áo thun mới về!` })
  expect(state.itemEditor.value.writing).toBeNull()
})

it(`explains the 30-day limit and keeps the earlier text without announcing success`, async () => {
  let answer: AdminApiResult<unknown> = ok({ text: `First` })
  const { state, toasts } = build({ [POSTS]: () => answer })
  await state.openItem(ID)
  await state.writePost(SOURCE)
  const limit = translatedError(adminText(), {
    status: 429,
    code: `conflict`,
    reason: `AI_BUDGET_SPENT`,
    message: `Raise CATALOG_AI_MONTHLY_TOKENS or wait.`,
  })
  answer = fail(429, limit.message)
  expect(await state.writePost(SOURCE)).toBe(false)
  const toast = toasts.list.value.at(-1)
  expect(toast?.title).toBe(`The post wasn't written`)
  const message = `The catalog has reached its 30-day limit for writing posts. Try again later.`
  expect(toast?.body).toBe(message)
  expect(state.itemEditor.value.postReady).toBeNull()
  expect(state.itemEditor.value.texts).toEqual({ [SOURCE]: `First` })
  expect(state.itemEditor.value.writing).toBeNull()
})

it(`says the model failed with the refusal's own text`, async () => {
  const { state, toasts } = build({ [POSTS]: () => fail(502, `The model did not write the post.`) })
  await state.openItem(ID)
  expect(await state.writePost(SOURCE)).toBe(false)
  expect(toasts.list.value.at(-1)?.body).toBe(`The model did not write the post.`)
  expect(state.itemEditor.value.texts).toEqual({})
})

it(`writes one post at a time and replaces a source's text when it is written again`, async () => {
  const texts = [`One`, `One`, `Two`]
  const { state, calls } = build({ [POSTS]: () => ok({ text: texts.shift() }) })
  await state.openItem(ID)
  calls.length = 0
  const [first, second] = await Promise.all([state.writePost(SOURCE), state.writePost(OTHER)])
  expect([first, second]).toEqual([true, false])
  expect(calls).toHaveLength(1)
  const retry = state.writePost(SOURCE)
  expect(state.itemEditor.value.postReady).toBeNull()
  await retry
  expect(state.itemEditor.value.postReady).toBe(SOURCE)
  await state.writePost(SOURCE)
  expect(state.itemEditor.value.texts).toEqual({ [SOURCE]: `Two` })
})

it(`drops the written texts when another item opens, and writes while a link is copied`, async () => {
  const { state } = build({
    [POSTS]: () => ok({ text: `One` }),
    [`POST /api/admin/catalog/items/${ID}/links`]: () =>
      ok({ link: { sourceId: SOURCE, url: LINK, createdAt: NOW } }),
  })
  await state.openItem(ID)
  await Promise.all([state.writePost(SOURCE), state.copyLink(OTHER)])
  expect(state.itemEditor.value.texts).toEqual({ [SOURCE]: `One` })
  expect(state.itemEditor.value.links).toEqual({ [OTHER]: LINK })
  await state.openItem(null)
  expect(state.itemEditor.value.texts).toEqual({})
})

it(`copies a written text, and says so when the clipboard refuses`, async () => {
  const copied: string[] = []
  const written = build({ [POSTS]: () => ok({ text: `Hello` }) }, copied)
  await written.state.openItem(ID)
  await written.state.writePost(SOURCE)
  expect(await written.state.copyPost(SOURCE)).toBe(true)
  expect(copied).toEqual([`Hello`])
  expect(written.toasts.list.value.at(-1)?.body).toBe(`Text copied`)

  const refused = build({ [POSTS]: () => ok({ text: `Hello` }) }, null)
  await refused.state.openItem(ID)
  await refused.state.writePost(SOURCE)
  expect(await refused.state.copyPost(SOURCE)).toBe(false)
  expect(refused.toasts.list.value.at(-1)?.title).toBe(`Couldn't copy the text`)
})

it(`adds a source with a client-made id after checking it, and names a refused field`, async () => {
  const { state, calls } = build()
  await state.load()
  state.openSource(null)
  state.editSource({ name: `Zalo group A`, slug: `Zalo A`, slugEdited: true, tone: `` })
  calls.length = 0
  expect(await state.saveSource()).toBe(false)
  expect(calls).toEqual([])
  expect(Object.keys(state.sourceEditor.value.errors)).toEqual([`slug`])

  state.editSource({ name: `Zalo group A`, slug: `zalo-a`, slugEdited: true, tone: `` })
  expect(await state.saveSource()).toBe(true)
  expect(calls[0]).toBe(
    `POST /api/admin/catalog/sources {"id":"${NEW}","name":"Zalo group A","slug":"zalo-a","tone":""}`,
  )
})

it(`loads a source's tone into its editor, sends it on save, and shows a refused tone under it`, async () => {
  const source = {
    id: SOURCE,
    name: `Zalo group A`,
    slug: `zalo-a`,
    tone: `Casual, emoji ok`,
    version: 2,
    linkCount: 0,
  }
  let answer: AdminApiResult<unknown> = fail(422, `Keep the tone note to 1000 characters.`, {
    field: `tone`,
  })
  const { state, calls } = build({
    [`GET /api/admin/catalog`]: () => ok({ ...CATALOG, sources: [source] }),
    [`POST /api/admin/catalog/sources/${SOURCE}`]: () => answer,
  })
  await state.load()
  state.openSource(SOURCE)
  expect(state.sourceEditor.value.value.tone).toBe(`Casual, emoji ok`)
  expect(state.sourceUnsaved()).toBe(false)
  state.editSource({ ...state.sourceEditor.value.value, tone: `Formal` })
  expect(state.sourceUnsaved()).toBe(true)
  calls.length = 0
  expect(await state.saveSource()).toBe(false)
  expect(calls[0]).toBe(
    `POST /api/admin/catalog/sources/${SOURCE} {"name":"Zalo group A","slug":"zalo-a","tone":"Formal","version":2}`,
  )
  expect(state.sourceEditor.value.errors).toEqual({
    tone: `Keep the tone note to 1000 characters.`,
  })
  answer = ok({ source })
  state.editSource({ ...state.sourceEditor.value.value, tone: `` })
  expect(await state.saveSource()).toBe(true)
  expect(calls.filter((call) => call.startsWith(`POST`)).at(-1)).toContain(`"tone":""`)
})

it(`retries a new source with the id of its lost first try, and a new editor draws a new id`, async () => {
  let drawn = 0
  let lost = true
  const { state, calls } = build(
    {
      [`POST /api/admin/catalog/sources`]: () =>
        lost ? fail(0, `Network error`) : ok({ source: {} }),
    },
    [],
    () => `0195f0b4-3c1e-7a00-8000-00000000020${drawn++}`,
  )
  await state.load()
  state.openSource(null)
  state.editSource({ name: `Zalo group A`, slug: `zalo-a`, slugEdited: true, tone: `` })
  calls.length = 0
  expect(await state.saveSource()).toBe(false)
  lost = false
  expect(await state.saveSource()).toBe(true)
  const sent = calls.filter((call) => call.startsWith(`POST`))
  expect(sent).toEqual([
    `POST /api/admin/catalog/sources {"id":"0195f0b4-3c1e-7a00-8000-000000000200","name":"Zalo group A","slug":"zalo-a","tone":""}`,
    `POST /api/admin/catalog/sources {"id":"0195f0b4-3c1e-7a00-8000-000000000200","name":"Zalo group A","slug":"zalo-a","tone":""}`,
  ])

  state.openSource(null)
  state.editSource({ name: `Zalo group B`, slug: `zalo-b`, slugEdited: true, tone: `` })
  calls.length = 0
  expect(await state.saveSource()).toBe(true)
  expect(calls[0]).toContain(`"id":"0195f0b4-3c1e-7a00-8000-000000000201"`)
})

it(`says a refusal of its own checks in the operator's language, under the field`, async () => {
  const { state, calls } = build()
  try {
    expect(await languages.use(`ru`)).toBe(true)
    await state.openItem(null)
    const size = {
      id: `s1`,
      label: `M`,
      heightMin: `160`,
      heightMax: ``,
      weightMin: ``,
      weightMax: ``,
    }
    state.editItem({
      ...state.itemEditor.value.value,
      slug: `ao`,
      price: 1,
      name: { vi: `Áo` },
      sizes: [size],
    })
    expect(await state.saveItem()).toBeNull()
    expect(state.itemEditor.value.errors).toEqual({
      "size:s1": `Укажите рост и «от», и «до» — или оставьте оба поля пустыми.`,
    })

    await state.load()
    state.openSource(null)
    state.editSource({ name: `Zalo`, slug: `Zalo A`, slugEdited: true, tone: `` })
    calls.length = 0
    expect(await state.saveSource()).toBe(false)
    expect(state.sourceEditor.value.errors).toEqual({
      slug: `Только строчные латинские буквы, цифры и дефисы.`,
    })
    expect(calls).toEqual([])
  } finally {
    await languages.use(`en`)
  }
})

it(`shares an initial catalog read and skips the item left before it finishes`, async () => {
  const { state, calls } = build()
  await Promise.all([state.openItem(ID), state.openItem(null)])
  expect(calls).toEqual([`GET /api/admin/catalog`])
})

it(`ignores a failed read from an earlier visit to the same item`, async () => {
  const old = Promise.withResolvers<AdminApiResult<unknown>>()
  let first = true
  const { state } = build({ [`GET ${ITEM_PATH}`]: () => first ? old.promise : ok({ item: ITEM }) })
  await state.load()
  const reading = state.openItem(ID)
  first = false
  await state.openItem(ID)
  old.resolve(fail(404, `Missing`))
  await reading
  expect(state.itemEditor.value.notFound).toBe(false)
})
