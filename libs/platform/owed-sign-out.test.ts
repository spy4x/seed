import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { createOwedSignOut, owedSignOut } from "./owed-sign-out.ts"

const KEY = `test:sign-out-owed`
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

it(`returns undefined when storage holds no owed sign-out and skips send`, async () => {
  const storage = memoryStorage()
  const sent: (number | undefined)[] = []
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: (userId) => {
      sent.push(userId)
      return Promise.resolve({ ok: true, status: 200 })
    },
  })

  expect(owedSignOut(storage, KEY)).toBeUndefined()
  expect(await owed.settle()).toBe(`none`)
  expect(sent).toEqual([])
})

it(`stores and sends the owed userId when one is given`, async () => {
  const storage = memoryStorage()
  const sent: (number | undefined)[] = []
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: (userId) => {
      sent.push(userId)
      return Promise.resolve({ ok: true, status: 200 })
    },
  })

  owed.owe(7)
  expect(storage.getItem(KEY)).toBe(`{"userId":7}`)
  expect(owedSignOut(storage, KEY)).toEqual({ userId: 7 })
  expect(await owed.settle()).toBe(`ended`)
  expect(sent).toEqual([7])
  expect(storage.getItem(KEY)).toBeNull()
})

it(`stores "1" and sends undefined when no userId is given`, async () => {
  const storage = memoryStorage()
  const sent: (number | undefined)[] = []
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: (userId) => {
      sent.push(userId)
      return Promise.resolve({ ok: true, status: 200 })
    },
  })

  owed.owe(undefined)
  expect(storage.getItem(KEY)).toBe(`1`)
  expect(owedSignOut(storage, KEY)).toEqual({ userId: undefined })
  expect(await owed.settle()).toBe(`ended`)
  expect(sent).toEqual([undefined])
  expect(storage.getItem(KEY)).toBeNull()
})

it(`keeps legacy, malformed, and non-safe-integer values as unnamed owed sign-outs`, () => {
  for (
    const raw of [
      `1`,
      `not json`,
      `{}`,
      `null`,
      `[]`,
      `{"userId":"7"}`,
      `{"userId":1.5}`,
      `{"userId":9007199254740992}`,
    ]
  ) {
    const storage = memoryStorage({ [KEY]: raw })
    expect(owedSignOut(storage, KEY)).toEqual({ userId: undefined })
  }
})

it(`clears the flag and returns refused when the server answers 401`, async () => {
  const storage = memoryStorage({ [KEY]: `{"userId":7}` })
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: () => Promise.resolve({ ok: false, status: 401 }),
  })

  expect(await owed.settle()).toBe(`refused`)
  expect(storage.getItem(KEY)).toBeNull()
})

it(`keeps the flag and returns kept on server errors or thrown network errors`, async () => {
  for (
    const send of [
      () => Promise.resolve({ ok: false, status: 503 }),
      () => Promise.resolve({ ok: false, status: 502 }),
      () => Promise.reject(new TypeError(`Failed to fetch`)),
    ]
  ) {
    const storage = memoryStorage({ [KEY]: `{"userId":7}` })
    const owed = createOwedSignOut({ key: KEY, storage, send })

    expect(await owed.settle()).toBe(`kept`)
    expect(storage.getItem(KEY)).toBe(`{"userId":7}`)
  }
})

it(`forgets a stored flag without sending`, () => {
  const storage = memoryStorage({ [KEY]: `{"userId":7}` })
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: () => Promise.reject(new Error(`should not send`)),
  })

  owed.forget()
  expect(storage.getItem(KEY)).toBeNull()
})

it(`retries on online only while owed and stops after cleanup`, async () => {
  const target = new EventTarget()
  const storage = memoryStorage()
  const sent: (number | undefined)[] = []
  const owed = createOwedSignOut({
    key: KEY,
    storage,
    send: (userId) => {
      sent.push(userId)
      return Promise.resolve({ ok: true, status: 200 })
    },
  })

  const stop = owed.watchOnline(target)
  try {
    target.dispatchEvent(new Event(`online`))
    await flush()
    expect(sent).toEqual([])

    owed.owe(7)
    target.dispatchEvent(new Event(`online`))
    await flush()
    expect(sent).toEqual([7])
    expect(storage.getItem(KEY)).toBeNull()
  } finally {
    stop()
  }

  owed.owe(9)
  target.dispatchEvent(new Event(`online`))
  await flush()
  expect(sent).toEqual([7])
  expect(storage.getItem(KEY)).toBe(`{"userId":9}`)
})

it(`reads the current storage when passed a getter`, async () => {
  const first = memoryStorage({ [KEY]: `{"userId":1}` })
  const second = memoryStorage({ [KEY]: `{"userId":2}` })
  let current = first
  const sent: (number | undefined)[] = []
  const owed = createOwedSignOut({
    key: KEY,
    storage: () => current,
    send: (userId) => {
      sent.push(userId)
      return Promise.resolve({ ok: true, status: 200 })
    },
  })

  current = second
  expect(await owed.settle()).toBe(`ended`)
  expect(sent).toEqual([2])
  expect(first.getItem(KEY)).toBe(`{"userId":1}`)
  expect(second.getItem(KEY)).toBeNull()
})
