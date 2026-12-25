import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { AppCredentials } from "@domain/api-tokens"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { APP_CREDENTIALS_MESSAGES } from "@ui/tokens/app-credentials.tsx"
import { messageText } from "@ui/shell/message.ts"
import { type AppCredentialsDependencies, createAppCredentialsStore } from "./app-credentials.ts"
import { memoryReads } from "./memory-reads.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)

const gemini: AppCredentials = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111009`,
  name: `Gemini`,
  redirectUri: `https://oauth.example.com/callback`,
  createdAt: `2026-10-04T10:00:00.000Z`,
}
const other: AppCredentials = { ...gemini, id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d11100a` }
/** What the two sets, which share a name, are told apart by. */
const GEMINI = `\u2068Gemini (\u2066${gemini.id.slice(0, 13)}…\u2069)\u2069`
const SECRET = `shown-once`

function store(
  overrides: Partial<AppCredentialsDependencies> = {},
  calls: unknown[][] = [],
  device = memoryReads(),
) {
  return createAppCredentialsStore({
    list: () => (
      calls.push([`list`]), Promise.resolve({ ok: true, data: { credentials: [gemini, other] } })
    ),
    create: (request) => (
      calls.push([`create`, request]),
        Promise.resolve({ ok: true, data: { credentials: gemini, secret: SECRET } })
    ),
    remove: (id) => (calls.push([`remove`, id]), Promise.resolve({ ok: true, data: null })),
    ...overrides,
  }, device)
}

type Store = ReturnType<typeof store>

function fill(credentials: Store): Store {
  credentials.setValue(`name`, ` Gemini `)
  credentials.setValue(`redirectUri`, ` ${gemini.redirectUri} `)
  credentials.setValue(`password`, `correct horse`)
  return credentials
}

const refusal = (code: string) => ({
  ok: false as const,
  error: `No`,
  status: 400,
  code,
  refusal: { message: `No`, reason: code },
})

describe(`App credentials store: create`, () => {
  it(`sends a trimmed request and hands the secret to the caller without keeping it`, async () => {
    const calls: unknown[][] = []
    const credentials = fill(store({}, calls))
    const created = await credentials.create()

    expect(calls).toEqual([[
      `create`,
      { name: `Gemini`, redirectUri: gemini.redirectUri, password: `correct horse` },
    ]])
    expect(created).toEqual({ credentials: gemini, secret: SECRET })
    const kept = Object.values(credentials).map((part) =>
      typeof part === `function` ? null : part.value
    )
    expect(JSON.stringify(kept)).not.toContain(SECRET)
    expect(JSON.stringify(kept)).not.toContain(`correct horse`)
  })

  it(`names every empty field at once and sends nothing`, async () => {
    const calls: unknown[][] = []
    const credentials = store({}, calls)
    expect(await credentials.create()).toBeNull()

    expect(calls).toEqual([])
    expect(credentials.errors.value).toEqual({
      list: null,
      name: APP_CREDENTIALS_MESSAGES.nameMissing,
      redirectUri: APP_CREDENTIALS_MESSAGES.redirectMissing,
      password: APP_CREDENTIALS_MESSAGES.passwordMissing,
      form: null,
    })
  })

  it(`keeps an address that is not https on the page, and sends nothing`, async () => {
    const calls: unknown[][] = []
    const credentials = fill(store({}, calls))
    credentials.setValue(`redirectUri`, `http://oauth.example.com/callback`)
    await credentials.create()

    expect(calls).toEqual([])
    expect(credentials.errors.value.redirectUri).toBe(APP_CREDENTIALS_MESSAGES.redirectInvalid)
  })

  it(`says how long a name may be beside a wrong address`, async () => {
    const credentials = fill(store())
    credentials.setValue(`name`, `x`.repeat(500))
    credentials.setValue(`redirectUri`, `nowhere`)
    await credentials.create()

    expect(english(credentials.errors.value.name)).toBe(`Use at most 60 characters.`)
    expect(credentials.errors.value.redirectUri).toBe(APP_CREDENTIALS_MESSAGES.redirectInvalid)
  })

  it(`sends one request for a double submit`, async () => {
    const calls: unknown[][] = []
    const credentials = fill(store({}, calls))
    const both = await Promise.all([credentials.create(), credentials.create()])

    expect(calls.filter(([name]) => name === `create`).length).toBe(1)
    expect(both[1]).toBeNull()
  })

  it(`keeps the name and address, clears the password and reads the list after a refusal`, async () => {
    const calls: unknown[][] = []
    const credentials = fill(
      store({ create: () => Promise.resolve(refusal(`PASSWORD_INVALID`)) }, calls),
    )
    await credentials.create()

    expect(credentials.values.value).toEqual({
      name: ` Gemini `,
      redirectUri: ` ${gemini.redirectUri} `,
      password: ``,
    })
    expect(credentials.errors.value.password).not.toBeNull()
    expect(credentials.errors.value.form).toBeNull()
    expect(calls).toEqual([[`list`]])
  })

  it(`reads the list after a lost answer, which may have created a pair`, async () => {
    const calls: unknown[][] = []
    const credentials = fill(
      store({ create: () => Promise.reject(new TypeError(`Failed to fetch`)) }, calls),
    )
    expect(await credentials.create()).toBeNull()

    expect(credentials.credentials.value).toEqual([gemini, other])
    expect(credentials.values.value.password).toBe(``)
    expect(english(credentials.errors.value.form)).toBe(
      `No answer from the server. The credentials may have been created, so check your profile before you try again.`,
    )
  })

  it(`takes a timeout and a proxy's answer for a lost one, but no refusal`, async () => {
    const proxy = { ok: false as const, error: `Bad gateway`, status: 502 }
    for (
      const [create, lost] of [
        [() => Promise.reject(new DOMException(`Late`, `TimeoutError`)), true],
        [() => Promise.resolve(proxy), true],
        [() => Promise.resolve({ ...refusal(`X`), status: 503 }), false],
      ] as const
    ) {
      const credentials = fill(store({ create }))
      await credentials.create()
      expect(credentials.errors.value.form === APP_CREDENTIALS_MESSAGES.answerLost).toBe(lost)
    }
  })

  it(`names the limit under the form`, async () => {
    const credentials = fill(
      store({ create: () => Promise.resolve(refusal(`TOO_MANY_CREDENTIALS`)) }),
    )
    await credentials.create()
    expect(credentials.errors.value.form).toEqual(APP_CREDENTIALS_MESSAGES.limit)
    expect(english(credentials.errors.value.form)).toContain(`You can have 10 sets`)
  })
})

describe(`App credentials store: delete`, () => {
  it(`takes the row away in the same update that ends the delete`, async () => {
    const seen: [string[], number | undefined][] = []
    let left = [gemini, other]
    const credentials = store({
      list: () => Promise.resolve({ ok: true, data: { credentials: left } }),
      remove: () => {
        left = [other]
        return Promise.resolve({ ok: true, data: null })
      },
    })
    await credentials.load()
    credentials.deletingIds.subscribe((ids) => {
      seen.push([[...ids], credentials.credentials.peek()?.length])
    })

    expect(await credentials.remove(gemini)).toBe(true)
    expect(seen).toEqual([[[], 2], [[gemini.id], 2], [[], 1]])
  })

  it(`drops the row even when the list cannot be read again`, async () => {
    let up = true
    const credentials = store({
      list: () =>
        up
          ? Promise.resolve({ ok: true, data: { credentials: [gemini, other] } })
          : Promise.reject(new TypeError(`Failed to fetch`)),
      remove: () => (up = false, Promise.resolve({ ok: true, data: null })),
    })
    await credentials.load()
    await credentials.remove(gemini)
    expect(credentials.credentials.value).toEqual([other])
  })

  it(`keeps the list and says why, by the row's name and Client ID start, when the delete is refused`, async () => {
    const credentials = store({
      remove: () => Promise.resolve({ ok: false, error: `Not now` }),
    })
    await credentials.load()
    expect(await credentials.remove(gemini)).toBe(false)

    expect(credentials.credentials.value).toEqual([gemini, other])
    expect(credentials.deleteFailures.value)
      .toEqual([{ id: gemini.id, name: GEMINI, message: { text: `Not now` } }])
    expect(credentials.deletingIds.value.size).toBe(0)
  })

  it(`says the credentials are gone when a refused delete's row is no longer listed`, async () => {
    let left = [gemini, other]
    const credentials = store({
      list: () => Promise.resolve({ ok: true, data: { credentials: left } }),
      remove: () => {
        left = [other]
        return Promise.resolve(refusal(`CREDENTIALS_NOT_FOUND`))
      },
    })
    await credentials.load()
    await credentials.remove(gemini)
    expect(credentials.deleteFailures.value)
      .toEqual([{ id: gemini.id, name: GEMINI, message: null }])
  })

  it(`never says from the device's copy that a row it lacks is deleted`, async () => {
    let listed = () => Promise.resolve({ ok: true as const, data: { credentials: [gemini] } })
    const device = memoryReads()
    const on = () =>
      store(
        { list: () => listed(), remove: () => Promise.reject(new TypeError(`offline`)) },
        [],
        device,
      )
    const credentials = on()
    await credentials.load()
    listed = () => Promise.resolve({ ok: true, data: { credentials: [other] } })
    await on().load()
    listed = () => Promise.reject(new TypeError(`offline`))

    await credentials.remove(gemini)
    expect(credentials.credentials.value).toEqual([other])
    expect(credentials.deleteFailures.value.map((one) => english(one.message)))
      .toEqual([`Can't reach the server. Try again.`])
  })

  // https://github.com/spy4x/seed/issues/2611
  it(`deletes a second set while the first delete runs, and sends a repeat once`, async () => {
    const calls: unknown[][] = []
    const credentials = store({}, calls)
    await credentials.load()
    const all = await Promise.all(
      [gemini, other, gemini].map((one) => credentials.remove(one)),
    )
    expect(calls.filter(([name]) => name === `remove`))
      .toEqual([[`remove`, gemini.id], [`remove`, other.id]])
    expect(all).toEqual([true, true, false])
    expect(credentials.credentials.value).toEqual([])
  })
})
