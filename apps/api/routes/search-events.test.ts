import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { SearchEvent } from "@domain/search-insights"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { apiError } from "../_testing/api-error.ts"
import { createSearchEventsRoute } from "./search-events.ts"

const SAME_ORIGIN = {
  "content-type": "application/json",
  cookie: "sessionIdToken=1:token",
  origin: "http://local",
  "sec-fetch-site": "same-origin",
}

interface Options {
  signedIn?: boolean
  on?: boolean
  allow?: boolean
}

function buildApp({ signedIn = true, on = true, allow = true }: Options = {}) {
  const recorded: { query: string; event: SearchEvent }[] = []
  const allowed: number[] = []
  const app = new Hono<APIContext>()
  app.use("*", async (c, next) => {
    c.set("requestId", "req-search-1")
    c.set("auth", signedIn ? buildAuthData({ user: { id: 7 } }) : null)
    await next()
  })
  app.route(
    "/search-events",
    createSearchEventsRoute({
      on,
      record: (query, event) => Promise.resolve(void recorded.push({ query, event })),
      allow: (userId) => Promise.resolve(allowed.push(userId) > 0 && allow),
      expectedOrigin: "http://local",
    }),
  )
  const send = (body: unknown, headers: Record<string, string> = SAME_ORIGIN) =>
    app.request("/search-events", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  return { send, recorded, allowed }
}

describe("POST /search-events", () => {
  it("counts a valid event under its folded query and answers 204", async () => {
    const { send, recorded, allowed } = buildApp()

    const response = await send({ query: `  Café  Menu `, results: 4, chosenPosition: 5 })

    expect(response.status).toBe(204)
    expect(recorded).toEqual([{
      query: `cafe menu`,
      event: { query: `  Café  Menu `, results: 4, chosenPosition: 5 },
    }])
    expect(allowed).toEqual([7])
  })

  it("answers 401 to a signed-out request and counts nothing", async () => {
    const { send, recorded } = buildApp({ signedIn: false })

    const response = await send({ query: `invoice`, results: 1 })

    expect(response.status).toBe(401)
    expect((await apiError(response)).code).toBe(`unauthorized`)
    expect(recorded).toEqual([])
  })

  it("answers 403 to a request from another origin and counts nothing", async () => {
    const { send, recorded } = buildApp()

    const response = await send({ query: `invoice`, results: 1 }, {
      ...SAME_ORIGIN,
      origin: "http://evil",
      "sec-fetch-site": "cross-site",
    })

    expect(response.status).toBe(403)
    expect(recorded).toEqual([])
  })

  it("answers 404 when the switch is off", async () => {
    const { send, recorded } = buildApp({ on: false })

    const response = await send({ query: `invoice`, results: 1 })

    expect(response.status).toBe(404)
    expect(recorded).toEqual([])
  })

  it("answers 400 in the API's error shape to a body that is not an event", async () => {
    const { send, recorded } = buildApp()

    for (const body of [{ query: `invoice` }, { query: `a`.repeat(257), results: 0 }, `{nope`]) {
      const response = await send(body)
      expect(response.status).toBe(400)
      expect((await apiError(response)).code).toBe(`bad_request`)
    }
    const notJson = await send({ query: `invoice`, results: 1 }, {
      ...SAME_ORIGIN,
      "content-type": "text/plain",
    })
    expect(notJson.status).toBe(400)
    expect(recorded).toEqual([])
  })

  for (
    const query of [`ab`, `   `, `ann@example.com`, `+1 (555) 010-2030`, `ticket 1234567`]
  ) {
    it(`answers 204 and counts nothing for the query ${JSON.stringify(query)}`, async () => {
      const { send, recorded } = buildApp()

      const response = await send({ query, results: 0 })

      expect(response.status).toBe(204)
      expect(recorded).toEqual([])
    })
  }

  it("answers 204 and counts nothing once the person is over the budget", async () => {
    const { send, recorded } = buildApp({ allow: false })

    const response = await send({ query: `invoice`, results: 1 })

    expect(response.status).toBe(204)
    expect(recorded).toEqual([])
  })
})
