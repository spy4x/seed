import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { drainMicrotasks, FakeSocket } from "@spy4x/realtime/testing"
import { RealtimeRequestError } from "@spy4x/realtime"
import { GroupError } from "@domain/groups"
import { AttachmentError } from "@domain/attachments"
import { NoteError, NoteVersionConflictError } from "@domain/notes"
import { TagError, TagVersionConflictError } from "@domain/tags"
import {
  AccessError,
  type Actor,
  guestRefusal,
  GuestRefusalError,
  parsePictureRequest,
  PictureError,
  pictureSignPayloadSchema,
  UserMFAStatus,
} from "@domain/identity"
import type { OperationCall } from "@spy4x/realtime/operations"
import { IdempotencyError } from "@spy4x/server/idempotency"
import { FILES_OFF_MESSAGE, FilesOffError } from "@server/files/files.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { connect, harness } from "../_testing/realtime-harness.ts"
import { operationClient } from "../cqrs/actor.ts"
import { POLICY_CLOSE_CODE, toRequestError } from "./realtime.ts"

/** The closes the service asked for. The registry adds its own clean close once the socket is gone. */
function policyCloses(socket: FakeSocket) {
  return socket.closeCalls.filter((call) => call.code === POLICY_CLOSE_CODE)
}

async function send(socket: FakeSocket, frame: unknown): Promise<void> {
  socket.receive(JSON.stringify(frame))
  await drainMicrotasks()
}

const create = (id: string, extra: Record<string, unknown> = {}) => ({
  kind: "client.command",
  id,
  name: "group.create",
  payload: { name: "Team" },
  idempotencyKey: "key-1",
  ...extra,
})

describe("realtime socket service", () => {
  it("answers a command with the handler's result", async () => {
    const h = harness()
    const socket = connect(h, 1)

    await send(socket, create("r1"))

    expect(socket.frames()).toEqual([
      { kind: "server.result", requestId: "r1", payload: { created: true } },
    ])
    h.realtime.shutdown()
  })

  it("marks every call of a view-as socket as a view, so the command bus refuses its commands", async () => {
    const h = harness()
    const auth = { ...buildAuthData({ session: { id: 10 } }), viewAs: { operatorId: 7 } }
    // The session as the hub reads it on each frame carries no view: the socket remembers it.
    h.sessions.set(10, buildAuthData({ session: { id: 10 } }))
    const socket = new FakeSocket("wss://app.example.com/api/ws")
    socket.openFromPeer()
    h.realtime.attach(socket, auth)

    await send(socket, create("r1"))

    expect(h.calls.map((call) => call.actor.viewAs)).toEqual([{ operatorId: 7 }])
    h.realtime.shutdown()
  })

  it("remembers the upgrade's client address on every frame's actor", async () => {
    const h = harness()
    const auth = buildAuthData({ user: { id: 1 }, session: { id: 10 } })
    h.sessions.set(10, auth)
    const socket = new FakeSocket("wss://app.example.com/api/ws")
    socket.openFromPeer()
    h.realtime.attach(socket, auth, "203.0.113.42")

    await send(socket, create("r1"))

    expect(operationClient(h.calls[0].actor)).toBe("203.0.113.42")
    h.realtime.shutdown()
  })

  it("refuses a command without an idempotency key and does not run it", async () => {
    const h = harness()
    const socket = connect(h, 1)

    await send(socket, { ...create("r1"), idempotencyKey: undefined })

    expect(socket.frames()).toEqual([
      {
        kind: "server.error",
        requestId: "r1",
        code: "bad_request",
        message: "a command needs an idempotency key",
      },
    ])
    expect(h.calls).toEqual([])
    h.realtime.shutdown()
  })

  it("answers not_found to an unknown name and to a query sent as a command", async () => {
    const h = harness()
    const socket = connect(h, 1)

    await send(socket, create("r1", { name: "group.destroy" }))
    await send(socket, create("r2", { name: "group.list" }))

    const codes = socket.frames().map((frame) => (frame as { code: string }).code)
    expect(codes).toEqual(["not_found", "not_found"])
    expect(h.calls).toEqual([])
    h.realtime.shutdown()
  })

  it("builds the actor from the session as it is now, not as the socket opened", async () => {
    const h = harness()
    const socket = connect(h, 1, 10)

    await send(socket, create("r1"))
    h.sessions.set(10, buildAuthData({ user: { id: 1, mfa: UserMFAStatus.CONFIGURED } }))
    await send(socket, create("r2"))

    expect(h.calls.map((call: OperationCall<Actor>) => call.actor.userMfa)).toEqual([
      UserMFAStatus.NOT_CONFIGURED,
      UserMFAStatus.CONFIGURED,
    ])
    h.realtime.shutdown()
  })

  it("refuses a request from a session revoked after the upgrade and closes the socket", async () => {
    const h = harness()
    const socket = connect(h, 1, 10)
    h.sessions.delete(10)

    await send(socket, create("r1"))
    await h.clock.advance(0)

    expect(socket.frames()).toEqual([
      {
        kind: "server.error",
        requestId: "r1",
        code: "unauthorized",
        message: "not signed in",
      },
    ])
    expect(h.calls).toEqual([])
    expect(policyCloses(socket)).toEqual([{
      code: POLICY_CLOSE_CODE,
      reason: "session is no longer valid",
    }])
    h.realtime.shutdown()
  })

  it("refuses a request whose session now belongs to another user, and runs nothing", async () => {
    const h = harness()
    const socket = connect(h, 1, 10)
    // The socket was attached for user 1; its session now answers as user 2.
    h.sessions.set(10, buildAuthData({ user: { id: 2 }, session: { id: 10, userId: 2 } }))

    await send(socket, create("r1"))
    await send(socket, { kind: "client.query", id: "r2", name: "group.list" })

    expect(socket.frames()).toEqual([
      {
        kind: "server.error",
        requestId: "r1",
        code: "unauthorized",
        message: "the session belongs to another user",
      },
      {
        kind: "server.error",
        requestId: "r2",
        code: "unauthorized",
        message: "the session belongs to another user",
      },
    ])
    expect(h.calls).toEqual([])
    h.realtime.shutdown()
  })

  it("answers a domain error with its typed code and hides any other failure", async () => {
    const failures = [
      new GroupError("ID_ALREADY_EXISTS", "Group id is already in use"),
      new Error("connection to 10.0.0.5 refused"),
    ]
    const h = harness({
      operations: {
        "group.create": { kind: "command", handle: () => Promise.reject(failures.shift()) },
      },
    })
    const socket = connect(h, 1)

    await send(socket, create("r1"))
    await send(socket, create("r2"))

    expect(socket.frames()).toEqual([
      {
        kind: "server.error",
        requestId: "r1",
        code: "conflict",
        message: "Group id is already in use",
        reason: "ID_ALREADY_EXISTS",
        details: { code: "ID_ALREADY_EXISTS" },
      },
      { kind: "server.error", requestId: "r2", code: "internal", message: "internal error" },
    ])
    expect(String(h.logged[0]?.[1])).toContain("10.0.0.5")
    h.realtime.shutdown()
  })

  it("acknowledges the sync handshake", async () => {
    const h = harness()
    const socket = connect(h, 1)

    await send(socket, { kind: "client.sync", id: "s1", cursors: [], fromStart: true })

    expect(socket.frames()).toEqual([{ kind: "server.ack", ackId: "s1" }])
    h.realtime.shutdown()
  })
})

describe("realtime socket revocation", () => {
  it("closes exactly the sockets whose session was revoked, with the policy code", async () => {
    const h = harness()
    const kept = connect(h, 1)
    const revoked = connect(h, 2)
    h.sessions.delete(20)

    const closed = await h.realtime.revalidate()

    expect(closed).toBe(1)
    expect(policyCloses(revoked)).toEqual([{
      code: POLICY_CLOSE_CODE,
      reason: "session is no longer valid",
    }])
    expect(kept.closeCalls).toEqual([])
    h.realtime.shutdown()
  })

  it("closes every socket of a revoked session, and reads the session once", async () => {
    let reads = 0
    const h = harness({
      entitledSession: () => {
        reads++
        return Promise.resolve(null)
      },
    })
    const first = connect(h, 1, 10)
    const second = connect(h, 1, 10)

    await h.realtime.revalidate()

    expect(policyCloses(first).length).toBe(1)
    expect(policyCloses(second).length).toBe(1)
    expect(reads).toBe(1)
    h.realtime.shutdown()
  })

  it("revalidates only the named user's sockets", async () => {
    const h = harness()
    const mine = connect(h, 1)
    const theirs = connect(h, 2)
    h.sessions.clear()

    await h.realtime.revalidate(1)

    expect(policyCloses(mine).length).toBe(1)
    expect(theirs.closeCalls).toEqual([])
    h.realtime.shutdown()
  })

  it("reads only the named user's sessions and leaves other users' sockets untouched", async () => {
    const read: number[] = []
    const h = harness({
      entitledSession: (sessionId) => {
        read.push(sessionId)
        return Promise.resolve(null)
      },
    })
    const mine = connect(h, 1)
    const theirs = connect(h, 2)

    const closed = await h.realtime.revalidate(1)

    expect(closed).toBe(1)
    expect(read).toEqual([10])
    expect(policyCloses(mine).length).toBe(1)
    expect(theirs.closeCalls).toEqual([])
    h.realtime.shutdown()
  })

  it("closes every socket of the named user and leaves other users' sockets open", () => {
    const h = harness()
    const firstTab = connect(h, 1)
    const secondTab = connect(h, 1, 11)
    const theirs = connect(h, 2)

    const closed = h.realtime.closeUser(1, `closed by a test`)

    expect(closed).toBe(2)
    expect(policyCloses(firstTab)).toEqual([{
      code: POLICY_CLOSE_CODE,
      reason: `closed by a test`,
    }])
    expect(policyCloses(secondTab)).toEqual([{
      code: POLICY_CLOSE_CODE,
      reason: `closed by a test`,
    }])
    expect(theirs.closeCalls).toEqual([])
    expect(h.realtime.count(2)).toBe(1)
    h.realtime.shutdown()
  })

  it("closes nothing when the named user has no sockets", () => {
    const h = harness()
    const theirs = connect(h, 2)

    expect(h.realtime.closeUser(3, `closed by a test`)).toBe(0)
    expect(theirs.closeCalls).toEqual([])
    h.realtime.shutdown()
  })

  it("closes a revoked socket when the revalidation interval passes, and not before", async () => {
    const h = harness()
    const socket = connect(h, 1)
    const stop = h.realtime.startRevalidation(15_000)
    h.sessions.delete(10)

    await h.clock.advance(14_999)
    await drainMicrotasks()
    expect(policyCloses(socket)).toHaveLength(0)

    await h.clock.advance(1)
    await drainMicrotasks()
    expect(policyCloses(socket)).toHaveLength(1)

    stop()
    h.realtime.shutdown()
  })

  it("stops revalidating once the returned stop function is called", async () => {
    const h = harness()
    const socket = connect(h, 1)
    h.realtime.startRevalidation(15_000)()
    h.sessions.delete(10)

    await h.clock.advance(60_000)
    await drainMicrotasks()

    expect(policyCloses(socket)).toHaveLength(0)
    h.realtime.shutdown()
  })

  it("starts no second sweep while the last one still runs", async () => {
    const reads: Array<() => void> = []
    const h = harness({
      entitledSession: (id) =>
        new Promise((resolve) => reads.push(() => resolve(h.sessions.get(id)!))),
    })
    connect(h, 1)
    const stop = h.realtime.startRevalidation(15_000)

    await h.clock.advance(45_000)
    await drainMicrotasks()
    expect(reads).toHaveLength(1)

    reads[0]()
    await drainMicrotasks()
    await h.clock.advance(15_000)
    await drainMicrotasks()
    expect(reads).toHaveLength(2)

    stop()
    h.realtime.shutdown()
  })

  it("keeps a socket open when its session cannot be read, and logs why", async () => {
    const h = harness({ entitledSession: () => Promise.reject(new Error("db down")) })
    const socket = connect(h, 1)

    const closed = await h.realtime.revalidate()

    expect(closed).toBe(0)
    expect(socket.closeCalls).toEqual([])
    expect(h.logged.length).toBe(1)
    h.realtime.shutdown()
  })

  it("revalidates an operator's view-as sockets without closing the viewed person's or the operator's active sockets", async () => {
    const h = harness()
    const operatorSocket = connect(h, 7, 70)
    const viewedSocket = connect(h, 42, 420)
    const viewAuth = {
      ...buildAuthData({ user: { id: 42 }, session: { id: 421, userId: 42 } }),
      viewAs: { operatorId: 7 },
    }
    h.sessions.set(421, viewAuth)
    const viewSocket = new FakeSocket("wss://app.example.com/api/ws")
    viewSocket.openFromPeer()
    expect(h.realtime.attach(viewSocket, viewAuth)).toBe(true)

    // The view session is no longer valid, while both users' own sessions stay entitled.
    h.sessions.delete(421)
    const closed = await h.realtime.revalidate(7)

    expect(closed).toBe(1)
    expect(policyCloses(viewSocket)).toEqual([{
      code: POLICY_CLOSE_CODE,
      reason: "session is no longer valid",
    }])
    expect(operatorSocket.closeCalls).toEqual([])
    expect(viewedSocket.closeCalls).toEqual([])
    h.realtime.shutdown()
  })

  it("stops tracking a view-as socket after it closes", async () => {
    const read: number[] = []
    const h = harness({
      entitledSession: (sessionId) => {
        read.push(sessionId)
        return Promise.resolve(h.sessions.get(sessionId) ?? null)
      },
    })
    const operatorSocket = connect(h, 7, 70)
    const viewAuth = {
      ...buildAuthData({ user: { id: 42 }, session: { id: 421, userId: 42 } }),
      viewAs: { operatorId: 7 },
    }
    h.sessions.set(421, viewAuth)
    const viewSocket = new FakeSocket("wss://app.example.com/api/ws")
    viewSocket.openFromPeer()
    expect(h.realtime.attach(viewSocket, viewAuth)).toBe(true)

    viewSocket.dropFromPeer(1000, "done")
    await h.realtime.revalidate(7)

    expect(read).toEqual([70])
    expect(operatorSocket.closeCalls).toEqual([])
    h.realtime.shutdown()
  })
})

describe("realtime group hints", () => {
  it("sends the sequence-stamped hint to the group's members and nobody else", async () => {
    const h = harness({}, [1])
    const member = connect(h, 1)
    const secondTab = connect(h, 1, 11)
    const stranger = connect(h, 2)

    await h.realtime.notifyGroupChange("0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01", 4)

    const hint = { kind: "change.hint", groupId: "0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01" } as const
    expect(member.frames()).toEqual([{ ...hint, aggregate: "group", sequence: 4 }])
    expect(secondTab.frames()).toEqual([{ ...hint, aggregate: "group", sequence: 4 }])
    expect(stranger.frames()).toEqual([])
    h.realtime.shutdown()
  })

  it("sends nothing when the members cannot be read", async () => {
    const h = harness({ memberUserIds: () => Promise.reject(new Error("db down")) })
    const socket = connect(h, 1)

    await h.realtime.notifyGroupChange("0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01", 4)

    expect(socket.frames()).toEqual([])
    expect(h.logged.length).toBe(1)
    h.realtime.shutdown()
  })
})

describe("realtime access loss", () => {
  it("hints every socket of the users who lost the group, keeps them open, and nobody else", () => {
    const h = harness()
    const removed = connect(h, 1)
    const removedSecondTab = connect(h, 1, 11)
    const alsoRemoved = connect(h, 3)
    const stranger = connect(h, 2)

    expect(h.realtime.notifyAccessLoss("0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01", 7, [1, 3])).toBe(3)

    const hint = {
      kind: "change.hint",
      groupId: "0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01",
      aggregate: "group",
      sequence: 7,
    }
    for (const socket of [removed, removedSecondTab, alsoRemoved]) {
      expect(socket.frames()).toEqual([hint])
      expect(socket.closeCalls).toEqual([])
    }
    expect(stranger.frames()).toEqual([])
    expect(h.realtime.count()).toBe(4)
    h.realtime.shutdown()
  })
})

describe("realtime user hints", () => {
  it("hints every socket of the user who changed, and nobody else", async () => {
    const h = harness()
    await h.clock.advance(1_700_000_000_000)
    const firstTab = connect(h, 1)
    const secondTab = connect(h, 1, 11)
    const stranger = connect(h, 2)

    expect(h.realtime.notifyUserChange(1)).toBe(2)

    const hint = {
      kind: "change.hint",
      groupId: "user:1",
      aggregate: "user",
      sequence: 1_700_000_000_000,
    }
    expect(firstTab.frames()).toEqual([hint])
    expect(secondTab.frames()).toEqual([hint])
    expect(stranger.frames()).toEqual([])
    h.realtime.shutdown()
  })

  it("stamps a later change with a later sequence", async () => {
    const h = harness()
    const socket = connect(h, 1)
    await h.clock.advance(1_000)
    h.realtime.notifyUserChange(1)
    await h.clock.advance(1_000)
    h.realtime.notifyUserChange(1)

    expect(socket.frames().map((frame) => (frame as { sequence: number }).sequence)).toEqual([
      1_000,
      2_000,
    ])
    h.realtime.shutdown()
  })

  it("reaches no socket for a user who has none open", () => {
    const h = harness()
    connect(h, 2)

    expect(h.realtime.notifyUserChange(1)).toBe(0)
    h.realtime.shutdown()
  })
})

describe("toRequestError", () => {
  it("maps each domain failure to a closed error code", () => {
    const code = (error: unknown) => toRequestError(error)?.code
    expect(code(new GroupError("INVALID_REQUEST", "x"))).toBe("bad_request")
    expect(code(new GroupError("GROUP_NOT_FOUND", "x"))).toBe("not_found")
    expect(code(new GroupError("ROLE_INSUFFICIENT", "x"))).toBe("forbidden")
    expect(code(new GroupError("USER_NOT_ACTIVE", "x"))).toBe("unauthorized")
    expect(code(new AccessError("MFA_REQUIRED", "x"))).toBe("unauthorized")
    expect(code(new AccessError("VIEW_ONLY", "x"))).toBe("forbidden")
    expect(code(new IdempotencyError("KEY_REUSED", "x"))).toBe("bad_request")
    expect(code(new IdempotencyError("IN_PROGRESS", "x"))).toBe("conflict")
    expect(code(new IdempotencyError("INVALID_KEY", "x"))).toBe("bad_request")
    expect(toRequestError(new IdempotencyError("INVALID_COMMAND", "x"))).toBeNull()
    expect(code(new RealtimeRequestError("rate_limited", "x"))).toBe("rate_limited")
  })

  it("maps each note failure to a closed code and keeps the note's code in the details", () => {
    const code = (error: unknown) => toRequestError(error)?.code
    expect(code(new NoteError("INVALID_REQUEST", "x"))).toBe("bad_request")
    expect(code(new NoteError("GROUP_NOT_FOUND", "x"))).toBe("not_found")
    expect(code(new NoteError("NOTE_NOT_FOUND", "x"))).toBe("not_found")
    expect(code(new NoteError("ROLE_INSUFFICIENT", "x"))).toBe("forbidden")
    expect(toRequestError(new NoteError("ROLE_INSUFFICIENT", "x"))?.details).toEqual({
      code: "ROLE_INSUFFICIENT",
    })
  })

  it("tells the client the current version of a note it tried to overwrite", () => {
    const error = toRequestError(new NoteVersionConflictError(5))
    expect(error?.code).toBe("conflict")
    expect(error?.details).toEqual({ code: "VERSION_CONFLICT", currentVersion: 5 })
  })

  it("names each domain failure's own code as the reason, and a field failure's fields", () => {
    const reason = (error: unknown) => toRequestError(error)?.reason
    expect(reason(new GroupError("GROUP_NOT_FOUND", "x"))).toBe("GROUP_NOT_FOUND")
    expect(reason(new NoteError("NOTE_NOT_FOUND", "x"))).toBe("NOTE_NOT_FOUND")
    expect(reason(new NoteVersionConflictError(5))).toBe("VERSION_CONFLICT")
    expect(reason(new TagError("TAG_NAME_TAKEN", "x"))).toBe("TAG_NAME_TAKEN")
    expect(reason(new TagVersionConflictError(5))).toBe("VERSION_CONFLICT")
    expect(reason(new AttachmentError("FILE_TOO_LARGE", "x", 10))).toBe("FILE_TOO_LARGE")
    expect(reason(new IdempotencyError("KEY_REUSED", "x"))).toBe("IDEMPOTENCY_KEY_REUSED")
    expect(reason(new PictureError("UPLOAD_BUDGET", "x"))).toBe("UPLOAD_BUDGET")
    const fields = { title: { code: "maxLength", values: { rule: 3 } } }
    expect(toRequestError(new NoteError("INVALID_REQUEST", "x", fields))?.fields).toEqual(fields)
    const picture = (() => {
      try {
        return parsePictureRequest(pictureSignPayloadSchema, { contentType: "image/png", size: 0 })
      } catch (error) {
        return toRequestError(error)
      }
    })()
    expect(picture).toMatchObject({ code: "bad_request", reason: "INVALID_REQUEST" })
    expect((picture as RealtimeRequestError).fields).toEqual({
      size: { code: "min", values: { rule: 1 } },
    })
  })

  it("answers a call that needs the file store while files are off as a conflict naming FILES_OFF", () => {
    const error = toRequestError(new FilesOffError())
    expect(error).toMatchObject({
      code: "conflict",
      reason: "FILES_OFF",
      message: FILES_OFF_MESSAGE,
    })
    expect(error?.details).toEqual({ code: "FILES_OFF" })
  })

  it("maps attachment upload limit refusals to conflict and rate_limited with their codes", () => {
    expect(toRequestError(new AttachmentError("UPLOADS_PENDING", "wait"))).toMatchObject({
      code: "conflict",
      reason: "UPLOADS_PENDING",
      details: { code: "UPLOADS_PENDING", limit: null },
    })
    expect(toRequestError(new AttachmentError("UPLOAD_BUDGET", "later"))).toMatchObject({
      code: "rate_limited",
      reason: "UPLOAD_BUDGET",
      details: { code: "UPLOAD_BUDGET", limit: null },
    })
  })

  it("answers a guest's refused command with the guest refusal REST sends", () => {
    const { error } = guestRefusal("push")
    expect(toRequestError(new GuestRefusalError("push"))).toEqual(
      new RealtimeRequestError(error.code, error.message, error.details, error),
    )
  })

  it("does not describe an unexpected failure", () => {
    expect(toRequestError(new Error("boom"))).toBeNull()
  })
})
