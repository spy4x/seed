import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { BLOG_IMAGE_MAX_BYTES } from "@domain/blog"
import { FilesOffError } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { apiError } from "../../_testing/api-error.ts"
import { slowBody } from "../../_testing/slow-bodies.ts"
import { OpenUploads } from "../../middlewares/open-uploads.ts"
import { unhandledErrorResponse } from "../../services/error-response.ts"
import { createAdminRoute } from "./+routes.ts"
import { type AdminBlogImages, createAdminBlogImageRoutes } from "./blog-images.ts"

const IMAGE = `019a2f6c-0c00-7000-8000-00000000b001`
const ACTOR = { userId: 7, requestId: `req-test-1` }

/** A PNG's first bytes: what the sniffer looks for. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
/** A GIF's first bytes. */
const GIF = new TextEncoder().encode(`GIF89a\u0001\u0000\u0001\u0000`)

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/** The operator area with the image routes over a fake service that records every call. */
function buildApp(
  {
    auth = operator() as APIContext["Variables"]["auth"],
    fail = null as Error | null,
    demo = false,
    widest = true,
    uploads = new OpenUploads(),
  } = {},
) {
  const calls: unknown[][] = []
  const images: AdminBlogImages = {
    add(input, actor) {
      calls.push([`add`, input.id, input.contentType, input.bytes.length, actor])
      return fail ? Promise.reject(fail) : Promise.resolve(true)
    },
    widest(id) {
      calls.push([`widest`, id])
      return Promise.resolve(
        widest ? { bytes: PNG, contentType: `image/webp`, final: id.endsWith(`1`) } : null,
      )
    },
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createAdminBlogImageRoutes({ limit: passThrough, uploads, images })],
    isPublicDemoAdmin: demo ? () => Promise.resolve(true) : undefined,
  })
  const app = mountRoute(`/admin`, route, auth)
  app.onError((error, c) => unhandledErrorResponse(c, error))
  return { app, calls }
}

function upload(
  app: ReturnType<typeof buildApp>[`app`],
  body: BodyInit,
  type: string,
  { id = IMAGE, headers = sameOriginHeaders as Record<string, string> } = {},
) {
  return app.request(`${API_URL}/admin/blog/images?id=${id}`, {
    method: `POST`,
    headers: { ...headers, "content-type": type },
    body,
  })
}

describe(`operator area: blog image routes`, () => {
  it(`stores a PNG with the operator as actor and answers 201 with its id`, async () => {
    const { app, calls } = buildApp()
    const response = await upload(app, PNG, `image/png`)

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ id: IMAGE })
    expect(calls).toEqual([[`add`, IMAGE, `image/png`, PNG.length, ACTOR]])
  })

  it(`takes one image at a time from an operator`, async () => {
    const { app } = buildApp()
    const slow = slowBody(PNG)
    const pending = upload(app, slow.body, `image/png`)
    await slow.read
    expect((await upload(app, PNG, `image/png`)).status).toBe(429)
    slow.finish()
    expect((await pending).status).toBe(201)
  })

  it(`gives up an image still arriving at the upload deadline and takes the next one`, async () => {
    const { app } = buildApp({ uploads: new OpenUploads(100) })
    expect((await upload(app, slowBody(PNG, 2000).body, `image/png`)).status).toBe(400)
    expect((await upload(app, PNG, `image/png`)).status).toBe(201)
  })

  it(`answers the same 201 to the same id again, leaving the repeat to the service`, async () => {
    const { app, calls } = buildApp()
    const first = await upload(app, PNG, `image/png`)
    const second = await upload(app, PNG, `image/png`)

    expect([first.status, second.status]).toEqual([201, 201])
    expect(await second.json()).toEqual({ id: IMAGE })
    expect(calls.map((call) => call[1])).toEqual([IMAGE, IMAGE])
  })

  for (const [type, bytes] of [[`image/gif`, GIF], [`image/svg+xml`, PNG], [`text/html`, PNG]]) {
    it(`answers 415 PHOTO_TYPE to ${type} and stores nothing`, async () => {
      const { app, calls } = buildApp()
      const response = await upload(app, bytes as BodyInit, type as string)

      expect(response.status).toBe(415)
      expect((await apiError(response)).reason).toBe(`PHOTO_TYPE`)
      expect(calls).toEqual([])
    })
  }

  it(`answers 413 PHOTO_TOO_LARGE to an image past 20 MB and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const big = new Uint8Array(BLOG_IMAGE_MAX_BYTES + 1)
    big.set(PNG)
    const response = await upload(app, big, `image/png`)

    expect(response.status).toBe(413)
    expect((await apiError(response)).reason).toBe(`PHOTO_TOO_LARGE`)
    expect(calls).toEqual([])
  })

  it(`answers 400 PHOTO_CONTENT to bytes that are not the declared type and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const html = new TextEncoder().encode(`<html><script>alert(1)</script></html>`)
    const response = await upload(app, html, `image/jpeg`)

    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe(`PHOTO_CONTENT`)
    expect(calls).toEqual([])
  })

  it(`answers 400 to an upload whose id is no UUID and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await upload(app, PNG, `image/png`, { id: `not-a-uuid` })

    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
    expect(calls).toEqual([])
  })

  it(`answers files off as 409 FILES_OFF, not a server error`, async () => {
    const { app } = buildApp({ fail: new FilesOffError() })
    const response = await upload(app, PNG, `image/png`)

    expect(response.status).toBe(409)
    expect((await apiError(response)).reason).toBe(`FILES_OFF`)
  })

  it(`answers 401 to an upload without a session and stores nothing`, async () => {
    const { app, calls } = buildApp({ auth: null })
    const response = await upload(app, PNG, `image/png`, {
      headers: sameOriginWithoutCookieHeaders,
    })

    expect(response.status).toBe(401)
    expect(calls).toEqual([])
  })

  it(`refuses the public demo's admin an upload and stores nothing`, async () => {
    const { app, calls } = buildApp({ demo: true })
    const response = await upload(app, PNG, `image/png`)

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`refuses a cross-site upload with 403 and stores nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await upload(app, PNG, `image/png`, { headers: crossSiteHeaders })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`answers 404 to a viewer and reads nothing`, async () => {
    const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
    const { app, calls } = buildApp({ auth: viewer })
    const response = await app.request(`${API_URL}/admin/blog/images/${IMAGE}`)

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
  })

  it(`serves the widest width for the preview, cached once final, never as a document`, async () => {
    const { app } = buildApp()
    const response = await app.request(`${API_URL}/admin/blog/images/${IMAGE}`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`content-type`)).toBe(`image/webp`)
    expect(response.headers.get(`content-security-policy`)).toBe(`sandbox; default-src 'none'`)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(response.headers.get(`cache-control`)).toBe(`private, max-age=86400`)
  })

  it(`does not cache the preview while wider widths are still being made`, async () => {
    const { app } = buildApp()
    const unfinished = `${IMAGE.slice(0, -1)}2`
    const response = await app.request(`${API_URL}/admin/blog/images/${unfinished}`)

    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
  })

  it(`answers 404 PHOTO_NOT_FOUND to an image with no width yet`, async () => {
    const { app } = buildApp({ widest: false })
    const response = await app.request(`${API_URL}/admin/blog/images/${IMAGE}`)

    expect(response.status).toBe(404)
    expect((await apiError(response)).reason).toBe(`PHOTO_NOT_FOUND`)
  })

  it(`answers 404 to a preview id that is no UUID and reads nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`${API_URL}/admin/blog/images/not-a-uuid`)

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
  })
})
