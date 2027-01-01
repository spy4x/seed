import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { createPublicTestimonialsRoute } from "./testimonials.ts"
import { PICTURE_NOT_FOUND } from "./pictures.ts"

const noPictures = {
  picture: () => Promise.resolve(null),
  readFile: () => Promise.resolve(null),
}

describe(`public testimonials`, () => {
  it(`returns only the public fields in order, including anonymous and duplicate quotes`, async () => {
    const named = {
      message: `Thanks!`,
      quoteName: `Alex`,
      quotePictureId: `01a2b0ee-eb5d-738a-8852-6f50ec202abd`,
    }
    const anonymous = { message: `Easy to use`, quoteName: null, quotePictureId: null }
    const row = { ...named, email: `private@example.org`, reply: `Private` }
    const app = createPublicTestimonialsRoute(
      () => Promise.resolve([row, anonymous, row]),
      (_, next) => next(),
      noPictures,
    )
    const response = await app.request(`/`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(response.headers.get(`content-type`)).toContain(`application/json`)
    expect(await response.json()).toEqual([named, anonymous, named])
  })

  it(`forbids caching even when no quotes qualify`, async () => {
    const app = createPublicTestimonialsRoute(
      () => Promise.resolve([]),
      (_, next) => next(),
      noPictures,
    )
    const response = await app.request(`/`)

    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual([])
  })

  it(`drops a withdrawn quote on the next request`, async () => {
    const quote = { message: `Helpful`, quoteName: null, quotePictureId: null }
    let approved = true
    const app = createPublicTestimonialsRoute(
      () => Promise.resolve(approved ? [quote] : []),
      (_, next) => next(),
      noPictures,
    )

    expect(await (await app.request(`/`)).json()).toEqual([quote])
    approved = false
    expect(await (await app.request(`/`)).json()).toEqual([])
  })

  it(`rejects requests over the limit before reading feedback`, async () => {
    let reads = 0
    const app = createPublicTestimonialsRoute(
      () => {
        reads++
        return Promise.resolve([])
      },
      (c) => Promise.resolve(c.body(null, 429)),
      noPictures,
    )

    expect((await app.request(`/`)).status).toBe(429)
    expect(reads).toBe(0)
  })

  it(`passes read failures to the error handler`, async () => {
    const failure = new Error(`Read failed`)
    const app = createPublicTestimonialsRoute(
      () => Promise.reject(failure),
      (_, next) => next(),
      noPictures,
    )
    app.onError((error, c) => c.body(null, error === failure ? 503 : 500))

    expect((await app.request(`/`)).status).toBe(503)
  })
})

const SHOWN = `01a2b0ee-eb5d-738a-8852-6f50ec202abd`
const OTHER = `01a2b0ee-eb5d-738a-8852-6f50ec202abe`
const BYTES = new Uint8Array([82, 73, 70, 70])

/** The route over one quote showing {@link SHOWN}; `calls` records every read, in order. */
function pictureApp(
  options: {
    rows?: () => { message: string; quoteName: string | null; quotePictureId: string | null }[]
    limit?: MiddlewareHandler
    found?: boolean
    bytes?: Uint8Array | null
    failing?: `list` | `picture` | `readFile`
  } = {},
) {
  const {
    rows = () => [{ message: `Hi`, quoteName: null, quotePictureId: SHOWN }],
    limit = (_, next) => next(),
    found = true,
    bytes = BYTES,
    failing,
  } = options
  const calls: string[] = []
  const read = <T>(name: `list` | `picture` | `readFile`, call: string, value: T) => {
    calls.push(call)
    return failing === name ? Promise.reject(new Error(`${name} failed`)) : Promise.resolve(value)
  }
  const app = createPublicTestimonialsRoute(() => read(`list`, `list`, rows()), limit, {
    picture: (id) =>
      read(
        `picture`,
        `picture ${id}`,
        found ? { id, objectKey: `pictures/shown`, contentType: `image/webp` } : null,
      ),
    readFile: (key) => read(`readFile`, `readFile ${key}`, bytes),
  })
  return { app, calls }
}

/** Every refused case answers this and nothing else. */
async function expectNotFound(response: Response) {
  expect(response.status).toBe(404)
  expect(response.headers.get(`cache-control`)).toBe(`no-store`)
  expect((await response.json()).error).toEqual({ code: `not_found`, message: PICTURE_NOT_FOUND })
}

describe(`public testimonial pictures`, () => {
  it(`answers a shown picture's bytes to a visitor with no session, never cached`, async () => {
    const { app, calls } = pictureApp()

    const response = await app.request(`/pictures/${SHOWN}`)

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES)
    expect(Object.fromEntries(response.headers)).toEqual({
      "cache-control": `no-store`,
      "content-security-policy": `sandbox; default-src 'none'`,
      "content-type": `image/webp`,
      "x-content-type-options": `nosniff`,
    })
    expect(calls).toEqual([`list`, `picture ${SHOWN}`, `readFile pictures/shown`])
  })

  it(`accepts the id in upper case`, async () => {
    const { app, calls } = pictureApp()

    const response = await app.request(`/pictures/${SHOWN.toUpperCase()}`)

    expect(response.status).toBe(200)
    expect(calls[1]).toBe(`picture ${SHOWN}`)
  })

  it(`refuses a picture no quote shows, without looking it up`, async () => {
    const lists = [
      undefined,
      () => [],
      () => [{ message: `Hi`, quoteName: null, quotePictureId: null }],
    ]
    for (const rows of lists) {
      const { app, calls } = pictureApp({ rows })

      await expectNotFound(await app.request(`/pictures/${rows ? SHOWN : OTHER}`))
      expect(calls).toEqual([`list`])
    }
  })

  it(`refuses an id that is no UUID without reading anything`, async () => {
    const { app, calls } = pictureApp()

    await expectNotFound(await app.request(`/pictures/shown`))
    expect(calls).toEqual([])
  })

  it(`refuses a shown picture with no row or no stored bytes the same way`, async () => {
    await expectNotFound(await pictureApp({ found: false }).app.request(`/pictures/${SHOWN}`))
    await expectNotFound(await pictureApp({ bytes: null }).app.request(`/pictures/${SHOWN}`))
  })

  it(`stops serving a picture on the first request after its quote leaves the list`, async () => {
    let approved = true
    const { app } = pictureApp({
      rows: () => approved ? [{ message: `Hi`, quoteName: null, quotePictureId: SHOWN }] : [],
    })

    expect((await app.request(`/pictures/${SHOWN}`)).status).toBe(200)
    approved = false
    await expectNotFound(await app.request(`/pictures/${SHOWN}`))
  })

  it(`passes list, lookup and storage failures to the error handler with no bytes`, async () => {
    for (const failing of [`list`, `picture`, `readFile`] as const) {
      const { app } = pictureApp({ failing })
      app.onError((error, c) => c.text(error.message, 503))

      const response = await app.request(`/pictures/${SHOWN}`)

      expect([response.status, await response.text()]).toEqual([503, `${failing} failed`])
    }
  })

  it(`rejects a picture request over the limit before reading anything`, async () => {
    const { app, calls } = pictureApp({ limit: (c) => Promise.resolve(c.body(null, 429)) })

    expect((await app.request(`/pictures/${SHOWN}`)).status).toBe(429)
    expect(calls).toEqual([])
  })
})
