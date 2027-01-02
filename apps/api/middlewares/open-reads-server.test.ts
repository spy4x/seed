/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Hono } from "hono"
import { OPEN_READS, OpenReads, type OpenReadsSettings } from "./open-reads.ts"

/** More than the kernel takes from a client that reads nothing. */
const ANSWER_BYTES = 32 * 1024 * 1024
const PATH = `/groups/one/changes`

/** The limit on a real server on a loopback port, with one large route whose source is watched. */
function serve(settings: Partial<OpenReadsSettings>) {
  const openReads = new OpenReads({ perPerson: 1, ...settings })
  let dropped = false
  const app = new Hono()
  openReads.guard(app, () => ({ userId: 1 }))
  app.get(PATH, () => {
    let left = ANSWER_BYTES
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (left === 0) return controller.close()
          const piece = Math.min(left, 1024 * 1024)
          left -= piece
          controller.enqueue(new Uint8Array(piece))
        },
        cancel: () => void (dropped = true),
      }),
    )
  })
  const server = Deno.serve({ port: 0, hostname: `127.0.0.1`, onListen() {} }, app.fetch)
  const { port } = server.addr
  return {
    /** Waits until the rest of the answer was dropped, and until nothing counts as open. */
    answerDropped: () => until(() => dropped, `The answer is still held in memory`),
    nothingOpen: () => until(() => openReads.size === 0, `A large read still counts as open`),
    /** A client that asks for the answer and then reads only its first bytes. */
    async stuckClient() {
      const connection = await Deno.connect({ port, hostname: `127.0.0.1` })
      await connection.write(
        new TextEncoder().encode(`GET ${PATH} HTTP/1.1\r\nHost: app.example.com\r\n\r\n`),
      )
      await connection.read(new Uint8Array(16))
      return connection
    },
    ask: () => fetch(`http://127.0.0.1:${port}${PATH}`),
    stop: () => server.shutdown(),
  }
}

async function statusOf(response: Response): Promise<number> {
  await response.body?.cancel()
  return response.status
}

/** Resolves once `done`, and fails with `otherwise` after about five seconds. */
async function until(done: () => boolean, otherwise: string): Promise<void> {
  for (let tries = 0; !done(); tries++) {
    if (tries === 500) throw new Error(otherwise)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

describe(`an answer whose client stops reading`, () => {
  it(`stays counted while the client is there, and ends when it leaves`, async () => {
    const server = serve({})
    // Faked before the answer starts, so its deadline is on this clock.
    const time = new FakeTime()
    let client: Deno.Conn | undefined
    try {
      client = await server.stuckClient()
      // All but the last second of the time a page has to reach its client.
      await time.tickAsync(OPEN_READS.pageMs - 1_000)
      expect(await statusOf(await server.ask())).toBe(429)
    } finally {
      time.restore()
      client?.close()
    }

    await server.answerDropped()
    await server.nothingOpen()
    expect((await (await server.ask()).arrayBuffer()).byteLength).toBe(ANSWER_BYTES)
    await server.nothingOpen()
    await server.stop()
  })

  it(`is dropped at the deadline while the client is still there`, async () => {
    const server = serve({ pageMs: 1_000 })
    const client = await server.stuckClient()
    try {
      expect(await statusOf(await server.ask())).toBe(429)

      await server.answerDropped()

      await server.nothingOpen()
      expect(await statusOf(await server.ask())).toBe(200)
    } finally {
      client.close()
    }
    await server.stop()
  })
})
