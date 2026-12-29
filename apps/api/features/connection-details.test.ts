import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { CommandBus } from "@spy4x/platform/cqrs"
import type { RequestInfo } from "@spy4x/platform/request-info"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { FakeClock, FakeSocket } from "@spy4x/realtime/testing"
import type { Operations } from "@spy4x/realtime/operations"
import { createIdempotencyMiddleware, MemoryIdempotencyStore } from "@spy4x/server/idempotency"
import type { Actor, User } from "@domain/identity"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  WEB_APP_URL,
} from "../_testing/mutation-requests.ts"
import { UserProfileUpdateCommand } from "../cqrs/commands.ts"
import { createCallRoute } from "../routes/call.ts"
import { Realtime, toRequestError } from "../services/realtime.ts"
import { createProfileOperations } from "./profile/operations.ts"
import { createPictureOperations } from "./profile/picture.ts"
import { createPushOperations } from "./push/operations.ts"

const USER = 7
const AUTH = buildAuthData({ user: { id: USER }, session: { userId: USER } })
/** A full IPv6 address: the sign-up limit's /48 bucket of it would not pass for it. */
const IPV6 = `2001:db8:1:2:3:4:5:6`
const BROWSER = { ip: `192.0.2.7`, userAgent: `Firefox on Linux` }
const OTHER_BROWSER = { ip: IPV6, userAgent: `Safari on a phone` }

/** A client naming its own address and browser, which must change nothing. */
const SPOOF = { ip: `203.0.113.9`, userAgent: `spoofed` }
const uploadId = `0190f3a0-0000-7000-8000-000000000003`
const subscription = {
  endpoint: `https://push.example/endpoint`,
  expirationTime: null,
  keys: { auth: `auth-key`, p256dh: `p256dh-key` },
}

/** Every operation that records who asked, with a payload it accepts. */
const OPERATIONS: ReadonlyArray<[string, unknown]> = [
  [`profile.update`, { firstName: `Ada`, lastName: `Lovelace`, ...SPOOF }],
  [`push.register`, { deviceId: `device-1`, subscription }],
  [`push.remove`, { deviceId: `device-1` }],
  [`picture.confirm`, { id: uploadId }],
  [`picture.remove`, undefined],
]

/** The operations over fakes that keep the `request` of each command they are given. */
function recording() {
  const requests: (RequestInfo | undefined)[] = []
  const record = (command: { data: { request?: RequestInfo } }) => {
    requests.push(command.data.request)
    return Promise.resolve({} as never)
  }
  const operations: Operations<Actor> = {
    ...createProfileOperations({ get: record as never, update: record }),
    ...createPushOperations({ register: record, remove: record, list: record as never }),
    ...createPictureOperations({
      sign: record as never,
      confirm: record,
      cancel: record as never,
      remove: record,
    }),
  }
  return { operations, requests }
}

interface Connection {
  ip?: string
  userAgent?: string
}

/** Sends one command and answers its request id, once the command was served. */
type Send = (name: string, payload: unknown, key?: string) => Promise<string>

/** One `Realtime`, with a socket per call of the returned function. */
function socketStack(operations: Operations<Actor>): (connection: Connection) => Send {
  const realtime = new Realtime({
    clock: new FakeClock(),
    entitledSession: () => Promise.resolve(AUTH),
    memberUserIds: () => Promise.resolve([]),
    operations,
    log: () => {},
  })
  return (connection) => {
    const ws = new FakeSocket(`wss://app.example.com/api/ws`)
    ws.openFromPeer()
    realtime.attach(ws, AUTH, undefined, connection)
    return async (name, payload, key = uuidV7()) => {
      const id = uuidV7()
      ws.receive(
        JSON.stringify({ kind: `client.command`, id, name, payload, idempotencyKey: key }),
      )
      // A timer tick, not only microtasks: the idempotency middleware hashes off the event loop.
      for (let ticks = 0; ticks < 1000; ticks++) {
        await new Promise((resolve) => setTimeout(resolve, 1))
        const answer = ws.frames().find((frame) =>
          (frame as { requestId?: string }).requestId === id
        ) as { kind: string } | undefined
        if (answer) {
          expect(answer.kind).toBe(`server.result`)
          return id
        }
      }
      throw new Error(`${name} got no answer`)
    }
  }
}

/** One call route, with a browser behind the proxy per call of the returned function. */
function callStack(operations: Operations<Actor>): (connection: Connection) => Send {
  const app = mountRoute(
    `/call`,
    createCallRoute({
      operations,
      mapError: toRequestError,
      log: () => {},
      expectedOrigin: WEB_APP_URL,
    }),
    AUTH,
  )
  return ({ ip, userAgent }) => async (name, payload, key = uuidV7()) => {
    const headers: Record<string, string> = {
      ...sameOriginHeaders,
      "x-realtime-user": String(USER),
      "idempotency-key": key,
    }
    if (ip !== undefined) headers[`x-real-ip`] = ip
    if (userAgent !== undefined) headers[`user-agent`] = userAgent
    const response = await app.request(`${API_URL}/call/${name}`, {
      method: `POST`,
      headers,
      body: JSON.stringify(payload),
    })
    await response.body?.cancel()
    expect(response.status).toBe(200)
    return key
  }
}

for (const [via, stack] of [[`the socket`, socketStack], [`the call route`, callStack]] as const) {
  // The socket's request id is the frame's; the call route's is the operation call's own.
  const requestIdOf = (sent: string) => stack === socketStack ? sent : expect.any(String)

  describe(`connection details over ${via}`, () => {
    for (const [name, payload] of OPERATIONS) {
      it(`gives ${name} the sender's address and browser`, async () => {
        const { operations, requests } = recording()

        const sent = await stack(operations)(OTHER_BROWSER)(name, payload)

        expect(requests).toStrictEqual([{ requestId: requestIdOf(sent), ...OTHER_BROWSER }])
      })

      it(`leaves what is unknown about the sender out of ${name}`, async () => {
        const { operations, requests } = recording()

        // An empty User-Agent and no address.
        const sent = await stack(operations)({ userAgent: `` })(name, payload)

        expect(requests).toStrictEqual([{ requestId: requestIdOf(sent) }])
      })
    }

    it(`keeps each sender's own details when one person has two`, async () => {
      const { operations, requests } = recording()
      const open = stack(operations)
      const first = open(BROWSER)
      const second = open(OTHER_BROWSER)

      await first(`push.remove`, { deviceId: `device-1` })
      await second(`push.remove`, { deviceId: `device-1` })
      await first(`push.remove`, { deviceId: `device-1` })

      expect(requests.map((request) => request?.ip)).toEqual([BROWSER.ip, IPV6, BROWSER.ip])
    })

    it(`replays a retried command sent from another address`, async () => {
      const updates: (RequestInfo | undefined)[] = []
      const commands = new CommandBus()
      commands.use(createIdempotencyMiddleware({ store: new MemoryIdempotencyStore({}) }))
      commands.register(UserProfileUpdateCommand, ({ data }) => {
        updates.push(data.request)
        return Promise.resolve({ user: { id: USER } as User })
      })
      const open = stack(createProfileOperations({
        get: () => Promise.reject(new Error(`not read`)),
        update: (command) => commands.execute(command),
      }))
      const key = uuidV7()
      const name = { firstName: `Ada`, lastName: `Lovelace` }

      await open(BROWSER)(`profile.update`, name, key)
      // Answered as a success, not as a key reused for another command.
      await open(OTHER_BROWSER)(`profile.update`, name, key)

      expect(updates.map((request) => request?.ip)).toEqual([BROWSER.ip])
    })
  })
}
