import { expect } from "@std/expect"
import { FakeClock, FakeSocket } from "@spy4x/realtime/testing"
import type { OperationCall } from "@spy4x/realtime/operations"
import type { Actor } from "@domain/identity"
import { Realtime, type RealtimeOptions } from "../services/realtime.ts"
import type { AppAuthState } from "../services/sign-in.ts"
import { buildAuthData } from "./fake-auth.ts"

export interface Harness {
  realtime: Realtime
  clock: FakeClock
  /** Sessions that may still act, by id. Delete one to revoke it. */
  sessions: Map<number, AppAuthState>
  calls: OperationCall<Actor>[]
  logged: unknown[][]
}

export function harness(overrides: Partial<RealtimeOptions> = {}, members: number[] = []): Harness {
  const clock = new FakeClock()
  const sessions = new Map<number, AppAuthState>()
  const calls: OperationCall<Actor>[] = []
  const logged: unknown[][] = []
  const realtime = new Realtime({
    clock,
    entitledSession: (sessionId) => Promise.resolve(sessions.get(sessionId) ?? null),
    memberUserIds: () => Promise.resolve(members),
    operations: {
      "group.create": {
        kind: "command",
        handle: (call) => {
          calls.push(call)
          return Promise.resolve({ created: true })
        },
      },
      "group.list": {
        kind: "query",
        handle: (call) => {
          calls.push(call)
          return Promise.resolve({ groups: [] })
        },
      },
    },
    log: (...data) => logged.push(data),
    ...overrides,
  })
  return { realtime, clock, sessions, calls, logged }
}

/** Signs a user in on a new socket: the session exists, and the socket is attached and open. */
export function connect(h: Harness, userId: number, sessionId = userId * 10): FakeSocket {
  const auth = buildAuthData({ user: { id: userId }, session: { id: sessionId, userId } })
  h.sessions.set(sessionId, auth)
  const socket = new FakeSocket("wss://app.example.com/api/ws")
  socket.openFromPeer()
  expect(h.realtime.attach(socket, auth)).toBe(true)
  return socket
}
