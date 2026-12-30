/// <reference lib="deno.ns" />
/**
 * `NOTES=false` reaches every part of the API that serves notes (docs/start-a-product.md,
 * "Settings"). `readNotesSetup`, `mountFeatureRoutes`, `notesFeatureRoute`,
 * `createNotesOperations`, the admin routes and `AppDbBase`'s notes option have tests of their own;
 * the files below run against the real environment and database at import, so this reads their
 * source to check each one is handed the switch.
 */

import { expect } from "@std/expect"

const read = (path: string) => Deno.readTextFile(new URL(`../${path}`, import.meta.url))

Deno.test("the API's config reads the notes switch from its environment", async () => {
  expect(await read(`apps/api/services/config.ts`)).toMatch(
    /^\s+notes = readNotesSetup\(processEnv\)$/m,
  )
})

Deno.test("the API's entry point hands the notes switch to its feature routes, admin and bot", async () => {
  const index = await read(`apps/api/index.ts`)
  const mount = index.search(/^mountFeatureRoutes\(app, \{$/m)
  expect(mount).toBeGreaterThan(-1)
  expect(mount).toBeLessThan(index.search(/^app\.route\(\s*"\/groups",/m))
  const mountBlock = index.slice(mount, index.indexOf(`\n})\n`, mount))
  expect(mountBlock).toMatch(/^\s+notes: config\.notes,$/m)
  const admin = index.indexOf(`mountAdminArea(app, {\n  context: {\n`)
  expect(admin).toBeGreaterThan(-1)
  const adminContext = index.slice(admin, index.indexOf(`\n  },\n`, admin))
  expect(adminContext).toMatch(/^ {4}notes: config\.notes,$/m)
  expect(await read(`apps/api/routes/admin/mount.ts`)).toContain(
    `adminModuleRoutes(context, viewAs)`,
  )
  expect(index).toContain(`createTelegramProduct({ queryBus, notes: config.notes })`)
  expect(index).not.toMatch(/createNotesRoute/)
  expect(index).not.toMatch(/createTagsRoute/)
})

Deno.test("the entry point mounts the token API whatever the notes switch says, with the one resource list", async () => {
  expect(await read(`apps/api/index.ts`)).toMatch(/^mountTokenApi\(app, \{$/m)
  const mount = await read(`apps/api/routes/mount-token-api.ts`)
  expect(mount).toMatch(/^ {2}app\.route\(\s*"\/v1",\s*createTokenApiRoute\(/m)
  expect(mount).toMatch(/^ {4}\}, tokenApiResources\),$/m)
  expect(await read(`apps/api/features/notes/switch.ts`)).not.toContain(`createTokenApiRoute`)
  // The buses' gate reads the same list the route mounts.
  expect(await read(`apps/api/services/token-api.ts`)).toMatch(
    /^fillTokenMessages\(tokenApiResources\)$/m,
  )
  expect(await read(`apps/api/services/session-gate.ts`)).toMatch(
    /^export const sessionGate = createSessionGate\(\[\], tokenMessages\)$/m,
  )
  for (const bus of [`commandBus`, `queryBus`]) {
    expect(await read(`apps/api/services/${bus}.ts`)).toContain(
      `import { sessionGate } from "./session-gate.ts"`,
    )
  }
})

Deno.test("the feature routes registry lists tags unconditionally and gates notes on the switch", async () => {
  const registry = await read(`apps/api/features/feature-routes.ts`)
  expect(registry).toContain(`tagsFeatureRoute`)
  expect(registry).toContain(`notesFeatureRoute`)
  expect(await read(`apps/api/features/notes/routes.ts`)).toMatch(
    /enabled:\s*\(\{\s*notes\s*\}\)\s*=>\s*notes\.on/,
  )
  expect(await read(`apps/api/features/tags/routes.ts`)).not.toContain(`enabled`)
})

Deno.test("the operations table takes the notes' operations only through their switch", async () => {
  const hub = await read(`apps/api/services/realtimeHub.ts`)
  expect(hub).toMatch(/^\s+\.\.\.createNotesOperations\(config\.notes, \{$/m)
  expect(hub).not.toMatch(/createNoteOperations|createNoteWidgetOperations/)
  // Attachments come from the kinds the switch leaves registered, not from the notes' table.
  expect(hub).toMatch(
    /^\s+\.\.\.attachmentOperationsOnBuses\(attachmentKinds\(config\.notes\), buses\),$/m,
  )
})

Deno.test("the operations table takes the tag operations whatever the notes switch says", async () => {
  const hub = await read(`apps/api/services/realtimeHub.ts`)
  expect(hub).toMatch(/^ {2}\.\.\.tagOperationsOnBuses\(buses\),$/m)
})

Deno.test("the API's database takes the notes switch", async () => {
  expect(await read(`apps/api/services/db.ts`)).toContain(`notes: config.notes`)
})

/** The registrations in `init` named by `names`, each with whether it sits inside `block`. */
function registrationsIn(init: string, block: string, names: RegExp) {
  const start = init.indexOf(block)
  expect(start).toBeGreaterThan(-1)
  const end = init.indexOf(`\n}\n`, start)
  return [...init.matchAll(/(?:commandBus|queryBus)\.register\(\s*(\w+)/g)]
    .filter(([, name]) => names.test(name))
    .map((registration) => ({
      name: registration[1],
      gated: registration.index! > start && registration.index! < end,
    }))
}

Deno.test("the buses register every note handler only with the notes on, and every tag handler always", async () => {
  const init = await read(`apps/api/cqrs/+init.ts`)
  const block = `if (config.notes.on) {`
  const notes = registrationsIn(init, block, /^Note/)
  expect(notes.length).toBe(12)
  for (const registration of notes) expect(registration).toEqual({ ...registration, gated: true })
  const tags = registrationsIn(init, block, /^Tag/)
  expect(tags.length).toBe(5)
  for (const registration of tags) expect(registration).toEqual({ ...registration, gated: false })
})

Deno.test("the buses register the attachment handlers only while some kind is served", async () => {
  const init = await read(`apps/api/cqrs/+init.ts`)
  const attachments = registrationsIn(
    init,
    `if (attachmentDependencies.kinds.length > 0) {`,
    /^Attachment/,
  )
  expect(attachments.length).toBe(6)
  for (const registration of attachments) {
    expect(registration).toEqual({ ...registration, gated: true })
  }
  expect(await read(`apps/api/cqrs/attachment-dependencies.ts`)).toContain(
    `attachmentKinds(config.notes)`,
  )
})
