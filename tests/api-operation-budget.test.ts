/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// `index.ts` wires the real environment and database at import, so the test reads its source. The
// budget's own tests build their own app: only this one fails when the mount goes.
Deno.test("the API's entry point mounts the operation budget and the open reads limit before its first route", async () => {
  const source = await Deno.readTextFile(new URL(`../apps/api/index.ts`, import.meta.url))
  const firstRoute = source.indexOf(`app.route(`)
  for (
    const line of [
      `app.use("*", operationRateLimits.rest)`,
      `openReads.guard(app, sessionReader)`,
    ]
  ) {
    const mount = source.indexOf(line)
    expect(mount, `apps/api/index.ts must hold the line ${line}`).toBeGreaterThan(-1)
    expect(
      mount,
      `${line} must come before the first app.route( in apps/api/index.ts: a route mounted earlier answers without the limit.`,
    ).toBeLessThan(firstRoute)
  }
})

// `apps/api/routes/admin/mount.test.ts` finds admin routes that hide each other, but only among
// those `mountAdminArea` mounts.
Deno.test("the API's entry point mounts admin routes through mountAdminArea only", async () => {
  const source = await Deno.readTextFile(new URL(`../apps/api/index.ts`, import.meta.url))
  expect(
    source.match(/\.\w+\(\s*["'`]\/admin\b[^"'`]*/g) ?? [],
    `apps/api/index.ts mounts an admin route itself: mount it in apps/api/routes/admin/mount.ts, where mount.test.ts checks it against the others.`,
  ).toEqual([])
  expect(
    source.match(/^mountAdminArea\(app, /gm)?.length,
    `apps/api/index.ts must call mountAdminArea(app, …) once: it mounts every admin route.`,
  ).toBe(1)
})
