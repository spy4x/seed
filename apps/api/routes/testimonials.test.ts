import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createPublicTestimonialsRoute } from "./testimonials.ts"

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
    )
    const response = await app.request(`/`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(response.headers.get(`content-type`)).toContain(`application/json`)
    expect(await response.json()).toEqual([named, anonymous, named])
  })

  it(`forbids caching even when no quotes qualify`, async () => {
    const app = createPublicTestimonialsRoute(() => Promise.resolve([]), (_, next) => next())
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
    )

    expect(await (await app.request(`/`)).json()).toEqual([quote])
    approved = false
    expect(await (await app.request(`/`)).json()).toEqual([])
  })

  it(`rejects requests over the limit before reading feedback`, async () => {
    let reads = 0
    const app = createPublicTestimonialsRoute(() => {
      reads++
      return Promise.resolve([])
    }, (c) => Promise.resolve(c.body(null, 429)))

    expect((await app.request(`/`)).status).toBe(429)
    expect(reads).toBe(0)
  })

  it(`passes read failures to the error handler`, async () => {
    const failure = new Error(`Read failed`)
    const app = createPublicTestimonialsRoute(() => Promise.reject(failure), (_, next) => next())
    app.onError((error, c) => c.body(null, error === failure ? 503 : 500))

    expect((await app.request(`/`)).status).toBe(503)
  })
})
