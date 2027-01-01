/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { SINGLE_KEYS_KEY } from "@platform/shortcuts.ts"
import { clearBrowserStorage, KEPT_KEYS } from "./browser-storage.ts"

function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries))
  return {
    get length() {
      return map.size
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    keys: () => [...map.keys()].sort(),
  }
}

Deno.test(`a sign-out keeps the single-key shortcuts choice and every other kept key`, async () => {
  const names = [`caches`, `location`, `navigator`, `localStorage`, `sessionStorage`] as const
  const real = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const local = fakeStorage({
    ...Object.fromEntries([...KEPT_KEYS].map((key) => [key, `x`])),
    [SINGLE_KEYS_KEY]: `off`,
    "selected-group": `g-1`,
    "overview:cursor": `7`,
  })
  const fakes = {
    caches: { keys: () => Promise.resolve([]), delete: () => Promise.resolve(true) },
    location: new URL(`https://app.example.com/`),
    navigator: { serviceWorker: undefined },
    localStorage: local,
    sessionStorage: fakeStorage({}),
  }
  for (const name of names) {
    Object.defineProperty(globalThis, name, { configurable: true, value: fakes[name] })
  }
  try {
    await clearBrowserStorage()
  } finally {
    names.forEach((name, index) => {
      const descriptor = real[index]
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete (globalThis as Record<string, unknown>)[name]
    })
  }

  expect(local.keys()).toEqual([...new Set([...KEPT_KEYS, SINGLE_KEYS_KEY])].sort())
})
