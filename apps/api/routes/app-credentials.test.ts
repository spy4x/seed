import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import {
  ApiTokenError,
  type AppCredentials,
  type AppCredentialsCreateRequest,
} from "@domain/api-tokens"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserMFAStatus } from "@domain/identity"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../_testing/mutation-requests.ts"
import { createAppCredentialsRoute } from "./app-credentials.ts"
import { PasswordLockedError } from "@server/auth/password-locked.ts"
import { apiError } from "../_testing/api-error.ts"

const id = "0190d5a0-0000-7000-8000-000000000001"
const other = "0190d5a0-0000-7000-8000-000000000002"

const credentials: AppCredentials = {
  id,
  name: "My assistant",
  redirectUri: "https://assistant.example.org/callback",
  createdAt: "2027-01-28T10:00:00.000Z",
}

const valid = {
  name: "  My assistant ",
  redirectUri: credentials.redirectUri,
  password: "correct horse",
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

function buildApp(
  auth: APIContext["Variables"]["auth"] = buildAuthData({ user: { id: 7 } }),
  refusal: ApiTokenError | PasswordLockedError | null = null,
) {
  const calls: unknown[][] = []
  const route = createAppCredentialsRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    limit: passThrough,
    passwordLimit: async (c, next) => {
      calls.push(["passwordLimit", c.req.method])
      await next()
    },
    credentials: {
      list: (userId) => (calls.push(["list", userId]), Promise.resolve([credentials])),
      create: (_c, userId, request: AppCredentialsCreateRequest) => {
        calls.push(["create", userId, request])
        return refusal
          ? Promise.reject(refusal)
          : Promise.resolve({ credentials, secret: "shown-once" })
      },
      remove: (_c, userId, removed) => (
        calls.push(["remove", userId, removed]), Promise.resolve(removed === id)
      ),
    },
  })
  const app = mountRoute("/app-credentials", route, auth)
  const send = (method: string, path = "", body?: unknown, headers = sameOriginHeaders) =>
    app.request(`${API_URL}/app-credentials${path}`, {
      method,
      headers: { ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  return { send, calls }
}

describe("app credentials routes", () => {
  it("creates credentials for the signed-in person and answers the secret once, uncached, with 201", async () => {
    const { send, calls } = buildApp()
    const response = await send("POST", "", valid)
    expect(response.status).toBe(201)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ credentials, secret: "shown-once" })
    expect(calls).toEqual([
      ["passwordLimit", "POST"],
      ["create", 7, { ...valid, name: "My assistant" }],
    ])
  })

  it("spends the password limit on a create only, never on a list or a delete", async () => {
    const { send, calls } = buildApp()
    expect(await (await send("GET")).json()).toEqual({ credentials: [credentials] })
    expect((await send("DELETE", `/${id}`)).status).toBe(200)
    expect(calls).toEqual([["list", 7], ["remove", 7, id]])
  })

  it("names each field a create request failed on, and creates nothing", async () => {
    const { send, calls } = buildApp()
    const response = await send("POST", "", {
      ...valid,
      redirectUri: "http://assistant.example.org/",
    })
    expect(response.status).toBe(400)
    const { reason, fields } = await apiError(response)
    expect([reason, Object.keys(fields ?? {})]).toEqual(["INVALID_REQUEST", ["redirectUri"]])
    expect(calls.filter(([name]) => name === "create")).toEqual([])
  })

  it("answers a wrong password with 400, a lock with 429 and the cap with 409", async () => {
    const answer = async (refusal: ApiTokenError | PasswordLockedError) => {
      const response = await buildApp(undefined, refusal).send("POST", "", valid)
      return [response.status, (await apiError(response)).reason]
    }
    expect(await answer(new ApiTokenError("PASSWORD_INVALID", "Wrong password")))
      .toEqual([400, "PASSWORD_INVALID"])
    expect(await answer(new PasswordLockedError(90_500))).toEqual([429, "PASSWORD_LOCKED"])
    expect(await answer(new ApiTokenError("TOO_MANY_CREDENTIALS", "Too many")))
      .toEqual([409, "TOO_MANY_CREDENTIALS"])
  })

  it("answers a delete of any other id with 404", async () => {
    const { send, calls } = buildApp()
    for (const path of [`/${other}`, "/not-a-uuid"]) {
      const response = await send("DELETE", path)
      expect([response.status, (await apiError(response)).reason])
        .toEqual([404, "CREDENTIALS_NOT_FOUND"])
    }
    expect(calls).toEqual([["remove", 7, other]])
  })

  it("refuses a cross-site create and delete with 403", async () => {
    const { send, calls } = buildApp()
    expect((await send("POST", "", valid, crossSiteHeaders)).status).toBe(403)
    expect((await send("DELETE", `/${id}`, undefined, crossSiteHeaders)).status).toBe(403)
    expect(calls).toEqual([])
  })

  it("answers 401 without a session, and while the session still owes its second factor", async () => {
    const signedOut = buildApp(null)
    expect((await signedOut.send("GET")).status).toBe(401)
    const pending = buildApp(buildAuthData({
      user: { mfa: UserMFAStatus.CONFIGURED },
      session: { secondFactor: SecondFactorStatus.Pending },
    }))
    expect((await pending.send("POST", "", valid)).status).toBe(401)
    expect((await pending.send("DELETE", `/${id}`)).status).toBe(401)
    expect([...signedOut.calls, ...pending.calls]).toEqual([])
  })
})
