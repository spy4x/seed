/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { spy, stub } from "@std/testing/mock"
import { createStagedApi } from "./staged.ts"
import type { PublicBlogReads } from "./routes/blog.ts"

function setup(database = () => Promise.resolve(true)) {
  const comments = spy(() => Promise.resolve([]))
  const get = spy(() => Promise.resolve(null))
  const reads: PublicBlogReads = {
    list: () => Promise.resolve([]),
    get,
    moved: () => Promise.resolve(null),
    topics: () => Promise.resolve([]),
    feed: () => Promise.resolve([]),
    image: () => Promise.resolve(null),
    comments,
    videoThumbnail: () => Promise.resolve(null),
  }
  return { app: createStagedApi(reads, database), get, comments }
}

Deno.test(`staged health checks only the database`, async () => {
  const { app } = setup()
  const response = await app.request(`/api/health`)
  expect(response.status).toBe(200)
  expect((await response.json()).checks).toEqual({ database: true })
})

Deno.test(`staged health returns 503 when the database rejects the query`, async () => {
  const { app } = setup(() => Promise.reject(new Error(`offline`)))
  expect((await app.request(`/api/health`)).status).toBe(503)
})

Deno.test(`staged startup schedules no background work or eager probes`, () => {
  using intervals = stub(globalThis, `setInterval`)
  using timers = stub(globalThis, `setTimeout`)
  const database = spy(() => Promise.resolve(true))
  setup(database)
  expect(intervals.calls).toHaveLength(0)
  expect(timers.calls).toHaveLength(0)
  expect(database.calls).toHaveLength(0)
})

Deno.test(`staged API refuses write methods before dispatch, including comment submissions`, async () => {
  const { app, get, comments } = setup()
  for (const method of [`POST`, `PUT`, `PATCH`, `DELETE`]) {
    for (const path of [`/api/blog/posts/hello`, `/api/blog/posts/hello/comments`, `/api/health`]) {
      expect((await app.request(path, { method })).status).toBe(405)
    }
  }
  expect(get.calls).toHaveLength(0)
  expect(comments.calls).toHaveLength(0)
})

Deno.test(`staged API refuses upgrades even on a public read`, async () => {
  const { app, comments } = setup()
  const headers = { Connection: `Upgrade`, Upgrade: `websocket` }
  expect((await app.request(`/api/blog/posts/hello/comments`, { headers })).status).toBe(400)
  expect(comments.calls).toHaveLength(0)
})

Deno.test(`staged API has no session or socket routes`, async () => {
  const { app } = setup()
  for (const path of [`/api/auth/me`, `/api/ws`]) {
    expect((await app.request(path)).status).toBe(404)
  }
})
