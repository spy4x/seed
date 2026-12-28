import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Env, Hono, type MiddlewareHandler } from "hono"
import { inspectRoutes } from "hono/dev"
import { CATALOG_DEFAULT_SETTINGS } from "@domain/catalog"
import { NOTES_ON } from "@server/notes/setup.ts"
import type { APIContext } from "../../_types.ts"
import { OpenUploads } from "../../middlewares/open-uploads.ts"
import { createViewAsRoutes } from "../view-as.ts"
import type { AdminModuleContext } from "./module.ts"
import { type AdminAreaDependencies, mountAdminArea } from "./mount.ts"
import { ADMIN_API_MODULES, enabledAdminModules } from "./registry.ts"

const FIX = `Rename one of the two addresses, or register the more specific one first.`

/** Stands for a `:param`'s value. No route has a segment with this text. */
const ANY = `any-value`

/** The values of one path segment that a request must try to reach every form of the route. */
function segmentValues(segment: string, path: string): string[] {
  if (/^:[\w-]+$/.test(segment)) return [ANY]
  // Each alternative of `:asset{captions|thumbnail}`: another route may take over only one.
  const alternatives = segment.match(/^:[\w-]+\{([\w-]+(?:\|[\w-]+)*)\}$/)
  if (alternatives) return alternatives[1].split(`|`)
  if (!/[:{}*?]/.test(segment)) return [segment]
  throw new Error(
    `This test cannot make an address for "${segment}" in ${path}: add values that match it to segmentValues in apps/api/routes/admin/mount.test.ts.`,
  )
}

/** Addresses that `path` answers, one for each combination of its segments' values. */
function sampleAddresses(path: string): string[] {
  return path.split(`/`).map((segment) => segmentValues(segment, path)).reduce(
    (starts, values) => starts.flatMap((start) => values.map((value) => `${start}/${value}`)),
  )
}

/**
 * One sentence for each address of `app` that an earlier route answers instead of its own. It asks
 * the app's own router, so the order is the one a request meets. Only a route that ends the request
 * counts: a middleware, which takes `next`, hides nothing here. A route that ends in `*` is a
 * fallback, which earlier routes may hide, but which hides every route after it.
 */
function hiddenRoutes<E extends Env>(app: Hono<E>): string[] {
  const inspected = inspectRoutes(app)
  const answering = new Set(app.routes.filter((_, index) => !inspected[index].isMiddleware))
  const methods = [...new Set(app.routes.map((route) => route.method))]
  const hidden: string[] = []
  for (const route of answering) {
    if (route.path.endsWith(`*`)) continue
    for (const address of sampleAddresses(route.path)) {
      for (const method of route.method === `ALL` ? methods : [route.method]) {
        const matched = app.router.match(method, address)[0].map(([[, match]]) => match)
        if (!matched.includes(route)) {
          throw new Error(
            `${address} does not reach its own route ${route.path}: correct segmentValues in apps/api/routes/admin/mount.test.ts.`,
          )
        }
        const first = matched.find((match) => answering.has(match))!
        if (first === route) continue
        hidden.push(
          `${method} ${address} never reaches ${route.path}: ${first.method} ${first.path} is mounted earlier and answers first. ${FIX}`,
        )
      }
    }
  }
  return hidden
}

const pass: MiddlewareHandler = (_c, next) => next()

/** The admin area with every optional module on, over stand-ins that nothing calls. */
function adminArea() {
  const context = {
    limit: pass,
    uploads: new OpenUploads(),
    thumbnailLimit: pass,
    catalog: { on: true, settings: CATALOG_DEFAULT_SETTINGS },
    notes: NOTES_ON,
    fileStoreReachable: () => Promise.resolve(true),
    websiteStats: {
      setup: null,
      missing: [],
      itemPath: `/{slug}`,
      app: { setup: null, missing: [] },
    },
  } as unknown as AdminModuleContext
  const viewAs = createViewAsRoutes({
    signIn: {} as Parameters<typeof createViewAsRoutes>[0][`signIn`],
    kv: {} as Parameters<typeof createViewAsRoutes>[0][`kv`],
    limit: pass,
    webAppUrl: `https://app.example.com`,
    adminAppUrl: `https://admin.example.com`,
    spa: true,
  }).admin
  const app = new Hono<APIContext>()
  mountAdminArea(app, {
    context,
    auth: { isAuthenticated2FA: pass },
    mutationGuards: { signedIn: pass, anonymous: pass },
    isPublicDemoAdmin: () => Promise.resolve(false),
    tokenOptions: { limitByIp: pass, limitByToken: pass, reportError: () => {} },
    passwordLimit: pass,
    blogUploadTokens: {} as AdminAreaDependencies[`blogUploadTokens`],
    blogVideos: {} as AdminAreaDependencies[`blogVideos`],
    operatorTokens: {} as AdminAreaDependencies[`operatorTokens`],
    viewAs,
  })
  return { app, context, viewAs }
}

describe(`admin area routes`, () => {
  it(`lets every admin route answer at its own address, across all the mounts`, () => {
    const hidden = hiddenRoutes(adminArea().app)
    expect(hidden, `An admin route hides another:\n${hidden.join(`\n`)}`).toEqual([])
  })

  it(`is checked with every optional module on`, () => {
    const { context, viewAs } = adminArea()
    const on = enabledAdminModules(context)
    const off = ADMIN_API_MODULES.filter((module) => !on.includes(module)).map(({ id }) => id)
    expect(
      off,
      `Turn these modules on in adminArea in apps/api/routes/admin/mount.test.ts, so their routes are checked too.`,
    ).toEqual([])
    expect(
      viewAs.routes.length,
      `Turn "view as" on in adminArea in apps/api/routes/admin/mount.test.ts, so its route is checked too.`,
    ).toBeGreaterThan(0)
  })
})

describe(`finding hidden routes`, () => {
  const answer = () => new Response()

  it(`finds the same address in two routers, across their mounts`, () => {
    const app = new Hono()
      .route(`/admin/blog`, new Hono().put(`/:postId/captions`, answer))
      .route(`/admin`, new Hono().put(`/blog/:id/captions`, answer))
    expect(hiddenRoutes(app)).toEqual([
      `PUT /admin/blog/any-value/captions never reaches /admin/blog/:id/captions: PUT /admin/blog/:postId/captions is mounted earlier and answers first. ${FIX}`,
    ])
  })

  it(`finds a route in a router that has an error handler of its own`, () => {
    const first = new Hono().onError(answer).get(`/users`, pass, answer)
    const app = new Hono().route(`/`, first).get(`/users`, answer)
    expect(hiddenRoutes(app)).toHaveLength(1)
  })

  it(`finds a fixed address behind a parameter`, () => {
    const app = new Hono().get(`/posts/:id`, answer).get(`/posts/new`, answer)
    expect(hiddenRoutes(app)).toEqual([
      `GET /posts/new never reaches /posts/new: GET /posts/:id is mounted earlier and answers first. ${FIX}`,
    ])
  })

  it(`allows a fixed address before a parameter`, () => {
    const app = new Hono().get(`/posts/new`, answer).get(`/posts/:id`, answer)
    expect(hiddenRoutes(app)).toEqual([])
  })

  for (const taken of [`captions`, `thumbnail`]) {
    it(`finds one hidden alternative of a parameter: ${taken}`, () => {
      const app = new Hono().put(`/:id/${taken}`, answer)
        .put(`/:id/:asset{captions|thumbnail}`, answer)
      expect(hiddenRoutes(app)).toEqual([
        `PUT /any-value/${taken} never reaches /:id/:asset{captions|thumbnail}: PUT /:id/${taken} is mounted earlier and answers first. ${FIX}`,
      ])
    })
  }

  it(`finds a route behind one that answers every method`, () => {
    const app = new Hono().all(`/mcp`, answer).get(`/mcp`, answer)
    expect(hiddenRoutes(app)).toHaveLength(1)
  })

  it(`finds one method taken from a route that answers every method`, () => {
    const app = new Hono().post(`/mcp`, answer).all(`/mcp`, answer)
    expect(hiddenRoutes(app)).toEqual([
      `POST /mcp never reaches /mcp: POST /mcp is mounted earlier and answers first. ${FIX}`,
    ])
  })

  it(`allows a fallback after the routes and finds a route behind it`, () => {
    const app = new Hono().get(`/users`, answer).all(`*`, answer)
    expect(hiddenRoutes(app)).toEqual([])
    expect(hiddenRoutes(new Hono().all(`*`, answer).get(`/users`, answer))).toHaveLength(1)
  })

  it(`allows two methods at one address`, () => {
    const app = new Hono().get(`/users`, answer).post(`/users`, answer)
    expect(hiddenRoutes(app)).toEqual([])
  })

  it(`allows a route with several middlewares`, () => {
    const app = new Hono().use(pass).get(`/users`, pass, pass, answer)
    expect(hiddenRoutes(app)).toEqual([])
  })

  for (const segment of [`:id{[0-9]+}`, `:id?`]) {
    it(`fails on a parameter it has no value for: ${segment}`, () => {
      const app = new Hono().get(`/users/${segment}`, answer)
      expect(() => hiddenRoutes(app)).toThrow(
        /cannot make an address for ".+" in \/users\/.+: add values that match it to segmentValues/,
      )
    })
  }
})
