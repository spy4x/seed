import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import { createSearchEventLimit, SEARCH_EVENTS_PER_USER } from "./rate-limit.ts"

/** A new in-process store, standing in for Valkey. */
function memoryStore(): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

it(`search event limit refuses a person past the budget and keeps another person's budget whole`, async () => {
  const allowed = createSearchEventLimit({ store: () => memoryStore() })

  for (let i = 0; i < SEARCH_EVENTS_PER_USER; i++) expect(await allowed(1)).toBe(true)

  expect(await allowed(1)).toBe(false)
  expect(await allowed(2)).toBe(true)
})

it(`search event limit lets the event through when its store is down`, async () => {
  const down = () => Promise.reject(new Error(`valkey is down`))
  const allowed = createSearchEventLimit({
    store: () => ({ read: down, write: down, delete: down, consume: down, release: down }),
  })

  expect(await allowed(1)).toBe(true)
})
