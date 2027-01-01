/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// The listeners hold one Postgres connection open for LISTEN, which PgBouncer's transaction mode
// would drop, so each takes the direct connection (apps/api/services/db.ts). `index.ts` runs
// top-level awaits, so the test reads its source.
const INDEX = new URL(`../apps/api/index.ts`, import.meta.url)

for (const listener of [`listenForGroupNews`, `listenForInboxNews`, `listenForPictureStates`]) {
  Deno.test(`${listener} listens on the direct connection, not the pooled one`, async () => {
    const source = await Deno.readTextFile(INDEX)
    const calls = [...source.matchAll(new RegExp(`await ${listener}\\(([^,)]+)`, `g`))]
    expect(calls.length, `apps/api/index.ts must call ${listener} once`).toBe(1)
    expect(
      calls[0][1],
      `${listener} in apps/api/index.ts must take listenSql (direct Postgres), never the pooled sql: LISTEN does not survive PgBouncer and live updates stop silently.`,
    ).toBe(`listenSql`)
  })
}
