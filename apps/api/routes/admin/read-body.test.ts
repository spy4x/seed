import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type } from "arktype"
import { Hono } from "hono"
import { JSON_BODY_WRONG_TYPE } from "@spy4x/server/http/bounded-body"
import type { APIContext } from "../../_types.ts"
import { createAdminBodyReader } from "./read-body.ts"

const payloadSchema = type({ name: `string` })

class TestBodyError extends Error {
  constructor(message: string) {
    super(message)
  }
}

function makeApp(options?: { maxBytes?: number; tooLargeMessage?: string }) {
  const readBody = createAdminBodyReader({
    maxBytes: options?.maxBytes ?? 64,
    invalid: (message) => new TestBodyError(message),
    tooLargeMessage: options?.tooLargeMessage,
  })
  const app = new Hono<APIContext>()
  app.onError((error, c) => c.json({ message: error.message }, 400))
  app.post(`/test`, async (c) => {
    const body = await readBody(c, payloadSchema)
    return c.json(body)
  })
  return app
}

describe(`createAdminBodyReader`, () => {
  it(`returns the validated value for a valid JSON body`, async () => {
    const app = makeApp()
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ name: `seed` }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ name: `seed` })
  })

  it(`maps a missing or wrong content-type to JSON_BODY_WRONG_TYPE`, async () => {
    const app = makeApp()
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `text/plain` },
      body: JSON.stringify({ name: `seed` }),
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ message: JSON_BODY_WRONG_TYPE })
  })

  it(`maps invalid JSON to the default message`, async () => {
    const app = makeApp()
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: `{not json`,
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ message: `Request body must be JSON` })
  })

  it(`maps an over-limit body to the default message when no tooLargeMessage is given`, async () => {
    const app = makeApp({ maxBytes: 16 })
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ name: `a`.repeat(32) }),
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ message: `Request body must be JSON` })
  })

  it(`maps an over-limit body to tooLargeMessage when provided`, async () => {
    const app = makeApp({ maxBytes: 16, tooLargeMessage: `Too large.` })
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ name: `a`.repeat(32) }),
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ message: `Too large.` })
  })

  it(`maps a schema mismatch to the arktype summary`, async () => {
    const app = makeApp()
    const response = await app.request(`/test`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ name: 123 }),
    })

    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.message).toContain(`name`)
    expect(body.message).toContain(`string`)
  })
})
