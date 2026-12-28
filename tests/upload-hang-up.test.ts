/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import type { APIContext } from "../apps/api/_types.ts"
import { buildAuthData } from "../apps/api/_testing/fake-auth.ts"
import { OpenUploads } from "../apps/api/middlewares/open-uploads.ts"

// Over a real connection, which an in-memory request cannot hang up.
Deno.test("a person whose client hung up mid-upload can upload again at once", async () => {
  const uploads = new OpenUploads()
  const started = Promise.withResolvers<void>()
  const ended = Promise.withResolvers<void>()
  const app = new Hono<APIContext>()
    .use(async (c, next) => {
      c.set(`auth`, buildAuthData())
      await next()
      ended.resolve()
    })
    .post(`/`, uploads.limit, async (c) => {
      started.resolve()
      const body = await readBoundedBody(c.req.raw, { maxBytes: 100 })
      return c.json({ bytes: body.length })
    })
  app.onError((_error, c) => c.text(`broken off`, 422))
  await using server = Deno.serve({ hostname: `127.0.0.1`, port: 0, onListen() {} }, app.fetch)
  const { port } = server.addr

  const connection = await Deno.connect({ hostname: `127.0.0.1`, port })
  const head = `POST / HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 10\r\n\r\n`
  await connection.write(new TextEncoder().encode(`${head}title`))
  await started.promise
  connection.close()
  await ended.promise

  const next = await fetch(`http://127.0.0.1:${port}/`, { method: `POST`, body: `title,body` })
  expect(await next.json()).toEqual({ bytes: 10 })
})
