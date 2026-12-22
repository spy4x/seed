import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { createSubscriberRateLimits, SUBSCRIBE_MAILS_PER_TICKET } from "./subscriber-rate-limits.ts"

describe(`subscriber rate limits`, () => {
  it(`keys the address budget by the given keyed hash, never by the address`, async () => {
    const keys: string[] = []
    const limits = createSubscriberRateLimits({
      windowMs: 60_000,
      strictLimit: 10,
      store: () =>
        createKvStore({
          backend: {
            get: (key) => Promise.resolve(void keys.push(key)),
            set: (key) => Promise.resolve(void keys.push(key)),
            delete: () => Promise.resolve(),
          },
        }),
      recipientKey: (email) => Promise.resolve(`keyed-${email.length}`),
    })

    expect((await limits.mailByRecipient(`ada@example.com`)).allowed).toBe(true)

    expect(keys.length).toBeGreaterThan(0)
    expect(keys.every((key) => key.includes(`keyed-15`))).toBe(true)
    expect(keys.join(` `)).not.toContain(`ada@example.com`)
  })

  it(`lets one form ticket send three confirm mails an hour, keyed by its hash, never the ticket`, async () => {
    const keys: string[] = []
    const entries = new Map<string, unknown>()
    const limits = createSubscriberRateLimits({
      windowMs: 60_000,
      strictLimit: 10,
      store: () =>
        createKvStore({
          backend: {
            get: (key) => Promise.resolve(void keys.push(key)).then(() => entries.get(key)),
            set: (key, value) => Promise.resolve(void entries.set(key, value)),
            delete: (key) => Promise.resolve(void entries.delete(key)),
          },
        }),
      recipientKey: (email) => Promise.resolve(email),
    })
    const ticket = `scraped-ticket.signature`

    const uses = []
    for (let use = 0; use <= SUBSCRIBE_MAILS_PER_TICKET; use++) {
      uses.push((await limits.mailByTicket(ticket)).allowed)
    }

    expect(uses).toEqual([true, true, true, false])
    expect((await limits.mailByTicket(`another-ticket.signature`)).allowed).toBe(true)
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.join(` `)).not.toContain(`scraped-ticket`)
  })
})
