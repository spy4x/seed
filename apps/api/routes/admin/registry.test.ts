import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono, type MiddlewareHandler } from "hono"
import { CATALOG_DEFAULT_SETTINGS } from "@domain/catalog"
import type { APIContext } from "../../_types.ts"
import { OpenUploads } from "../../middlewares/open-uploads.ts"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { type AttachmentKind, attachmentKind } from "@server/attachments/kind.ts"
import type { AdminModuleContext } from "./module.ts"
import { adminModuleRoutes } from "./registry.ts"

/** A product's own kind, as `libs/server/attachments/kind.test.ts` builds one. */
const task = attachmentKind({
  name: `task`,
  prefix: `task`,
  recordField: `taskId`,
  table: `task_files`,
  records: { table: `tasks`, key: `task_id`, title: `title` },
  assertCanRead: () => {},
  assertCanWrite: () => {},
  recordNotFound: () => new Error(`Task not found`),
})

const passThrough: MiddlewareHandler<APIContext> = (_c, next) => next()

/**
 * Every module's routes over a context that reads nothing, with the catalog `on` or off, the
 * notes as `notes` says (left out: on), files off when `filesOff` is set and "view as" mounted when
 * `viewAs` has a route (left out: none).
 */
function app(
  on: boolean,
  notes?: NotesSetup,
  filesOff = false,
  attachmentKinds?: readonly AttachmentKind[],
  viewAs = new Hono<APIContext>(),
) {
  const context = {
    limit: passThrough,
    uploads: new OpenUploads(),
    catalog: { on, settings: CATALOG_DEFAULT_SETTINGS },
    notes,
    attachmentKinds,
    fileStoreReachable: filesOff ? null : () => Promise.resolve(true),
    websiteStats: {
      setup: null,
      missing: [],
      itemPath: `/{slug}`,
      app: { setup: null, missing: [] },
    },
  } as unknown as AdminModuleContext
  const app = new Hono<APIContext>()
  for (const routes of adminModuleRoutes(context, viewAs)) app.route(`/`, routes)
  return app
}

describe(`operator area registry`, () => {
  it(`leaves the catalog out of the modules and mounts none of its routes while it is off`, async () => {
    const off = app(false)
    const { ids } = await (await off.request(`/modules`)).json()
    expect(ids).not.toContain(`catalog`)
    expect(ids).toContain(`blog`)
    expect((await off.request(`/catalog`)).status).toBe(404)
  })

  it(`lists the catalog among the modules once it is on`, async () => {
    const { ids } = await (await app(true).request(`/modules`)).json()
    expect(ids).toContain(`catalog`)
  })

  it(`lists the notes among the modules while they are on, and when the setup leaves them out`, async () => {
    for (const notes of [NOTES_ON, undefined]) {
      const { ids } = await (await app(false, notes).request(`/modules`)).json()
      expect(ids).toContain(`notes`)
    }
  })

  it(`leaves the notes out of the modules while they are off`, async () => {
    const { ids } = await (await app(false, NOTES_OFF).request(`/modules`)).json()
    expect(ids).not.toContain(`notes`)
    expect(ids).toContain(`groups`)
  })

  it(`lists attachments among the modules while the notes' kind is served`, async () => {
    for (const notes of [NOTES_ON, undefined]) {
      const { ids } = await (await app(false, notes).request(`/modules`)).json()
      expect(ids).toContain(`attachments`)
    }
  })

  it(`leaves attachments out of the modules while the notes are off and no other kind is served`, async () => {
    const { ids } = await (await app(false, NOTES_OFF).request(`/modules`)).json()
    expect(ids).not.toContain(`attachments`)
    expect(ids).toContain(`files`)
  })

  it(`lists attachments, and not the notes, while a product's own kind is served with the notes off`, async () => {
    const { ids } = await (await app(false, NOTES_OFF, false, [task]).request(`/modules`)).json()
    expect(ids).toContain(`attachments`)
    expect(ids).not.toContain(`notes`)
  })

  it(`lists files among the modules while they are on`, async () => {
    const { ids } = await (await app(false).request(`/modules`)).json()
    expect(ids).toContain(`files`)
  })

  it(`leaves files out of the modules while they are off`, async () => {
    const { ids } = await (await app(false, undefined, true).request(`/modules`)).json()
    expect(ids).not.toContain(`files`)
    expect(ids).toContain(`groups`)
  })

  it(`lists "view as" among the modules exactly while its route is mounted`, async () => {
    const mounted = new Hono<APIContext>().post(`/users/:id/view-as`, (c) => c.json({ url: `x` }))
    const on = app(false, undefined, false, undefined, mounted)
    expect((await (await on.request(`/modules`)).json()).ids).toContain(`view-as`)
    expect((await on.request(`/users/42/view-as`, { method: `POST` })).status).toBe(200)
    const off = app(false)
    expect((await (await off.request(`/modules`)).json()).ids).not.toContain(`view-as`)
  })
})
