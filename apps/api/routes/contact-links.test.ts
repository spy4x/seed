import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { PublicContactLink } from "@domain/contact-links"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { createPublicContactLinksRoute } from "./contact-links.ts"
import {
  createPublicReadRateLimit,
  PUBLIC_READS_PER_IP,
} from "../middlewares/public-read-rate-limit.ts"

const LINKS: PublicContactLink[] = [
  { kind: `telegram`, value: `my_shop`, label: null },
  { kind: `phone`, value: `+84912345678`, label: `Call us` },
]

describe(`public contact links route`, () => {
  it(`answers every link in order, as the reads give them`, async () => {
    const app = createPublicContactLinksRoute(() => Promise.resolve(LINKS))
    const response = await app.request(`http://api.test/`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ links: LINKS })
  })

  it(`refuses a client past its read limit with 429 and Retry-After, and counts each IP apart`, async () => {
    const entries = new Map<string, unknown>()
    const app = createPublicContactLinksRoute(
      () => Promise.resolve(LINKS),
      createPublicReadRateLimit({
        store: () =>
          createKvStore({
            backend: {
              get: (key) => Promise.resolve(entries.get(key)),
              set: (key, value) => Promise.resolve(void entries.set(key, value)),
              delete: (key) => Promise.resolve(void entries.delete(key)),
            },
          }),
        onStoreError: (error) => {
          throw error
        },
        clock: () => 1_000_000,
      }),
    )
    const from = (ip: string) =>
      app.request(new Request(`http://api.test/`, { headers: { "x-real-ip": ip } }))
    for (let i = 0; i < PUBLIC_READS_PER_IP; i++) {
      expect((await from(`192.0.2.1`)).status).toBe(200)
    }

    const refused = await from(`192.0.2.1`)
    expect(refused.status).toBe(429)
    expect(Number(refused.headers.get(`retry-after`))).toBeGreaterThan(0)
    expect((await from(`192.0.2.2`)).status).toBe(200)
  })
})
