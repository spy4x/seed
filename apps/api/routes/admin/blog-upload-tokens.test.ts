import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { type BlogUploadToken, BlogVideoError } from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { apiError } from "../../_testing/api-error.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { PasswordLockedError } from "../../services/password-locked.ts"
import type { BlogUploadTokens } from "../../services/blog-upload-tokens.ts"
import { createAdminRoute } from "./+routes.ts"
import { createAdminBlogUploadTokensRoute } from "./blog-upload-tokens.ts"

const TOKEN_ID = `0190f5a1-0000-7000-8000-0000000000aa`
const SECRET = `tpu_AAAAAAAAAAAAAAAAAAAAAA`

const token: BlogUploadToken = {
  id: TOKEN_ID,
  name: `Video script`,
  createdBy: 7,
  createdAt: `2026-11-01T10:00:00.000Z`,
  expiresAt: `2026-12-01T10:00:00.000Z`,
  lastUsedAt: null,
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/** The operator area with this module, its service faked and every call recorded. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = operator(),
  { refusal = null as Error | null, demo = false } = {},
) {
  const calls: unknown[][] = []
  const passwordChecks: number[] = []
  const tokens: Pick<BlogUploadTokens, `list` | `create` | `revoke`> = {
    list: () => (calls.push([`list`]), Promise.resolve([token])),
    create: (_c, userId, request) => {
      calls.push([`create`, userId, request])
      return refusal ? Promise.reject(refusal) : Promise.resolve({ token, secret: SECRET })
    },
    revoke: (_c, operatorId, id) => {
      calls.push([`revoke`, operatorId, id])
      return refusal ? Promise.reject(refusal) : Promise.resolve()
    },
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [
      createAdminBlogUploadTokensRoute({
        limit: passThrough,
        passwordLimit: async (_c, next) => {
          passwordChecks.push(1)
          await next()
        },
        tokens,
      }),
    ],
    isPublicDemoAdmin: demo ? () => Promise.resolve(true) : undefined,
  })
  return { app: mountRoute(`/admin`, route, auth), calls, passwordChecks }
}

const CREATE = { name: ` Video script `, expiresInDays: 30, password: `secret-password` }

function send(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined || method === `GET` ? undefined : JSON.stringify(body),
  })
}

describe(`the blog upload token routes`, () => {
  const ROUTES = [
    [`GET`, `/admin/blog/upload-tokens`],
    [`POST`, `/admin/blog/upload-tokens`],
    [`DELETE`, `/admin/blog/upload-tokens/${TOKEN_ID}`],
  ] as const
  for (const [method, path] of ROUTES) {
    it(`answers 404 to a viewer and 401 without a session on ${method} ${path}`, async () => {
      const viewer = buildApp(buildAuthData({ user: { id: 7, role: UserRole.VIEWER } }))
      const signedOut = buildApp(null)

      expect((await send(viewer.app, method, path, CREATE)).status).toBe(404)
      expect(
        (await send(signedOut.app, method, path, CREATE, sameOriginWithoutCookieHeaders)).status,
      ).toBe(401)
      expect([...viewer.calls, ...signedOut.calls]).toEqual([])
    })
  }

  it(`creates a token with the trimmed name, behind the password limit, and shows the secret once without caching`, async () => {
    const { app, calls, passwordChecks } = buildApp()
    const response = await send(app, `POST`, `/admin/blog/upload-tokens`, CREATE)

    expect(response.status).toBe(201)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ token, secret: SECRET })
    expect(calls).toEqual([[`create`, 7, { ...CREATE, name: `Video script` }]])
    expect(passwordChecks).toEqual([1])
  })

  it(`lists the live tokens, and never a secret or a hash`, async () => {
    const { app } = buildApp()
    const response = await send(app, `GET`, `/admin/blog/upload-tokens`)
    const body = await response.json()

    expect(body).toEqual({ tokens: [token] })
    expect(JSON.stringify(body)).not.toContain(`tpu_`)
  })

  // One row per refused create: the body, and the reason the answer carries.
  const REFUSED_CREATES: { name: string; body: unknown; reason: string }[] = [
    { name: `an empty name`, body: { ...CREATE, name: `  ` }, reason: `INVALID_REQUEST` },
    {
      name: `a lifetime not offered`,
      body: { ...CREATE, expiresInDays: 7 },
      reason: `INVALID_REQUEST`,
    },
    {
      name: `no lifetime (every token expires)`,
      body: { ...CREATE, expiresInDays: null },
      reason: `INVALID_REQUEST`,
    },
    { name: `no password`, body: { name: `x`, expiresInDays: 30 }, reason: `INVALID_REQUEST` },
  ]
  for (const row of REFUSED_CREATES) {
    it(`refuses a create with ${row.name}`, async () => {
      const { app, calls } = buildApp()
      const response = await send(app, `POST`, `/admin/blog/upload-tokens`, row.body)

      expect(response.status).toBe(400)
      expect((await apiError(response)).reason).toBe(row.reason)
      expect(calls).toEqual([])
    })
  }

  it(`answers a wrong password 400 PASSWORD_INVALID and a locked password check 429`, async () => {
    const wrong = buildApp(operator(), {
      refusal: new BlogVideoError(`PASSWORD_INVALID`, `The password is incorrect`),
    })
    const locked = buildApp(operator(), { refusal: new PasswordLockedError(60_000) })
    const wrongResponse = await send(wrong.app, `POST`, `/admin/blog/upload-tokens`, CREATE)
    const lockedResponse = await send(locked.app, `POST`, `/admin/blog/upload-tokens`, CREATE)

    expect(wrongResponse.status).toBe(400)
    expect((await apiError(wrongResponse)).reason).toBe(`PASSWORD_INVALID`)
    expect(lockedResponse.status).toBe(429)
    expect(lockedResponse.headers.get(`retry-after`)).toBe(`60`)
  })

  it(`refuses the public demo's admin a create and a revoke, before the service`, async () => {
    const { app, calls } = buildApp(operator(), { demo: true })
    const created = await send(app, `POST`, `/admin/blog/upload-tokens`, CREATE)
    const revoked = await send(app, `DELETE`, `/admin/blog/upload-tokens/${TOKEN_ID}`)

    expect((await apiError(created)).reason).toBe(`DEMO_REFUSED`)
    expect((await apiError(revoked)).reason).toBe(`DEMO_REFUSED`)
    expect(calls).toEqual([])
  })

  it(`revokes a token for the operator and answers 204`, async () => {
    const { app, calls } = buildApp()
    const response = await send(app, `DELETE`, `/admin/blog/upload-tokens/${TOKEN_ID}`)

    expect(response.status).toBe(204)
    expect(calls).toEqual([[`revoke`, 7, TOKEN_ID]])
  })

  // One row per refused revoke: what the service says, and the status.
  const REFUSED_REVOKES: { name: string; error: BlogVideoError; status: number }[] = [
    { name: `a token nobody has`, error: new BlogVideoError(`TOKEN_NOT_FOUND`, `x`), status: 404 },
    {
      name: `a token already revoked`,
      error: new BlogVideoError(`TOKEN_ALREADY_REVOKED`, `x`),
      status: 409,
    },
  ]
  for (const row of REFUSED_REVOKES) {
    it(`answers a revoke of ${row.name} ${row.status} ${row.error.code}`, async () => {
      const { app } = buildApp(operator(), { refusal: row.error })
      const response = await send(app, `DELETE`, `/admin/blog/upload-tokens/${TOKEN_ID}`)

      expect(response.status).toBe(row.status)
      expect((await apiError(response)).reason).toBe(row.error.code)
    })
  }

  it(`answers a revoke of an id that is no UUID 404 without asking the service`, async () => {
    const { app, calls } = buildApp()
    const response = await send(app, `DELETE`, `/admin/blog/upload-tokens/42`)

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
  })
})
