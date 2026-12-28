import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import type { APIContext } from "../_types.ts"
import { apiError } from "../_testing/api-error.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { slowBody } from "../_testing/slow-bodies.ts"
import { OpenUploads, UPLOADS_MAX } from "./open-uploads.ts"

const BYTES = new TextEncoder().encode(`title,body`)

/** Two upload routes on one limit; the `x-user` header names who sends. */
function app(uploads = new OpenUploads()) {
  const hono = new Hono<APIContext>()
  hono.onError((error, c) => c.text(error.name, 422))
  hono.use(async (c, next) => {
    c.set(`auth`, buildAuthData({ user: { id: Number(c.req.header(`x-user`)) } }))
    await next()
  })
  for (const path of [`/one`, `/two`]) {
    hono.post(path, uploads.limit, async (c) => {
      const body = await readBoundedBody(c.req.raw, {
        maxBytes: 100,
        deadlineMs: uploads.deadlineMs,
      })
      return c.json({ bytes: body.length })
    })
  }
  return async (user: number, body: BodyInit = BYTES, path = `/one`) =>
    await hono.request(path, { method: `POST`, headers: { "x-user": String(user) }, body })
}

describe(`uploads in progress`, () => {
  it(`takes one per person across routes, and refuses the second unread with 429`, async () => {
    const send = app()
    const first = slowBody(BYTES)
    const pending = send(1, first.body)
    await first.read

    const second = slowBody(BYTES)
    const refused = await send(1, second.body, `/two`)
    expect(refused.status).toBe(429)
    expect(refused.headers.get(`retry-after`)).toBe(`1`)
    expect((await apiError(refused)).code).toBe(`rate_limited`)
    expect(second.wasRead()).toBe(false)
    // Somebody else is not held up.
    expect((await send(2)).status).toBe(200)

    first.finish()
    expect((await pending).status).toBe(200)
    expect((await send(1)).status).toBe(200)
  })

  it(`takes four in the process and refuses the fifth person until one ends`, async () => {
    const send = app()
    expect(UPLOADS_MAX).toBe(4)
    const bodies = [1, 2, 3, 4].map((user) => {
      const slow = slowBody(BYTES)
      return { slow, answer: send(user, slow.body) }
    })
    await Promise.all(bodies.map(({ slow }) => slow.read))

    expect((await send(5)).status).toBe(429)
    bodies[0].slow.finish()
    await bodies[0].answer
    expect((await send(5)).status).toBe(200)

    for (const { slow } of bodies) slow.finish()
    await Promise.all(bodies.map(({ answer }) => answer))
  })

  it(`takes the person's next upload after one that broke off`, async () => {
    const send = app()
    const broken = slowBody(BYTES)
    const pending = send(1, broken.body)
    await broken.read
    broken.fail(new Error(`The connection was reset`))
    expect((await pending).status).toBe(422)
    expect((await send(1)).status).toBe(200)
  })

  it(`ends an upload at the deadline and takes the person's next one`, async () => {
    const send = app(new OpenUploads(100))
    const slow = slowBody(BYTES)
    const late = await send(1, slow.body)
    expect(await late.text()).toBe(`BodyReadTimeoutError`)
    expect((await send(1)).status).toBe(200)
  })
})
