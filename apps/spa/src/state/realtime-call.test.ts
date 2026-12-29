import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import type { AvailableCallPort } from "@spy4x/realtime/calls"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import type { User } from "@domain/identity"
import type { apiFetch as sendApi } from "@spy4x/platform/api"
import { apiFetch } from "./api.ts"
import { bootstrapSession, signIn, useFlagStorage } from "./auth.ts"
import { apiAsUser, canCallAs, createAppCallPort, fetchAsUser } from "./realtime-call.ts"
import { clearSession, sessionState } from "./session.ts"
import { languages } from "../i18n.ts"

interface Sent {
  url: string
  headers: Record<string, string>
  body: unknown
}

/** A `fetch` that records each request and answers with the next scripted response. */
function server(answers: [number, unknown][]): { fetch: typeof fetch; sent: Sent[] } {
  const sent: Sent[] = []
  const fake = ((url: string, init: RequestInit = {}) => {
    sent.push({
      url,
      headers: Object.fromEntries(new Headers(init.headers)),
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    })
    const [status, body] = answers.shift() ?? [500, {}]
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    )
  }) as unknown as typeof fetch
  return { fetch: fake, sent }
}

const UNAUTHORIZED = { error: { code: "unauthorized", message: "another user" } }

/** A socket port whose calls are recorded and answered by `answer`. */
function socketPort(available: boolean, answer: () => Promise<unknown>) {
  const sent: string[] = []
  const port: AvailableCallPort = {
    isAvailable: () => available,
    command: (name) => (sent.push(name), answer()),
    query: (name) => (sent.push(name), answer()),
  }
  return { port, sent }
}

function signedInAs(id: number) {
  sessionState.value = { ...sessionState.value, user: { id } as User, isMfaRequired: false }
}

afterEach(() => {
  sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
})

describe("the app's calls port", () => {
  it("posts a command to the call route as the page's user, with its idempotency key", async () => {
    const { fetch, sent } = server([[200, { result: { created: true } }]])
    const port = createAppCallPort({ userId: 7, fetch })

    const result = await port.command("note.create", { title: "A" }, { idempotencyKey: "k-1" })

    expect(result).toEqual({ created: true })
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe("/api/call/note.create")
    expect(sent[0].headers).toMatchObject({ "x-realtime-user": "7", "idempotency-key": "k-1" })
    expect(sent[0].body).toEqual({ title: "A" })
  })

  it("signs the page out when a call over HTTP is answered unauthorized", async () => {
    signedInAs(7)
    sessionState.value = { ...sessionState.value, viewAs: { operatorId: 7, operatorName: "Ada" } }
    const { fetch } = server([[401, UNAUTHORIZED]])
    const port = createAppCallPort({ userId: 7, fetch })

    await expect(port.query("group.list")).rejects.toBeInstanceOf(RealtimeRequestError)

    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.viewAs).toBeUndefined()
  })

  it("signs the page out when a call over the socket is answered unauthorized, and does not ask HTTP", async () => {
    signedInAs(7)
    const { fetch, sent } = server([])
    const socket = socketPort(
      true,
      () => Promise.reject(new RealtimeRequestError("unauthorized", "another user")),
    )
    const port = createAppCallPort({ userId: 7, socket: socket.port, fetch })

    await expect(port.query("group.list")).rejects.toBeInstanceOf(RealtimeRequestError)

    expect(sessionState.value.user).toBeNull()
    expect(socket.sent).toEqual(["group.list"])
    expect(sent).toEqual([])
  })

  it("keeps the page signed in for any other refusal", async () => {
    signedInAs(7)
    const { fetch } = server([[403, { error: { code: "forbidden", message: "no" } }]])
    const port = createAppCallPort({ userId: 7, fetch })

    await expect(port.query("group.list")).rejects.toBeInstanceOf(RealtimeRequestError)

    expect(sessionState.value.user?.id).toBe(7)
  })

  it("calls over the socket while it is open, and over HTTP while it is not", async () => {
    const open = socketPort(true, () => Promise.resolve("over the socket"))
    const closed = socketPort(false, () => Promise.resolve("over the socket"))
    const http = server([[200, { result: "over HTTP" }]])

    const viaSocket = await createAppCallPort({ userId: 7, socket: open.port, fetch: http.fetch })
      .query("group.list")
    const viaHttp = await createAppCallPort({ userId: 7, socket: closed.port, fetch: http.fetch })
      .query("group.list")

    expect([viaSocket, viaHttp]).toEqual(["over the socket", "over HTTP"])
    expect(closed.sent).toEqual([])
    expect(http.sent).toHaveLength(1)
  })

  it("sends a command again over HTTP with the same key when the socket drops under it", async () => {
    const socket = socketPort(true, () => Promise.reject(new ConnectionLostError("dropped")))
    const http = server([[200, { result: { created: true } }]])
    const port = createAppCallPort({ userId: 7, socket: socket.port, fetch: http.fetch })

    const result = await port.command("note.create", { title: "A" }, { idempotencyKey: "k-1" })

    expect(result).toEqual({ created: true })
    expect(http.sent[0].headers["idempotency-key"]).toBe("k-1")
  })
})

describe("refusals in the page's language", () => {
  afterEach(async () => {
    await languages.use("en")
  })

  it("words a call's refusal by its failed field and keeps its code, reason and fields", async () => {
    const fields = { name: { code: "maxLength", values: { rule: 100 } } }
    const socket = socketPort(true, () =>
      Promise.reject(
        new RealtimeRequestError("not_found", "Group not found", { code: "GROUP_NOT_FOUND" }, {
          reason: "GROUP_NOT_FOUND",
          fields,
        }),
      ))
    const port = createAppCallPort({ userId: 7, socket: socket.port, fetch: server([]).fetch })
    expect(await languages.use("ru")).toBe(true)

    const refused: RealtimeRequestError = await port.query("group.list").then(
      () => {
        throw new Error("The call went through")
      },
      (error) => error,
    )

    expect(refused).toBeInstanceOf(RealtimeRequestError)
    expect(refused.message).toBe("Не больше 100 символов.")
    expect([refused.code, refused.reason, refused.fields, refused.details]).toEqual([
      "not_found",
      "GROUP_NOT_FOUND",
      fields,
      { code: "GROUP_NOT_FOUND" },
    ])
  })

  it("words a REST refusal by its reason, and a reasonless one by its code", async () => {
    const answer = (error: { code: string; message: string; reason?: string }) =>
      (() =>
        Promise.resolve({
          ok: false,
          status: 409,
          error: { status: 409, ...error },
        })) as unknown as typeof sendApi
    expect(await languages.use("ru")).toBe(true)

    const named = await apiAsUser(
      "/api/tags",
      {},
      answer({
        code: "conflict",
        reason: "TAG_NAME_TAKEN",
        message: "A tag with this name exists",
      }),
    )
    const plain = await apiAsUser(
      "/api/tags",
      {},
      answer({
        code: "conflict",
        message: "Enter another name",
      }),
    )

    expect(named.ok ? null : named.error.message).toBe("Метка с таким названием уже есть.")
    expect(plain.ok ? null : plain.error.message).toBe(
      "Пока вы были на странице, тут что-то изменилось. Обновите её и попробуйте ещё раз.",
    )
  })
})

describe("canCallAs", () => {
  it("is true only for the user the page is signed in as, with a network", () => {
    signedInAs(1)

    expect([canCallAs(1, () => true), canCallAs(2, () => true)]).toEqual([true, false])
  })

  it("is false with no network, and while the second factor is owed", () => {
    signedInAs(1)
    const offline = canCallAs(1, () => false)
    sessionState.value = { ...sessionState.value, isMfaRequired: true }

    expect([offline, canCallAs(1, () => true)]).toEqual([false, false])
  })
})

describe("a read of a REST route", () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it("names the user the page was started for", async () => {
    signedInAs(7)
    const { fetch, sent } = server([[200, { groups: [] }]])
    globalThis.fetch = fetch

    const result = await apiAsUser<{ groups: unknown[] }>("/api/groups?limit=50")

    expect(result.ok).toBe(true)
    expect(sent[0].url).toBe("/api/groups?limit=50")
    expect(sent[0].headers["x-realtime-user"]).toBe("7")
  })

  it("signs the page out when the server answers that the session is another user's", async () => {
    signedInAs(7)
    globalThis.fetch = server([[401, UNAUTHORIZED]]).fetch

    const result = await apiAsUser("/api/groups?limit=50")

    expect(result.ok).toBe(false)
    expect(sessionState.value.user).toBeNull()
  })

  it("keeps the page signed in when a read fails for another reason", async () => {
    signedInAs(7)
    globalThis.fetch = server([[404, { error: { code: "GROUP_NOT_FOUND", message: "gone" } }]])
      .fetch

    await apiAsUser("/api/groups/x/notes")

    expect(sessionState.value.user?.id).toBe(7)
  })

  it("names nobody and leaves the second-factor step alone while nobody is signed in", async () => {
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: true }
    const { fetch, sent } = server([[401, UNAUTHORIZED]])
    globalThis.fetch = fetch

    await apiAsUser("/api/auth/me")

    expect(sent[0].headers["x-realtime-user"]).toBeUndefined()
    expect(sessionState.value.isMfaRequired).toBe(true)
  })

  it("keeps the headers the caller gave beside the user's", async () => {
    signedInAs(7)
    const { fetch, sent } = server([[200, {}]])
    globalThis.fetch = fetch

    await apiAsUser("/api/tokens", { headers: { "x-test": "kept" } })

    expect([sent[0].headers["x-test"], sent[0].headers["x-realtime-user"]]).toEqual(["kept", "7"])
  })
})

describe("the SPA's one REST function", () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it("sends every read as the page's user, and signs the page out when one is refused as unauthorized", async () => {
    signedInAs(7)
    const { fetch, sent } = server([[200, {}], [200, {}], [401, UNAUTHORIZED]])
    globalThis.fetch = fetch

    await apiFetch("/api/notifications")
    await apiFetch("/api/tokens", { method: "get" })
    const refused = await apiFetch("/api/auth/sessions")

    expect(sent.map((request) => request.headers["x-realtime-user"])).toEqual(["7", "7", "7"])
    expect(refused.ok).toBe(false)
    expect(sessionState.value.user).toBeNull()
  })

  it("sends every write as the page's user, and signs the page out when one is refused as unauthorized", async () => {
    signedInAs(7)
    const { fetch, sent } = server([[200, {}], [200, {}], [401, UNAUTHORIZED]])
    globalThis.fetch = fetch

    await apiFetch("/api/tokens", { method: "POST", body: "{}" })
    await apiFetch("/api/notifications/read", { method: "put", body: "{}" })
    expect(sessionState.value.user?.id).toBe(7)
    const refused = await apiFetch("/api/tokens/1", { method: "DELETE" })

    expect(sent.map((request) => request.headers["x-realtime-user"])).toEqual(["7", "7", "7"])
    expect(refused.ok).toBe(false)
    expect(sessionState.value.user).toBeNull()
  })

  it("names nobody on a write while nobody is signed in", async () => {
    sessionState.value = { ...sessionState.value, user: null }
    const { fetch, sent } = server([[200, {}]])
    globalThis.fetch = fetch

    await apiFetch("/api/auth/password/check", { method: "POST", body: "{}" })

    expect(sent[0].headers["x-realtime-user"]).toBeUndefined()
  })
})

describe("a refusal and the sign-in its request started under (#2928)", () => {
  const realFetch = globalThis.fetch
  /** Who the sign-in routes answer with, and the status they answer. */
  let person: Record<string, unknown>
  let signInStatus: number
  /** Every other request waits for this, then is refused as `unauthorized`. */
  let refusal: PromiseWithResolvers<void>
  let refused: number

  const hold = async () => {
    await refusal.promise
    refused++
  }
  const answer = (async (url: string) => {
    if (url.startsWith("/api/auth/")) return Response.json(person, { status: signInStatus })
    await hold()
    return Response.json(UNAUTHORIZED, { status: 401 })
  }) as unknown as typeof fetch
  const httpPort = () => createAppCallPort({ userId: 7, fetch: answer })
  const socketOnly = () =>
    createAppCallPort({
      userId: 7,
      fetch: answer,
      socket: socketPort(true, async () => {
        await hold()
        throw new RealtimeRequestError("unauthorized", "another user")
      }).port,
    })
  const requests: [string, () => Promise<unknown>][] = [
    ["a query over HTTP", () => httpPort().query("group.list")],
    ["a command over HTTP", () => httpPort().command("note.create", {}, { idempotencyKey: "k-1" })],
    ["a query over the socket", () => socketOnly().query("group.list")],
    ["apiAsUser", () => apiAsUser("/api/groups")],
    ["fetchAsUser", () => fetchAsUser("/api/groups")],
  ]
  /** Lets the server refuse what waits, and waits until the page has handled every refusal. */
  const refuse = async (...waiting: Promise<unknown>[]) => {
    const before = refused
    refusal.resolve()
    await Promise.allSettled(waiting)
    expect(refused - before).toBe(waiting.length)
  }

  beforeEach(async () => {
    useFlagStorage(memoryStorage())
    globalThis.fetch = answer
    person = { id: 7 }
    signInStatus = 200
    refusal = Promise.withResolvers()
    refused = 0
    await signIn("ada", "secret")
  })
  afterEach(() => {
    refusal.resolve()
    globalThis.fetch = realFetch
    useFlagStorage(undefined)
    sessionState.value = { ...sessionState.value, viewAs: undefined }
  })

  for (const [name, start] of requests) {
    it(`${name}: old refusals leave the same person's next sign-in alone`, async () => {
      const late = [start(), start()]
      clearSession()
      await signIn("ada", "secret")

      await refuse(...late)

      expect(sessionState.value.user?.id).toBe(7)
    })

    it(`${name}: two refusals of the current sign-in sign the page out once`, async () => {
      const users: (number | undefined)[] = []
      const stop = sessionState.subscribe(({ user }) => void users.push(user?.id))

      await refuse(start(), start())
      stop()

      expect(users).toEqual([7, undefined])
    })
  }

  it("leaves another person's sign-in alone", async () => {
    const late = apiAsUser("/api/groups")
    clearSession()
    person = { id: 8 }
    await signIn("bob", "secret")

    await refuse(late)

    expect(sessionState.value.user?.id).toBe(8)
  })

  it("leaves a support view alone when only its operator changed", async () => {
    person = { id: 7, viewAs: { operatorId: 1, operatorName: null } }
    await bootstrapSession()
    const late = apiAsUser("/api/groups")
    person = { id: 7, viewAs: { operatorId: 2, operatorName: null } }
    await bootstrapSession()

    await refuse(late)

    expect(sessionState.value.viewAs?.operatorId).toBe(2)
  })

  it("keeps one port working when the same person signs in again without signing out", async () => {
    const port = httpPort()
    const late = port.query("group.list")
    await signIn("ada", "secret")

    await refuse(late)
    expect(sessionState.value.user?.id).toBe(7)

    await refuse(port.query("group.list"))
    expect(sessionState.value.user).toBeNull()
  })

  it("leaves another person alone when an old port starts a call after they signed in", async () => {
    const port = httpPort()
    clearSession()
    person = { id: 8 }
    await signIn("bob", "secret")

    await refuse(port.command("note.create", {}, { idempotencyKey: "k-1" }))

    expect(sessionState.value.user?.id).toBe(8)
  })

  it("leaves the one-time code step alone when an old port starts a call during it", async () => {
    const port = httpPort()
    clearSession()
    signInStatus = 202
    await signIn("bob", "secret")

    await refuse(port.query("group.list"))

    expect(sessionState.value.isMfaRequired).toBe(true)
  })

  it("signs the page out for a request sent while the new sign-in is being announced", async () => {
    clearSession()
    let first: Promise<unknown> | undefined
    const stop = sessionState.subscribe(({ user }) => {
      if (user) first ??= apiAsUser("/api/groups")
    })
    await signIn("ada", "secret")
    stop()

    await refuse(first!)

    expect(sessionState.value.user).toBeNull()
  })

  it("signs the page out after a profile update, which is not a new sign-in", async () => {
    const waiting = apiAsUser("/api/groups")
    sessionState.value = { ...sessionState.value, user: { ...sessionState.value.user! } }

    await refuse(waiting)

    expect(sessionState.value.user).toBeNull()
  })

  it("keeps the page signed in when a request that names its own user is refused", async () => {
    await refuse(apiAsUser("/api/groups", { headers: { "x-realtime-user": "7" } }))

    expect(sessionState.value.user?.id).toBe(7)
  })
})
