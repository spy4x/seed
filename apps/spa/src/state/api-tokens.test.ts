import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { effect } from "@preact/signals"
import { type ApiToken, ApiTokenAccess } from "@domain/api-tokens"
import {
  type ApiTokensDependencies,
  CREATE_FAILURE,
  createApiTokensStore,
  NAME_MISSING,
  PASSWORD_MISSING,
} from "./api-tokens.ts"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"
import { memoryReads } from "./memory-reads.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"

const token: ApiToken = {
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111009",
  name: "Zapier",
  groupId,
  groupName: "Personal",
  access: ApiTokenAccess.READ,
  createdAt: "2026-10-04T10:00:00.000Z",
  expiresAt: "2027-01-02T10:00:00.000Z",
  lastUsedAt: null,
}

function store(overrides: Partial<ApiTokensDependencies> = {}, calls: unknown[][] = []) {
  return createApiTokensStore({
    list: () => (calls.push(["list"]), Promise.resolve({ ok: true, data: { tokens: [token] } })),
    create: (request) => (
      calls.push(["create", request]),
        Promise.resolve({ ok: true, data: { token, secret: "tpl_secret" } })
    ),
    revoke: (id) => (calls.push(["revoke", id]), Promise.resolve({ ok: true, data: null })),
    ...overrides,
  })
}

const other: ApiToken = { ...token, id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111010", name: "Backup" }

type Store = ReturnType<typeof store>
type RevokeAnswer = Awaited<ReturnType<ApiTokensDependencies["revoke"]>>

const rows = (tokens: Store) => tokens.tokens.value?.map((one) => one.name)
const failures = (tokens: Store) =>
  tokens.revokeFailures.value.map((one) => [one.name, english(one.message)])

/**
 * A store showing two rows, whose revokes wait for `answers`. A later read of the list is `again`,
 * or by default what a server would list: the rows whose revoke has not succeeded.
 */
async function twoRows(again?: ApiTokensDependencies["list"]) {
  const sent: string[] = []
  const live = new Set([token, other])
  const answers = Object.fromEntries(
    [token, other].map((one) => [one.id, Promise.withResolvers<RevokeAnswer>()]),
  )
  let reads = 0
  const tokens = store({
    list: () =>
      again && reads++ > 0 ? again() : Promise.resolve({ ok: true, data: { tokens: [...live] } }),
    revoke: async (id) => {
      sent.push(id)
      const answer = await answers[id].promise
      if (answer.ok) { for (const one of live) if (one.id === id) live.delete(one) }
      return answer
    },
  })
  await tokens.load()
  return { tokens, answers, sent }
}

describe("API tokens store", () => {
  it("opens the form empty for the given group, read only, for 90 days", () => {
    const tokens = store()
    tokens.setValue("name", "Old")
    tokens.setValue("password", "typed before")
    tokens.startCreate(groupId)

    expect(tokens.values.value).toEqual({
      name: "",
      password: "",
      groupId,
      access: ApiTokenAccess.READ,
      expiresInDays: 90,
    })
  })

  it("sends a trimmed request, keeps the secret until it is dismissed and lists the new token", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    tokens.startCreate(groupId)
    tokens.setValue("name", " Zapier ")
    tokens.setValue("password", "correct horse")
    tokens.setValue("access", ApiTokenAccess.WRITE)
    tokens.setValue("expiresInDays", null)
    await tokens.create()

    expect(calls).toEqual([[
      "create",
      {
        name: "Zapier",
        password: "correct horse",
        groupId,
        access: ApiTokenAccess.WRITE,
        expiresInDays: null,
      },
    ]])
    expect(tokens.created.value?.secret).toBe("tpl_secret")
    expect(tokens.tokens.value).toEqual([token])

    tokens.dismissSecret()
    expect(tokens.created.value).toBe(null)
  })

  it("asks for a name when it is blank, and sends nothing", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    tokens.startCreate(groupId)
    tokens.setValue("name", "   ")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(calls).toEqual([])
    expect(tokens.errors.value.name).toBe(NAME_MISSING)
  })

  it("keeps a name that is too long on the page with its message as a sentence, and sends nothing", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    tokens.startCreate(groupId)
    tokens.setValue("name", "x".repeat(500))
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(calls).toEqual([])
    expect(english(tokens.errors.value.name)).toBe("Use at most 60 characters.")
  })

  it("asks for the password on its field and sends nothing without one", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    await tokens.create()

    expect(calls).toEqual([])
    expect(tokens.errors.value).toEqual({
      list: null,
      name: null,
      password: PASSWORD_MISSING,
      form: null,
    })
  })

  it("names an empty name and a missing password together, on the first try", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    tokens.startCreate(groupId)
    await tokens.create()

    expect(calls).toEqual([])
    expect(tokens.errors.value.name).toBe(NAME_MISSING)
    expect(tokens.errors.value.password).toBe(PASSWORD_MISSING)
  })

  it("shows a wrong password on its field, keeps what was typed and clears it on the next try", async () => {
    let wrong = true
    const tokens = store({
      create: () =>
        Promise.resolve(
          wrong
            ? { ok: false, error: "Wrong password", status: 400, code: "PASSWORD_INVALID" }
            : { ok: true, data: { token, secret: "tpl_secret" } },
        ),
    })
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "not it")
    await tokens.create()

    expect(english(tokens.errors.value.password)).toBe("Wrong password")
    expect(tokens.errors.value.form).toBe(null)
    expect(tokens.values.value.password).toBe("not it")
    expect(tokens.created.value).toBe(null)

    wrong = false
    tokens.setValue("password", "correct horse")
    await tokens.create()
    expect(tokens.errors.value.password).toBe(null)
    expect(tokens.created.value?.secret).toBe("tpl_secret")
  })

  it("forgets the password once the token exists", async () => {
    const tokens = store()
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(tokens.values.value.password).toBe("")
  })

  it("shows the API's refusal under the form and keeps no secret", async () => {
    const tokens = store({ create: () => Promise.resolve({ ok: false, error: "Too many tokens" }) })
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(english(tokens.errors.value.form)).toBe("Too many tokens")
    expect(tokens.errors.value.password).toBe(null)
    expect(tokens.created.value).toBe(null)
    expect(tokens.pending.value.create).toBe(false)
  })

  it("says the create failed when the API gave no message of its own", async () => {
    const tokens = store({ create: () => Promise.resolve({ ok: false, error: "" }) })
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(tokens.errors.value.form).toBe(CREATE_FAILURE)
  })

  it("says the server cannot be reached, and resolves, when a create is offline", async () => {
    const tokens = store({ create: () => Promise.reject(new TypeError("Failed to fetch")) })
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(english(tokens.errors.value.form)).toBe("Can't reach the server. Try again.")
    expect(tokens.pending.value.create).toBe(false)
    expect(tokens.created.value).toBe(null)
    expect(tokens.values.value.password).toBe("correct horse")
  })

  it("says the create failed, and resolves, when it throws something that is not the network", async () => {
    const tokens = store({ create: () => Promise.reject(new Error("boom")) })
    tokens.startCreate(groupId)
    tokens.setValue("name", "Zapier")
    tokens.setValue("password", "correct horse")
    await tokens.create()

    expect(tokens.errors.value.form).toBe(CREATE_FAILURE)
    expect(tokens.pending.value.create).toBe(false)
  })

  it("says the server cannot be reached, and resolves false, when a revoke is offline", async () => {
    const tokens = store({ revoke: () => Promise.reject(new TypeError("Failed to fetch")) })

    await tokens.load()
    expect(await tokens.revoke(token)).toBe(false)
    expect(failures(tokens)).toEqual([["Zapier", "Can't reach the server. Try again."]])
    expect(tokens.revokingIds.value.size).toBe(0)
  })

  it("reads the list again after a revoke, and keeps a failed revoke's message", async () => {
    const calls: unknown[][] = []
    const tokens = store({}, calls)
    expect(await tokens.revoke(token)).toBe(true)
    expect(calls).toEqual([["revoke", token.id], ["list"]])

    const failing = store({
      revoke: () => Promise.resolve({ ok: false, error: "Token not found" }),
    })
    await failing.load()
    expect(await failing.revoke(token)).toBe(false)
    expect(failures(failing)).toEqual([["Zapier", "Token not found"]])
    expect(failing.revokingIds.value.size).toBe(0)
  })

  it("drops the revoked row in the update that ends the revoke", async () => {
    // The list cannot be read again, so only the revoke itself can take the row out.
    const { tokens, answers } = await twoRows(() => Promise.reject(new TypeError("offline")))
    const revoke = tokens.revoke(token)
    const seen: unknown[] = []
    effect(() => void seen.push([[...tokens.revokingIds.value], rows(tokens)]))
    answers[token.id].resolve({ ok: true, data: null })
    expect(await revoke).toBe(true)
    expect(seen).toEqual([[[token.id], ["Zapier", "Backup"]], [[], ["Backup"]]])
  })

  it("revokes a second row while the first still runs, and sends a repeat for the same row once", async () => {
    const { tokens, answers, sent } = await twoRows()
    const first = tokens.revoke(token)
    const second = tokens.revoke(other)
    const repeat = tokens.revoke(token)
    expect(sent).toEqual([token.id, other.id])
    expect(await repeat).toBe(false)
    expect([...tokens.revokingIds.value]).toEqual([token.id, other.id])

    answers[other.id].resolve({ ok: true, data: null })
    expect(await second).toBe(true)
    expect(rows(tokens)).toEqual(["Zapier"])
    expect([...tokens.revokingIds.value]).toEqual([token.id])

    answers[token.id].resolve({ ok: true, data: null })
    expect(await first).toBe(true)
    expect(rows(tokens)).toEqual([])
  })

  it("never brings back a revoked row from a list read before its revoke ended", async () => {
    // Each read answers with both rows, as one the server took before either revoke would.
    const { tokens, answers } = await twoRows(() =>
      Promise.resolve({ ok: true, data: { tokens: [token, other] } })
    )
    const first = tokens.revoke(token)
    const second = tokens.revoke(other)
    answers[token.id].resolve({ ok: true, data: null })
    await first
    expect(rows(tokens)).toEqual(["Backup"])
    answers[other.id].resolve({ ok: true, data: null })
    await second
    expect(rows(tokens)).toEqual([])
  })

  it("keeps the first row's failure, by its name, when the second succeeds, until it is tried again", async () => {
    const { tokens, answers } = await twoRows()
    const first = tokens.revoke(token)
    const second = tokens.revoke(other)
    answers[token.id].resolve({ ok: false, error: "Not now" })
    expect(await first).toBe(false)
    answers[other.id].resolve({ ok: true, data: null })
    expect(await second).toBe(true)
    expect(rows(tokens)).toEqual(["Zapier"])
    expect(failures(tokens)).toEqual([["Zapier", "Not now"]])

    void tokens.revoke(token)
    expect(failures(tokens)).toEqual([])
  })

  describe("a refused revoke of an approval the list has no more", () => {
    const approval = (id: string, clientId?: string, inGroup = groupId): ApiToken => ({
      ...token,
      id,
      name: "Gemini",
      groupId: inGroup,
      app: { host: "oauth.example.com", selfName: null, clientId },
    })
    const old = approval("old", "0197a3c2-5b1e-7f04-8ae4-b1ee5d111009")
    const newer = approval("new", "0197a3c2-5b1e-7f04-8ae4-b1ee5d111009")

    /** A page that still shows `gone`, which the server replaced: its list is `listed` now. */
    async function replaced(listed: ApiToken[], gone = old) {
      let list = [gone]
      const tokens = store({
        list: () => Promise.resolve({ ok: true, data: { tokens: list } }),
        revoke: (id) => {
          const known = list.some((one) => one.id === id) && id !== gone.id
          list = known ? list.filter((one) => one.id !== id) : listed
          return Promise.resolve(
            known ? { ok: true, data: null } : { ok: false, error: "Token not found" },
          )
        },
      })
      await tokens.load()
      expect(await tokens.revoke(gone)).toBe(false)
      return tokens
    }

    it("says the app has no access when nothing of it is left", async () => {
      expect(failures(await replaced([other]))).toEqual([["Gemini", null]])
    })

    it("says the app still has access while a newer approval stands, until that one is revoked", async () => {
      const tokens = await replaced([newer, other])
      expect(failures(tokens)).toEqual([[
        "Gemini",
        "The app was approved more than once and still has access. Revoke it in the list.",
      ]])

      expect(await tokens.revoke(newer)).toBe(true)
      expect(failures(tokens)).toEqual([["Gemini", null]])
    })

    it("says the app still has access while it is approved in another group", async () => {
      const elsewhere = approval("elsewhere", old.app!.clientId, "another group")
      expect(failures(await replaced([elsewhere]))).toEqual([[
        "Gemini",
        "The app was approved more than once and still has access. Revoke it in the list.",
      ]])
    })

    it("does not count another app of the name", async () => {
      const namesake = approval("namesake", "0197a3c2-5b1e-7f04-8ae4-b1ee5d11100a")
      expect(failures(await replaced([namesake]))[0][1]).toBeNull()
    })

    it("keeps the refusal of an app with no Client ID, which an old copy on the device lacks", async () => {
      const unknown = approval("old", undefined)
      expect(failures(await replaced([newer], unknown))).toEqual([["Gemini", "Token not found"]])
    })
  })
})

describe("API tokens list", () => {
  /** The list read by `list`, on `device`; creating and revoking are never called here. */
  const listing = (list: ApiTokensDependencies["list"], device = memoryReads()) =>
    createApiTokensStore({
      list,
      create: () => new Promise(() => {}),
      revoke: () => new Promise(() => {}),
    }, device)
  const answered = () => Promise.resolve({ ok: true as const, data: { tokens: [token] } })
  const offline = () => Promise.reject(new TypeError("Failed to fetch"))

  it("shows the server's tokens with no error", async () => {
    const tokens = listing(answered)
    await tokens.load()
    expect(tokens.tokens.value).toEqual([token])
    expect(tokens.errors.value.list).toBeNull()
  })

  it("shows the server's refusal above the list", async () => {
    const tokens = listing(() => Promise.resolve({ ok: false, error: "No", status: 403 }))
    await tokens.load()
    expect(english(tokens.errors.value.list)).toBe("No")
  })

  it("says the server cannot be reached, and resolves, when it is offline with nothing saved", async () => {
    const tokens = listing(offline)
    await tokens.load()
    expect(english(tokens.errors.value.list)).toBe("Can't reach the server. Try again.")
    expect(tokens.tokens.value).toBeNull()
  })

  it("never says from the device's copy that a row it lacks has no access", async () => {
    let up = true
    const device = memoryReads()
    const tokens = createApiTokensStore({
      list: () => up ? answered() : offline(),
      create: () => new Promise(() => {}),
      revoke: offline,
    }, device)
    await tokens.load()
    await listing(() => Promise.resolve({ ok: true, data: { tokens: [other] } }), device).load()
    up = false

    await tokens.revoke(token)
    expect(rows(tokens)).toEqual([other.name])
    expect(failures(tokens)).toEqual([["Zapier", "Can't reach the server. Try again."]])
  })

  it("shows the saved list offline, with its time and no error", async () => {
    const device = memoryReads(() => 42)
    await listing(answered, device).load()
    const tokens = listing(offline, device)
    await tokens.load()
    expect(tokens.tokens.value).toEqual([token])
    expect(tokens.savedAt.value).toBe(42)
    expect(tokens.errors.value.list).toBeNull()
  })
})
