/// <reference lib="deno.ns" />
/**
 * A sign-out leaves nothing of a person on the device (spy4x/seed#1722): an older service worker
 * stored every same-origin response, attachment images included, so the sign-out deletes every
 * entry of the worker's cache that is not part of the app shell.
 */

import { expect } from "@std/expect"
import { clearBrowserStorage } from "./browser-storage.ts"
import { clearWorkerCache } from "./sw-cache.ts"

const ORIGIN = `https://app.example`
const IMAGE = `/seed-files/notes/a.png?X-Amz-Signature=1`
const SHELL = [`/`, `/config.json`, `/assets/a.js`]

/** A cache storage holding `stored`: each cache's name and the paths of its entries. */
function fakeCaches(stored: Record<string, string[]>) {
  const caches = new Map(
    Object.entries(stored).map(([name, paths]) => [
      name,
      new Map(paths.map((path) => [new URL(path, ORIGIN).href, new Response(`x`)])),
    ]),
  )
  const url = (input: Request | string) =>
    new URL(String(typeof input === `string` ? input : input.url), ORIGIN).href
  const open = (name: string) => {
    const cache = caches.get(name) ?? new Map<string, Response>()
    caches.set(name, cache)
    return Promise.resolve({
      keys: () => Promise.resolve([...cache.keys()].map((key) => new Request(key))),
      delete: (input: Request | string) => Promise.resolve(cache.delete(url(input))),
      match: (input: Request | string) => Promise.resolve(cache.get(url(input))?.clone()),
    })
  }
  const storage = {
    keys: () => Promise.resolve([...caches.keys()]),
    has: (name: string) => Promise.resolve(caches.has(name)),
    open,
  }
  /** The paths each cache still holds. */
  const paths = () =>
    Object.fromEntries(
      [...caches].map(([name, cache]) => [
        name,
        [...cache.keys()].map((key) => new URL(key).pathname + new URL(key).search),
      ]),
    )
  return { storage, paths }
}

/** A page's scope in a browser with service workers, over `caches`. */
function page(caches: ReturnType<typeof fakeCaches>[`storage`]) {
  return { caches, location: { origin: ORIGIN }, navigator: { serviceWorker: {} } }
}

Deno.test(`the clear keeps the app shell and deletes a stored attachment image`, async () => {
  const caches = fakeCaches({ "shell-abc123": [...SHELL, IMAGE] })

  await clearWorkerCache(page(caches.storage))

  expect(caches.paths()).toEqual({ "shell-abc123": SHELL })
})

Deno.test(`the clear empties every build's cache of files and leaves other caches alone`, async () => {
  const caches = fakeCaches({
    "shell-one": [`/`, IMAGE],
    "shell-two": [`/`, IMAGE],
    "other": [IMAGE],
  })

  await clearWorkerCache(page(caches.storage))

  expect(caches.paths()).toEqual({ "shell-one": [`/`], "shell-two": [`/`], "other": [IMAGE] })
})

Deno.test(`the clear creates no cache when the worker stored none`, async () => {
  const caches = fakeCaches({})

  await clearWorkerCache(page(caches.storage))

  expect(caches.paths()).toEqual({})
})

Deno.test(`the clear reads no cache in a browser without service workers`, async () => {
  let listed = false
  const caches = { ...fakeCaches({}).storage, keys: () => (listed = true, Promise.resolve([])) }

  await clearWorkerCache({ caches, location: { origin: ORIGIN }, navigator: {} })

  expect(listed).toBe(false)
})

Deno.test(`a cache storage that refuses leaves the clear with a warning, not an error`, async () => {
  const warn = console.warn
  const warnings: unknown[][] = []
  console.warn = (...args: unknown[]) => void warnings.push(args)
  try {
    const caches = { ...fakeCaches({}).storage, keys: () => Promise.reject(new Error(`denied`)) }

    await clearWorkerCache(page(caches))
  } finally {
    console.warn = warn
  }

  expect(warnings.length).toBe(1)
})

Deno.test(`a sign-out deletes the attachment image the worker stored`, async () => {
  const caches = fakeCaches({ "shell-abc123": [...SHELL, IMAGE] })
  const names = [`caches`, `location`, `navigator`, `localStorage`, `sessionStorage`] as const
  const real = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const empty = { length: 0, key: () => null, removeItem: () => {} }
  const fakes = { ...page(caches.storage), localStorage: empty, sessionStorage: empty }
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

  expect(caches.paths()).toEqual({ "shell-abc123": SHELL })
})
