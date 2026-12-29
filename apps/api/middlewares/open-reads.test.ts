import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Hono } from "hono"
import { drainMicrotasks, FakeClock, FakeSocket } from "@spy4x/realtime/testing"
import type { Operations } from "@spy4x/realtime/operations"
import type { Actor } from "@domain/identity"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { sameOriginHeaders, WEB_APP_URL } from "../_testing/mutation-requests.ts"
import type { APIContext } from "../_types.ts"
import { createCallRoute } from "../routes/call.ts"
import { Realtime, toRequestError } from "../services/realtime.ts"
import { OpenReads, type OpenReadsSettings, sessionReader } from "./open-reads.ts"

const GROUP = `/api/groups/019c0000-0000-7000-8000-000000000001`
const CHANGES = `${GROUP}/changes`
const IMPORT = `${GROUP}/imports/019c0000-0000-7000-8000-000000000002`
const POSTS = `/api/admin/blog/posts`
const VIDEOS = `${POSTS}/019c0000-0000-7000-8000-000000000003/videos`

/** Every large route but the operations, with ids filled in. */
const LARGE: [method: string, path: string][] = [
  [`GET`, CHANGES],
  [`GET`, `${GROUP}/notes`],
  [`GET`, `${GROUP}/export`],
  [`GET`, IMPORT],
  [`POST`, `${IMPORT}/check`],
  [`GET`, `/api/admin/audit/export.csv`],
  [`GET`, `/api/admin/users/export.csv`],
  [`POST`, `/api/admin/newsletter/subscribers/export`],
  [`GET`, `/api/admin/feedback`],
  [`GET`, `/api/admin/catalog`],
  [`GET`, POSTS],
  [`POST`, `/api/admin/blog/preview`],
  [`GET`, `/api/admin/blog/comments`],
  [`GET`, VIDEOS],
  [`PUT`, `${VIDEOS}/video`],
  [`POST`, `${VIDEOS}/video/approve`],
  [`POST`, `${VIDEOS}/video/withdraw`],
  [`PUT`, `${VIDEOS}/video/changes`],
  [`DELETE`, `${VIDEOS}/video/changes`],
  [`PUT`, `${VIDEOS}/video/captions`],
  [`POST`, `${VIDEOS}/video/thumbnail-candidates/one.jpg/choose`],
]

interface Who {
  userId: number
  guest?: boolean
  client?: string
}

const ANN: Who = { userId: 1 }
const BOB: Who = { userId: 2 }

function authOf(who: Who) {
  return buildAuthData({
    user: { id: who.userId, guestSince: who.guest ? new Date(`2026-10-01T00:00:00Z`) : null },
    session: { id: who.userId * 10, userId: who.userId },
  })
}

/** The large routes behind the limit, as `index.ts` mounts them, for whoever `ask` names. */
function stack(settings: Partial<OpenReadsSettings> = {}) {
  const openReads = new OpenReads(settings)
  let ran = 0
  const operations: Operations<Actor> = {
    "group.changes": { kind: `query`, handle: () => ({ ran: ++ran }) },
    "note.get": { kind: `query`, handle: () => ({ ran: ++ran }) },
    "note.move": { kind: `query`, handle: () => ({ ran: ++ran }) },
  }
  const people = new Map<string, Who>()
  const app = new Hono<APIContext>().basePath(`/api`)
  app.use(`*`, async (c, next) => {
    const who = people.get(c.req.header(`x-person`) ?? ``)
    c.set(`requestId`, `req-test-1`)
    c.set(`auth`, who ? authOf(who) : null)
    await next()
  })
  openReads.guard(app, sessionReader)
  const large = () => new Response(`page ${++ran}`)
  app.get(`/groups/gone/changes`, () => new Response(null, { status: 304 }))
  app.get(`/groups/broken/changes`, () => {
    throw new Error(`the database is down`)
  })
  app.get(`/groups/long/changes`, () => new Response(new Uint8Array(150_000)))
  app.get(`/groups/:groupId/changes`, large)
  for (const [method, path] of LARGE) app.on(method, path.replace(`/api`, ``), large)
  app.get(`/groups/:groupId/members`, large)
  app.onError((_error, c) => c.json({ error: { code: `internal`, message: `Failed` } }, 500))
  app.route(
    `/call`,
    createCallRoute({
      operations,
      identify: (actor) => actor,
      mapError: toRequestError,
      log: () => {},
      expectedOrigin: WEB_APP_URL,
    }),
  )
  const ask = async (who: Who | null, path = CHANGES, method = `GET`): Promise<Response> => {
    if (who) people.set(String(who.userId), who)
    const url = `http://app.example.com${path}`
    const request = new Request(url, {
      method,
      headers: {
        ...sameOriginHeaders,
        "x-person": who ? String(who.userId) : ``,
        "x-realtime-user": who ? String(who.userId) : ``,
        "x-real-ip": who?.client ?? `192.0.2.1`,
      },
      body: method === `POST` ? `{}` : undefined,
    })
    // The server hands the path on as the client sent it; `Request` has tidied it.
    return await app.fetch(Object.defineProperty(request, `url`, { value: url }))
  }
  /** Asks `count` times, reads no answer, and returns the statuses. */
  const statuses = async (count: number, who: Who) => {
    const got: number[] = []
    for (let i = 0; i < count; i++) got.push((await ask(who)).status)
    return got
  }
  return { openReads, operations, ask, statuses, ran: () => ran }
}

/** Lets the zero timer that follows a socket answer run. */
const afterFrame = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A signed-in socket on `openReads`, and a call on it that returns `ok` or the error code. */
function socket(openReads: OpenReads, operations: Operations<Actor>, who: Who) {
  const auth = authOf(who)
  const realtime = new Realtime({
    clock: new FakeClock(),
    entitledSession: () => Promise.resolve(auth),
    memberUserIds: () => Promise.resolve([]),
    operations: openReads.limit(operations),
    identify: (actor, caller) => openReads.identify(actor, caller),
    log: () => {},
  })
  const ws = new FakeSocket(`wss://app.example.com/api/ws`)
  ws.openFromPeer()
  realtime.attach(ws, auth, who.client ?? `192.0.2.1`)
  let sent = 0
  const query = async (name = `group.changes`) => {
    const id = `request-${++sent}`
    ws.receive(JSON.stringify({ kind: `client.query`, name, id }))
    for (let drains = 0; drains < 10; drains++) {
      await drainMicrotasks()
      const answer = ws.frames().find((frame) =>
        (frame as { requestId?: string }).requestId === id
      ) as { kind: string; code?: string } | undefined
      if (answer) {
        await afterFrame()
        return answer.kind === `server.result` ? `ok` : String(answer.code)
      }
    }
    return `no answer`
  }
  return { ws, query }
}

describe(`the open large reads of a person`, () => {
  it(`refuses one more than the limit before building it, and says when to retry`, async () => {
    const s = stack({ perPerson: 2 })

    expect(await s.statuses(2, ANN)).toEqual([200, 200])
    const refused = await s.ask(ANN)

    expect(refused.status).toBe(429)
    expect(refused.headers.get(`retry-after`)).toBe(`1`)
    expect((await refused.json()).error).toEqual({
      code: `rate_limited`,
      message: `Too many large reads are open. Wait a moment`,
      requestId: `req-test-1`,
    })
    expect(s.ran()).toBe(2)
  })

  it(`counts an answer until its body was read to the end`, async () => {
    const s = stack({ perPerson: 1 })
    const first = await s.ask(ANN)
    expect((await s.ask(ANN)).status).toBe(429)

    expect(await first.text()).toBe(`page 1`)

    expect(s.openReads.size).toBe(0)
    expect((await s.ask(ANN)).status).toBe(200)
  })

  it(`gives the place back when the body is cancelled`, async () => {
    const s = stack({ perPerson: 1 })
    await (await s.ask(ANN)).body?.cancel()

    expect(s.openReads.size).toBe(0)
  })

  it(`gives the place back after a failure, an answer with no body and a HEAD`, async () => {
    const s = stack({ perPerson: 1 })

    const failed = await s.ask(ANN, `/api/groups/broken/changes`)
    expect(failed.status).toBe(500)
    await failed.text()
    expect(s.openReads.size).toBe(0)

    expect((await s.ask(ANN, `/api/groups/gone/changes`)).status).toBe(304)
    expect(s.openReads.size).toBe(0)

    expect((await s.ask(ANN, CHANGES, `HEAD`)).status).toBe(200)
    expect(s.openReads.size).toBe(0)
  })

  it(`counts every large route and call together, and no small one`, async () => {
    const calls = [`group.changes`, `group%2Echanges`, `x/../group.changes`, `note.move`]
    for (
      const [method, path] of [...LARGE, ...calls.map((name) => [`POST`, `/api/call/${name}`])]
    ) {
      const s = stack({ perPerson: 1 })
      expect([path, (await s.ask(ANN, path, method)).status]).toEqual([path, 200])
      expect([path, (await s.ask(ANN, path, method)).status]).toEqual([path, 429])
      expect((await s.ask(ANN)).status).toBe(429)
      expect((await s.ask(ANN, `${GROUP}/members`)).status).toBe(200)
      expect((await s.ask(ANN, `/api/call/note.get`, `POST`)).status).toBe(200)
    }
  })

  it(`refuses a person's fifth open import preview, and says when to retry`, async () => {
    const s = stack()
    for (let open = 0; open < 4; open++) expect((await s.ask(ANN, IMPORT)).status).toBe(200)

    const refused = await s.ask(ANN, IMPORT)

    expect([refused.status, refused.headers.get(`retry-after`)]).toEqual([429, `1`])
    expect(s.ran()).toBe(4)
  })

  it(`hands a long answer over in pieces of 64 KiB, so a slow reader holds the rest here`, async () => {
    const body = (await stack().ask(ANN, `/api/groups/long/changes`)).body!
    const pieces: number[] = []
    for await (const piece of body) pieces.push(piece.byteLength)

    expect(pieces).toEqual([65_536, 65_536, 18_928])
  })

  it(`leaves the next person behind the same address their own places`, async () => {
    const s = stack({ perPerson: 1 })
    expect(await s.statuses(2, ANN)).toEqual([200, 429])

    expect((await s.ask(BOB)).status).toBe(200)
  })

  it(`refuses everybody once the total is open`, async () => {
    const s = stack({ perPerson: 1, total: 2 })
    const first = await s.ask(ANN)
    await s.ask(BOB)
    expect((await s.ask({ userId: 3 })).status).toBe(429)

    await first.text()

    expect((await s.ask({ userId: 3 })).status).toBe(200)
  })

  it(`passes a request with no person on to the route`, async () => {
    const s = stack({ perPerson: 1 })
    await s.ask(null)

    expect((await s.ask(null)).status).toBe(200)
    expect(s.openReads.size).toBe(0)
  })

  it(`drops the answer and gives the place back when the time runs out`, async () => {
    const time = new FakeTime()
    try {
      const s = stack({ perPerson: 1, pageMs: 1_000 })
      const slow = await s.ask(ANN)
      await time.tickAsync(999)
      expect(s.openReads.size).toBe(1)

      await time.tickAsync(1)

      expect(s.openReads.size).toBe(0)
      await expect(slow.text()).rejects.toThrow(`did not read the answer within 1000 ms`)
    } finally {
      time.restore()
    }
  })

  it(`gives an export its own, longer time`, async () => {
    const time = new FakeTime()
    try {
      const s = stack({ pageMs: 1_000, fileMs: 5_000 })
      for (const [method, path] of LARGE.filter(([, path]) => /export(\.csv)?$/.test(path))) {
        const file = await s.ask(ANN, path, method)
        await time.tickAsync(4_999)
        expect([path, s.openReads.size]).toEqual([path, 1])

        await time.tickAsync(1)

        expect([path, s.openReads.size]).toEqual([path, 0])
        await expect(file.text()).rejects.toThrow(`within 5000 ms`)
      }
    } finally {
      time.restore()
    }
  })
})

describe(`the open large reads of guests`, () => {
  const guest = (userId: number, client: string): Who => ({ userId, guest: true, client })

  it(`share a total per address, on top of each guest's own`, async () => {
    const s = stack({ perPerson: 1, perGuestAddress: 2 })
    expect(await s.statuses(2, guest(1, `192.0.2.7`))).toEqual([200, 429])
    expect((await s.ask(guest(2, `192.0.2.7`))).status).toBe(200)

    expect((await s.ask(guest(3, `192.0.2.7`))).status).toBe(429)
    expect((await s.ask(guest(4, `198.51.100.7`))).status).toBe(200)
    expect((await s.ask({ userId: 5, client: `192.0.2.7` })).status).toBe(200)
  })

  it(`leave places for people with an account`, async () => {
    const s = stack({ guests: 1, total: 2 })
    await s.ask(guest(1, `192.0.2.7`))

    expect((await s.ask(guest(2, `198.51.100.7`))).status).toBe(429)
    expect((await s.ask(ANN)).status).toBe(200)
  })

  it(`hold nothing after a refusal by the address total`, async () => {
    const s = stack({ perGuestAddress: 1 })
    const first = await s.ask(guest(1, `192.0.2.7`))
    await s.ask(guest(2, `192.0.2.7`))
    expect(s.openReads.size).toBe(1)

    await first.text()

    expect((await s.ask(guest(2, `192.0.2.7`))).status).toBe(200)
  })
})

describe(`the open large reads on a socket`, () => {
  it(`count with the person's other reads until the frame has left`, async () => {
    const s = stack({ perPerson: 1 })
    const { ws, query } = socket(s.openReads, s.operations, ANN)
    ws.setBufferedAmount(500_000)
    expect(await query()).toBe(`ok`)

    expect(await query()).toBe(`rate_limited`)
    expect((await s.ask(ANN)).status).toBe(429)
    expect(await query(`note.get`)).toBe(`ok`)

    ws.setBufferedAmount(0)
    expect(await query()).toBe(`ok`)
    expect(s.openReads.size).toBe(0)
  })

  it(`count while the socket closes, and end when it is closed`, async () => {
    const s = stack({ perPerson: 1 })
    const { ws, query } = socket(s.openReads, s.operations, ANN)
    ws.setBufferedAmount(500_000)
    await query()

    ws.setBufferedAmount(0)
    ws.close()
    expect(s.openReads.size).toBe(1)

    await drainMicrotasks()
    expect(s.openReads.size).toBe(0)
  })

  it(`end when the handler fails`, async () => {
    const s = stack({ perPerson: 1 })
    const failing: Operations<Actor> = {
      "group.changes": { kind: `query`, handle: () => Promise.reject(new Error(`down`)) },
    }
    const { query } = socket(s.openReads, failing, ANN)

    expect(await query()).toBe(`internal`)
    expect(s.openReads.size).toBe(0)
  })
})
