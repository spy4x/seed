import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserRole } from "@domain/identity"
import { type OperatorToken, OperatorTokenError } from "@domain/operator-tokens"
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
import type { OperatorTokens } from "../../services/operator-tokens.ts"
import { createAdminRoute } from "./+routes.ts"
import { createAdminOperatorTokensRoute } from "./operator-tokens.ts"

const TOKEN_ID = `0190f5a1-0000-7000-8000-0000000000aa`
const SECRET = `tpo_AAAAAAAAAAAAAAAAAAAAAA`

const token: OperatorToken = {
  id: TOKEN_ID,
  name: `Support agent`,
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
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
  const tokens: Pick<OperatorTokens, `list` | `create` | `revoke`> = {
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
      createAdminOperatorTokensRoute({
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

const CREATE = {
  name: ` Support agent `,
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  expiresInDays: 30,
  password: `secret-password`,
}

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
    body: body === undefined || method === `GET`
      ? undefined
      : typeof body === `string`
      ? body
      : JSON.stringify(body),
  })
}

describe(`the operator token routes`, () => {
  const ROUTES = [
    [`GET`, `/admin/operator-tokens`],
    [`POST`, `/admin/operator-tokens`],
    [`DELETE`, `/admin/operator-tokens/${TOKEN_ID}`],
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
    const response = await send(app, `POST`, `/admin/operator-tokens`, CREATE)

    expect(response.status).toBe(201)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ token, secret: SECRET })
    expect(calls).toEqual([[`create`, 7, { ...CREATE, name: `Support agent` }]])
    expect(passwordChecks).toEqual([1])
  })

  it(`lists the live tokens, and never a secret or a hash`, async () => {
    const { app } = buildApp()
    const response = await send(app, `GET`, `/admin/operator-tokens`)
    const body = await response.json()

    expect(body).toEqual({ tokens: [token] })
    expect(JSON.stringify(body)).not.toContain(`tpo_`)
  })

  // One row per refused create: the body. Each answers 400 INVALID_REQUEST before the service.
  const REFUSED_CREATES: { name: string; body: unknown }[] = [
    { name: `an empty name`, body: { ...CREATE, name: `  ` } },
    { name: `a name of 61 characters`, body: { ...CREATE, name: `a`.repeat(61) } },
    { name: `the viewer role`, body: { ...CREATE, role: UserRole.VIEWER } },
    { name: `an unknown access`, body: { ...CREATE, access: 3 } },
    { name: `a lifetime not offered`, body: { ...CREATE, expiresInDays: 7 } },
    { name: `no lifetime (every token expires)`, body: { ...CREATE, expiresInDays: null } },
    { name: `no password`, body: { ...CREATE, password: undefined } },
    { name: `a body over 64 KiB`, body: JSON.stringify({ ...CREATE, name: `a`.repeat(70_000) }) },
  ]
  for (const row of REFUSED_CREATES) {
    it(`refuses a create with ${row.name}`, async () => {
      const { app, calls } = buildApp()
      const response = await send(app, `POST`, `/admin/operator-tokens`, row.body)

      expect(response.status).toBe(400)
      expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
      expect(calls).toEqual([])
    })
  }

  // One row per refusal of the service: what it throws, and the status and reason answered.
  const SERVICE_REFUSALS: { name: string; error: Error; status: number; reason: string }[] = [
    {
      name: `a wrong password`,
      error: new OperatorTokenError(`PASSWORD_INVALID`, `The password is incorrect`),
      status: 400,
      reason: `PASSWORD_INVALID`,
    },
    {
      name: `a role above the caller's`,
      error: new OperatorTokenError(`ROLE_TOO_HIGH`, `x`),
      status: 403,
      reason: `ROLE_TOO_HIGH`,
    },
    {
      name: `a locked password check`,
      error: new PasswordLockedError(60_000),
      status: 429,
      reason: `PASSWORD_LOCKED`,
    },
  ]
  for (const row of SERVICE_REFUSALS) {
    it(`answers a create with ${row.name} ${row.status} ${row.reason}`, async () => {
      const { app } = buildApp(operator(), { refusal: row.error })
      const response = await send(app, `POST`, `/admin/operator-tokens`, CREATE)

      expect(response.status).toBe(row.status)
      expect((await apiError(response)).reason).toBe(row.reason)
    })
  }

  it(`refuses the public demo's admin a create and a revoke, before the service`, async () => {
    const { app, calls } = buildApp(operator(), { demo: true })
    const created = await send(app, `POST`, `/admin/operator-tokens`, CREATE)
    const revoked = await send(app, `DELETE`, `/admin/operator-tokens/${TOKEN_ID}`)

    expect((await apiError(created)).reason).toBe(`DEMO_REFUSED`)
    expect((await apiError(revoked)).reason).toBe(`DEMO_REFUSED`)
    expect(calls).toEqual([])
  })

  it(`revokes a token for the operator and answers 204`, async () => {
    const { app, calls } = buildApp()
    const response = await send(app, `DELETE`, `/admin/operator-tokens/${TOKEN_ID}`)

    expect(response.status).toBe(204)
    expect(calls).toEqual([[`revoke`, 7, TOKEN_ID]])
  })

  // One row per refused revoke: what the service says, and the status.
  const REFUSED_REVOKES: { name: string; error: OperatorTokenError; status: number }[] = [
    {
      name: `a token nobody has`,
      error: new OperatorTokenError(`TOKEN_NOT_FOUND`, `x`),
      status: 404,
    },
    {
      name: `a token already revoked`,
      error: new OperatorTokenError(`TOKEN_ALREADY_REVOKED`, `x`),
      status: 409,
    },
  ]
  for (const row of REFUSED_REVOKES) {
    it(`answers a revoke of ${row.name} ${row.status} ${row.error.code}`, async () => {
      const { app } = buildApp(operator(), { refusal: row.error })
      const response = await send(app, `DELETE`, `/admin/operator-tokens/${TOKEN_ID}`)

      expect(response.status).toBe(row.status)
      expect((await apiError(response)).reason).toBe(row.error.code)
    })
  }

  it(`answers a revoke of an id that is no UUID 404 without asking the service`, async () => {
    const { app, calls } = buildApp()
    const response = await send(app, `DELETE`, `/admin/operator-tokens/42`)

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
  })
})
