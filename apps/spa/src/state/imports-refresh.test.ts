import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { ImportStatus, type ImportSummary } from "@domain/imports"
import { createImportsStore, type ImportsResult, type ImportsTransport } from "./imports.ts"

const GROUP = `0190a000-0000-7000-8000-0000000000aa`
const ID = `0190a000-0000-7000-8000-000000000001`

type Read = ImportsResult<ImportSummary>

/** A read import with no fields, so it starts no check of its own unless `status` is READY. */
const answered = (status = ImportStatus.COMMITTED): Read => ({
  ok: true,
  data: { id: ID, groupId: GROUP, status, fields: [], preview: null } as unknown as ImportSummary,
})
const failed = (status: number, code?: string): ImportsResult<never> => ({
  ok: false,
  status,
  code,
  error: `Refused.`,
})
const busy = failed(429, `rate_limited`)

/**
 * A store with its import open. Each later read takes the next of `answers`; when none is left it
 * gets a good one.
 */
async function opened(overrides: Partial<ImportsTransport> = {}) {
  const answers: (Read | Promise<Read>)[] = []
  let gets = 0
  const store = createImportsStore({
    get: () => {
      gets++
      return Promise.resolve(answers.shift() ?? answered())
    },
    check: () => Promise.resolve({ ok: true, data: { rows: [] } }),
    ...overrides,
  } as unknown as ImportsTransport)
  await store.open(GROUP, ID)
  return { store, answers, gets: () => gets }
}

describe(`reading the open import again`, () => {
  it(`resolves once it is read`, async () => {
    const { store } = await opened()
    await store.refresh()
  })

  for (const status of [0, 500]) {
    it(`rejects on status ${status}`, async () => {
      const { store, answers } = await opened()
      answers.push(failed(status))
      await expect(store.refresh()).rejects.toThrow(`was not read`)
    })
  }

  for (const [status, code] of [[404, undefined], [403, `ROLE_INSUFFICIENT`]] as const) {
    it(`resolves on a ${status}, which is an answer`, async () => {
      const { store, answers } = await opened()
      answers.push(failed(status, code))
      await store.refresh()
      expect(store.gone.value).toBe(status === 404)
    })
  }

  it(`rejects when the server stays busy`, async () => {
    const time = new FakeTime()
    try {
      const { store, answers } = await opened()
      answers.push(busy, busy, busy, busy)
      const outcome = store.refresh().then(() => `read`, () => `failed`)
      // One step per wait, so the next wait is scheduled before the clock moves on.
      for (let wait = 0; wait < 3; wait++) await time.tickAsync(8_000)
      expect(await outcome).toBe(`failed`)
    } finally {
      time.restore()
    }
  })

  it(`rejects when the transport throws, and reads again the next time`, async () => {
    const { store, answers, gets } = await opened()
    const thrown = Promise.reject(new Error(`broke`))
    thrown.catch(() => {})
    answers.push(thrown)
    await expect(store.refresh()).rejects.toThrow(`broke`)

    await store.refresh()

    expect(gets()).toBe(3)
  })

  it(`settles a refresh that joined a running read with that read's failure`, async () => {
    const { store, answers, gets } = await opened()
    const first = Promise.withResolvers<Read>()
    answers.push(first.promise, failed(500))
    const running = store.refresh()
    const joined = store.refresh()
    const both = Promise.all([
      expect(running).rejects.toThrow(`was not read`),
      expect(joined).rejects.toThrow(`was not read`),
    ])
    first.resolve(answered())

    await both

    expect(gets()).toBe(3)
  })

  it(`resolves when the page left the import before the read failed`, async () => {
    const { store, answers } = await opened()
    const late = Promise.withResolvers<Read>()
    answers.push(late.promise)
    const refreshing = store.refresh()
    store.close()
    late.resolve(failed(500))
    await refreshing
  })

  it(`lets open() resolve when its read fails`, async () => {
    const { store } = await opened({ get: () => Promise.resolve(failed(500)) })
    expect(store.current.value).toBeNull()
  })

  it(`swallows a failed read that follows a refused save (409)`, async () => {
    const { store, answers, gets } = await opened({
      commit: () => Promise.resolve(failed(409)),
    })
    answers.push(failed(500))

    await store.commit()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(gets()).toBe(2)
  })
})
