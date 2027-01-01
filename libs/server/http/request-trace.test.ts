import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { contextStorage } from "hono/context-storage"
import { requestId, type RequestIdVariables } from "hono/request-id"
import type { EmailMessage } from "@spy4x/email/message"
import { requestTrace, requestTraced } from "./request-trace.ts"

const ENV = { remoteAddr: { transport: "tcp", hostname: "172.18.0.2", port: 40000 } }

/** An app whose one route answers what `read` returns inside the request. */
function appReading(read: () => Promise<unknown> | unknown) {
  return new Hono<{ Variables: RequestIdVariables }>()
    .use(contextStorage(), requestId({ generator: () => "req-abc" }))
    .get("/", async (c) => c.json((await read()) ?? null))
}

describe("requestTrace", () => {
  it("names the request's id and the client's address, as the request log reads it", async () => {
    const response = await appReading(requestTrace).request(
      "/",
      { headers: { "x-real-ip": "192.0.2.44" } },
      ENV,
    )

    expect(await response.json()).toEqual({ requestId: "req-abc", ip: "192.0.2.44" })
  })

  it("is undefined outside a request", () => {
    expect(requestTrace()).toBeUndefined()
  })
})

describe("requestTraced", () => {
  it("stamps each mail sent during a request with that request's trace", async () => {
    const sent: EmailMessage[] = []
    const sender = requestTraced({
      send: (message) => {
        sent.push(message)
        return Promise.resolve({ ok: true, accepted: [String(message.to)], duplicates: [] })
      },
    })

    await appReading(() => sender.send({ to: "ann@example.com", subject: "Hi", text: "Hi" }))
      .request("/", {}, ENV)

    expect(sent.map((message) => message.trace)).toEqual([
      { requestId: "req-abc", ip: "172.18.0.2" },
    ])
  })
})
