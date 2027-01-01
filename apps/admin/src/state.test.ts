import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import {
  createPaletteRecent,
  PALETTE_OPENED_KEY,
  PALETTE_RECENT_KEY,
} from "@platform/palette-recent.ts"
import { languages } from "./i18n.ts"
import { type User, UserMFAStatus, UserRole } from "@domain/identity"
import { REALTIME_USER_HEADER } from "@spy4x/realtime/operations"
import {
  type AdminApi,
  type AdminApiResult,
  adminFetch,
  adminHttp,
  type AdminStore,
  createAdminStore,
  isDemoAdmin,
  operatorName,
  readDemoAdmin,
  readOperatorEmail,
} from "./state.ts"

/** Where the store keeps a sign-out the server has not accepted yet. */
const OWED = `admin:sign-out-owed`

/** A palette whose recent picks the test does not look at. */
const forgetNothing = { forget: () => {} }

const operator = {
  id: 7,
  firstName: "Olga",
  lastName: "Operator",
  role: UserRole.OPERATOR,
  mfa: UserMFAStatus.NOT_CONFIGURED,
} as User

const ok = <T>(data: T, status = 200) => ({ ok: true, status, data }) as AdminApiResult<T>
const fail = <T>(status: number, message: string) =>
  ({ ok: false, status, error: { message } }) as AdminApiResult<T>

/** An API that answers each call from `answers` and records what it was asked. */
function fakeApi(answers: Partial<AdminApi> = {}) {
  const calls: unknown[][] = []
  const api: AdminApi = {
    me: () => (calls.push(["me"]), answers.me?.() ?? Promise.resolve(ok(operator))),
    signIn: (
      credentials,
    ) => (calls.push(["signIn", credentials]),
      answers.signIn?.(credentials) ?? Promise.resolve(ok(operator))),
    oneTimeCode: (
      otp,
    ) => (calls.push(["oneTimeCode", otp]),
      answers.oneTimeCode?.(otp) ?? Promise.resolve(ok(operator))),
    signOut: (
      userId,
    ) => (calls.push(["signOut", userId]), answers.signOut?.(userId) ?? Promise.resolve(ok({}))),
    fetch: <T>(
      path: string,
      init?: RequestInit,
    ) => (calls.push(["fetch", path, init?.method]),
      (answers.fetch<T>?.(path, init) ?? Promise.resolve(ok({}))) as Promise<AdminApiResult<T>>),
  }
  return { api, calls }
}

it("a session the cookie holds signs the operator in at start", async () => {
  const store = createAdminStore(fakeApi().api)
  await store.start()
  expect(store.session.value).toEqual({
    step: "signed-in",
    user: operator,
    busy: false,
    error: null,
  })
})

it("a session that owes its code asks for it, and a missing one asks for the password", async () => {
  const pending = createAdminStore(
    fakeApi({ me: () => Promise.resolve(ok({ secondFactor: "Pending" as const }, 202)) }).api,
  )
  await pending.start()
  expect(pending.session.value.step).toBe("one-time-code")

  const none = createAdminStore(
    fakeApi({ me: () => Promise.resolve(fail(401, "Unauthorized")) }).api,
  )
  await none.start()
  expect(none.session.value.step).toBe("credentials")
  expect(none.session.value.error).toBeNull()
})

it("a refused sign-in stays on the password step and shows the API's message", async () => {
  const { api } = fakeApi({ signIn: () => Promise.resolve(fail(401, "Invalid credentials")) })
  const store = createAdminStore(api)
  await store.start()
  store.session.value = { step: "credentials", user: null, busy: false, error: null }
  await store.signIn({ login: "ops@example.com", password: "wrong" })
  expect(store.session.value).toEqual({
    step: "credentials",
    user: null,
    busy: false,
    error: "Invalid credentials",
  })
})

it("a 401 from any module's call signs the page out, as when the operator was blocked", async () => {
  const { api } = fakeApi({ fetch: () => Promise.resolve(fail(401, "Unauthorized")) })
  const store = createAdminStore(api)
  await store.start()
  const result = await store.request(`/api/admin/stats`)
  expect(result.ok).toBe(false)
  expect(store.session.value.step).toBe("credentials")
  expect(store.session.value.user).toBe(null)
  expect(store.session.value.error).toBe(`Your session expired. Sign in again.`)
})

it(`late module and export failures cannot expire the next session`, async () => {
  const late = Promise.withResolvers<AdminApiResult<never>>()
  const store = createAdminStore(fakeApi({ fetch: () => late.promise }).api)
  await store.start()
  const expired = store.signedOut
  const request = store.request(`/api/admin/stats`)
  expired()
  expect(store.session.value.error).toBe(`Your session expired. Sign in again.`)
  expired()
  expect(store.session.value.error).toBe(`Your session expired. Sign in again.`)
  await store.signIn({ login: `ops@example.com`, password: `right` })
  late.resolve(fail(401, `Expired`))
  await request
  expired()
  expect(store.session.value.step).toBe(`signed-in`)
})

it("a module's failed call keeps the session and answers the API's message", async () => {
  const { api } = fakeApi({ fetch: () => Promise.resolve(fail(403, "Forbidden")) })
  const store = createAdminStore(api)
  await store.start()
  const result = await store.request(`/api/admin/users/42/block`, { method: "POST" })
  expect(result).toEqual(fail(403, "Forbidden"))
  expect(store.session.value.step).toBe("signed-in")
})

it("a module's call that cannot reach the server answers the general failure", async () => {
  const { api } = fakeApi({ fetch: () => Promise.reject(new TypeError("Failed to fetch")) })
  const store = createAdminStore(api)
  await store.start()
  const result = await store.request(`/api/admin/stats`)
  expect(result).toEqual(fail(0, "Something went wrong. Try again."))
  expect(store.session.value.step).toBe("signed-in")
})

it("signing out offline owes the sign-out, and a reload sends it and stays signed out", async () => {
  const flags = memoryStorage()
  const offline = fakeApi({ signOut: () => Promise.reject(new TypeError("Failed to fetch")) })
  const store = createAdminStore(offline.api, forgetNothing, flags)
  await store.start()
  await store.signOut()
  expect(store.session.value.step).toBe("credentials")
  expect(store.session.value.user).toBe(null)
  expect(flags.getItem(OWED)).toBe(`{"userId":7}`)

  const online = fakeApi()
  const reloaded = createAdminStore(online.api, forgetNothing, flags)
  await reloaded.start()
  expect(online.calls).toEqual([["signOut", 7]])
  expect(reloaded.session.value.step).toBe("credentials")
  expect(flags.getItem(OWED)).toBe(null)
})

it("a sign-out the server ended owes nothing", async () => {
  const flags = memoryStorage()
  const { api, calls } = fakeApi()
  const store = createAdminStore(api, forgetNothing, flags)
  await store.start()
  await store.signOut()
  expect(calls).toEqual([["me"], ["signOut", 7]])
  expect(store.session.value.step).toBe("credentials")
  expect(flags.getItem(OWED)).toBe(null)
})

it("a sign-out the server answers with 401 owes nothing, so it cannot end another operator's session", async () => {
  const flags = memoryStorage()
  const { api } = fakeApi({ signOut: () => Promise.resolve(fail(401, "Unauthorized")) })
  const store = createAdminStore(api, forgetNothing, flags)
  await store.start()
  await store.signOut()
  expect(store.session.value.step).toBe("credentials")
  expect(flags.getItem(OWED)).toBe(null)
})

it("a sign-out the server fails owes it, naming the operator, or nobody at the code step", async () => {
  const failing = { signOut: () => Promise.resolve(fail(503, "Service Unavailable")) }
  const flags = memoryStorage()
  const store = createAdminStore(fakeApi(failing).api, forgetNothing, flags)
  await store.start()
  await store.signOut()
  expect(store.session.value.step).toBe("credentials")
  expect(flags.getItem(OWED)).toBe(`{"userId":7}`)

  const codeFlags = memoryStorage()
  const pending = createAdminStore(
    fakeApi({
      ...failing,
      me: () => Promise.resolve(ok({ secondFactor: "Pending" as const }, 202)),
    })
      .api,
    forgetNothing,
    codeFlags,
  )
  await pending.start()
  await pending.signOut()
  expect(pending.session.value.step).toBe("credentials")
  expect(codeFlags.getItem(OWED)).toBe(`1`)
})

it("a start whose owed sign-out the server refuses with 401 clears it and reads the session", async () => {
  const unauthorized = () => Promise.resolve(fail<never>(401, "Unauthorized"))
  for (
    const [me, step] of [
      [undefined, "signed-in"],
      [unauthorized, "credentials"],
    ] as const
  ) {
    const flags = memoryStorage({ [OWED]: `{"userId":7}` })
    const { api, calls } = fakeApi({ signOut: unauthorized, me })
    const store = createAdminStore(api, forgetNothing, flags)
    await store.start()
    expect(calls).toEqual([["signOut", 7], ["me"]])
    expect(store.session.value.step).toBe(step)
    expect(flags.getItem(OWED)).toBe(null)
  }
})

it("a start whose owed sign-out still fails keeps it and stays signed out without reading the session", async () => {
  for (
    const signOut of [
      () => Promise.resolve(fail(503, "Service Unavailable")),
      () => Promise.reject(new TypeError("Failed to fetch")),
    ]
  ) {
    const flags = memoryStorage({ [OWED]: `{"userId":7}` })
    const { api, calls } = fakeApi({ signOut })
    const store = createAdminStore(api, forgetNothing, flags)
    await store.start()
    expect(calls).toEqual([["signOut", 7]])
    expect(store.session.value).toEqual({
      step: "credentials",
      user: null,
      busy: false,
      error: null,
    })
    expect(flags.getItem(OWED)).toBe(`{"userId":7}`)
  }
})

it("a start that owes nothing reads the session and sends no sign-out", async () => {
  const { api, calls } = fakeApi()
  const store = createAdminStore(api, forgetNothing, memoryStorage())
  await store.start()
  expect(calls).toEqual([["me"]])
  expect(store.session.value.step).toBe("signed-in")
})

it("an owed sign-out that names nobody, or cannot be read, is sent with no user", async () => {
  for (const owed of [`1`, `not json`]) {
    const flags = memoryStorage({ [OWED]: owed })
    const { api, calls } = fakeApi()
    await createAdminStore(api, forgetNothing, flags).start()
    expect(calls).toEqual([["signOut", undefined]])
    expect(flags.getItem(OWED)).toBe(null)
  }
})

it(`retries an owed sign-out on online, keeps it on failure, and stops after cleanup`, async () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
  let answer = () => Promise.resolve(fail<unknown>(503, `Service Unavailable`))
  const flags = memoryStorage({ [OWED]: `{"userId":7}` })
  const { api, calls } = fakeApi({ signOut: () => answer() })
  const store = createAdminStore(api, forgetNothing, flags)
  const stop = store.watchOwedSignOut()
  try {
    globalThis.dispatchEvent(new Event(`online`))
    await flush()
    expect(calls).toEqual([[`signOut`, 7]])
    expect(flags.getItem(OWED)).toBe(`{"userId":7}`)

    answer = () => Promise.reject(new TypeError(`Failed to fetch`))
    globalThis.dispatchEvent(new Event(`online`))
    await flush()
    expect(calls).toEqual([[`signOut`, 7], [`signOut`, 7]])
    expect(flags.getItem(OWED)).toBe(`{"userId":7}`)

    answer = () => Promise.resolve(ok({}))
    globalThis.dispatchEvent(new Event(`online`))
    await flush()
    expect(calls).toEqual([[`signOut`, 7], [`signOut`, 7], [`signOut`, 7]])
    expect(flags.getItem(OWED)).toBe(null)
  } finally {
    stop()
  }

  flags.setItem(OWED, `{"userId":7}`)
  globalThis.dispatchEvent(new Event(`online`))
  await flush()
  expect(calls).toHaveLength(3)
})

it(`clears a refused owed sign-out on online without disturbing the signed-in operator`, async () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
  const flags = memoryStorage()
  const other = { ...operator, id: 9 }
  const { api, calls } = fakeApi({
    me: () => Promise.resolve(ok(other)),
    signIn: () => Promise.resolve(ok(other)),
    signOut: () => Promise.resolve(fail(401, `Unauthorized`)),
  })
  const store = createAdminStore(api, forgetNothing, flags)
  await store.signIn({ login: `other@example.com`, password: `right` })
  flags.setItem(OWED, `{"userId":7}`)
  const stop = store.watchOwedSignOut()
  try {
    globalThis.dispatchEvent(new Event(`online`))
    await flush()
    expect(calls).toEqual([[`signIn`, { login: `other@example.com`, password: `right` }], [
      `signOut`,
      7,
    ]])
    expect(flags.getItem(OWED)).toBe(null)
    expect(store.session.value.step).toBe(`signed-in`)
    expect(store.session.value.user?.id).toBe(9)
  } finally {
    stop()
  }
})

it("signing in or sending the code clears an owed sign-out", async () => {
  const flags = memoryStorage({ [OWED]: `{"userId":3}` })
  const store = createAdminStore(fakeApi().api, forgetNothing, flags)
  await store.signIn({ login: "ops@example.com", password: "right" })
  expect(store.session.value.step).toBe("signed-in")
  expect(flags.getItem(OWED)).toBe(null)

  flags.setItem(OWED, `1`)
  store.session.value = { step: "one-time-code", user: null, busy: false, error: null }
  await store.oneTimeCode("123456")
  expect(store.session.value.step).toBe("signed-in")
  expect(flags.getItem(OWED)).toBe(null)
})

it("any 401 forgets the palette's recent picks and opened records of the expired session", async () => {
  const unauthorized = () => Promise.resolve(fail<never>(401, "Unauthorized"))
  const cases: [Partial<AdminApi>, (store: AdminStore) => Promise<unknown>][] = [
    [{ fetch: unauthorized }, async (store) => {
      await store.start()
      await store.request(`/api/admin/stats`)
    }],
    [{ me: unauthorized }, (store) => store.start()],
    [{ oneTimeCode: unauthorized }, (store) => store.oneTimeCode("123456")],
  ]
  for (const [answers, act] of cases) {
    const storage = memoryStorage()
    const recent = createPaletteRecent(storage)
    recent.open({ kind: `user`, id: `42`, name: `Ada Lovelace` })
    const store = createAdminStore(fakeApi(answers).api, recent, memoryStorage())
    await act(store)
    expect(store.session.value.step).toBe("credentials")
    expect(storage.getItem(PALETTE_RECENT_KEY)).toBe(null)
    expect(storage.getItem(PALETTE_OPENED_KEY)).toBe(null)
  }
})

it("the sign-out call names the user it signs out, and nobody when given none", async () => {
  const real = globalThis.fetch
  const sent: (string | null)[] = []
  globalThis.fetch = (_input, init) => {
    sent.push(new Headers(init?.headers).get(REALTIME_USER_HEADER))
    return Promise.resolve(Response.json({ success: true }))
  }
  try {
    await adminHttp.signOut(7)
    await adminHttp.signOut()
  } finally {
    globalThis.fetch = real
  }
  expect(sent).toEqual([`7`, null])
})

it("signing out forgets the palette's recent picks and opened records, so the next operator sees none", async () => {
  const { api } = fakeApi()
  const storage = memoryStorage()
  const recent = createPaletteRecent(storage)
  recent.open({ kind: `user`, id: `42`, name: `Ada Lovelace` })
  recent.open({ kind: `group`, id: `0199c3a0-0000-7000-8000-000000000001`, name: `Family` })
  const store = createAdminStore(api, recent, memoryStorage())
  await store.start()
  await store.signOut()
  expect(recent.opened.value).toEqual([])
  expect(storage.getItem(PALETTE_RECENT_KEY)).toBe(null)
  expect(storage.getItem(PALETTE_OPENED_KEY)).toBe(null)
})

it("names an operator with no name by their address, and Operator only without one", () => {
  expect(operatorName(operator, `olga@example.com`)).toBe(`Olga Operator`)
  const nameless = { ...operator, firstName: ``, lastName: `` }
  expect(operatorName(nameless, `olga@example.com`)).toBe(`olga@example.com`)
  expect(operatorName(nameless)).toBe(`Operator`)
})

it(`identifies only the published demo account and waits for the current operator's email`, () => {
  const admin = { email: `demo@example.com`, password: `placeholder` }
  expect(isDemoAdmin(undefined, null)).toBeUndefined()
  expect(isDemoAdmin(null, null)).toBe(false)
  expect(isDemoAdmin(admin, null)).toBeUndefined()
  expect(isDemoAdmin(admin, `DEMO@example.com`)).toBe(true)
  expect(isDemoAdmin(admin, `private@example.com`)).toBe(false)
})

it(`distinguishes an unavailable demo check from a private installation`, async () => {
  const down = fakeApi({ fetch: () => Promise.reject(new TypeError(`Failed to fetch`)) })
  expect(await readDemoAdmin(down.api.fetch)).toBeUndefined()
  const off = fakeApi({ fetch: <T>() => Promise.resolve(ok({ admin: null } as T)) })
  expect(await readDemoAdmin(off.api.fetch)).toBeNull()
})

it("reads the operator's address from the API, and none when the call fails", async () => {
  const status = { email: `olga@example.com`, proven: true, pending: null }
  const { api, calls } = fakeApi({ fetch: <T>() => Promise.resolve(ok(status as T)) })
  expect(await readOperatorEmail(api.fetch)).toBe(`olga@example.com`)
  expect(calls).toEqual([[`fetch`, `/api/auth/email`, undefined]])

  const down = fakeApi({ fetch: () => Promise.reject(new TypeError(`Failed to fetch`)) })
  expect(await readOperatorEmail(down.api.fetch)).toBe(null)
})

it("answers a refusal in the operator's language, by its reason", async () => {
  const real = globalThis.fetch
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          error: { code: "not_found", reason: "GROUP_NOT_FOUND", message: "Group not found" },
        }),
        { status: 404, headers: { "content-type": "application/json" } },
      ),
    )
  try {
    expect(await languages.use("de")).toBe(true)
    const answer = await adminFetch("/api/admin/groups/g-1")
    expect(answer.ok ? null : [answer.status, answer.error.reason, answer.error.message]).toEqual([
      404,
      "GROUP_NOT_FOUND",
      "Diese Gruppe gibt es nicht, oder du bist nicht mehr dabei.",
    ])
  } finally {
    globalThis.fetch = real
    await languages.use("en")
  }
})

it("words a refusal with no reason by its code in Russian, and keeps the server's sentence in English", async () => {
  const real = globalThis.fetch
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(JSON.stringify({ error: { code: "not_found", message: "Group not found" } }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    )
  try {
    expect(await languages.use("ru")).toBe(true)
    const russian = await adminFetch("/api/admin/groups/g-1")
    expect(russian.ok ? null : russian.error.message).toBe(
      "Ничего не нашлось. Возможно, это удалили или у вас нет доступа.",
    )
    expect(await languages.use("en")).toBe(true)
    const english = await adminFetch("/api/admin/groups/g-1")
    expect(english.ok ? null : english.error.message).toBe("Group not found")
  } finally {
    globalThis.fetch = real
    await languages.use("en")
  }
})
