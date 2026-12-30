import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { applyBaseMiddleware } from "@spy4x/server/request-log/base-middleware"
import type { APIContext } from "../_types.ts"
import { unhandledErrorResponse } from "../services/error-response.ts"
import { sameOriginHeaders } from "../_testing/mutation-requests.ts"
import { PROVIDER_PROOF_REQUIRED } from "./auth-answers.ts"
import { apiError } from "../_testing/api-error.ts"
import { buildApp, send, sessionRoutes } from "../_testing/auth-routes.ts"

describe("POST /auth/totp/check", () => {
  const check = { method: "POST", path: "/auth/totp/check" } as const

  it("logs a database failure and returns a generic 500 (#3333)", async () => {
    const failure = new Error("database unavailable")
    const { app: auth, failureCalls } = buildApp(undefined, {
      signIn: { checkTotp: () => Promise.reject(failure) },
    })
    const logged: unknown[] = []
    const app = new Hono<APIContext>()
    applyBaseMiddleware(app, { write: (...data) => logged.push(...data) })
    app.onError((error, c) => unhandledErrorResponse(c, error))
    app.route("/", auth)

    const response = await send(app, { ...check, body: { otp: "123456" } }, sameOriginHeaders)

    expect(response.status).toBe(500)
    expect(await apiError(response)).toEqual({
      code: "internal",
      message: "Request failed",
      requestId: "req-test-1",
    })
    expect(logged).toContain(failure)
    expect(failureCalls).toEqual(["begin"])
  })

  it("rejects a malformed code with 400 before counting or checking it", async () => {
    const { app, calls, failureCalls } = buildApp()
    const response = await send(app, { ...check, body: { otp: "12345" } }, sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({ code: "bad_request", reason: "validation" })
    expect(calls).toEqual([])
    expect(failureCalls).toEqual([])
  })
})

describe("recovery codes over HTTP", () => {
  const finish = {
    method: "POST",
    path: "/auth/totp/connect/finish",
    body: { otp: "123456" },
  } as const

  it("answers a finished set-up with the recovery codes and forbids storing the answer", async () => {
    const response = await send(buildApp().app, finish, sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      success: true,
      recoveryCodes: ["ABCD-EFGH-IJKL-MNOP"],
    })
    expect(response.headers.get("cache-control")).toBe("no-store")
  })

  it("refuses a recovery code over 64 characters with 400 before counting or checking it", async () => {
    const { app, calls, failureCalls } = buildApp()
    const recover = {
      method: "POST",
      path: "/auth/totp/recover",
      body: { code: "A".repeat(65) },
    } as const
    const response = await send(app, recover, sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({ code: "bad_request", reason: "validation" })
    expect(calls).toEqual([])
    expect(failureCalls).toEqual([])
  })
})

describe("auth routes count wrong one-time codes per user", () => {
  const otpRoutes = sessionRoutes.filter((route) =>
    ["/auth/totp/check", "/auth/totp/recover", "/auth/totp/connect/finish"].includes(route.path)
  )

  for (const route of otpRoutes) {
    it(`answers ${route.path} with 429 and Retry-After while the user is locked, without checking the code`, async () => {
      const { app, calls, failureCalls } = buildApp(undefined, { lockedForMs: 90_500 })
      const response = await send(app, route, sameOriginHeaders)

      expect(response.status).toBe(429)
      expect(response.headers.get("retry-after")).toBe("91")
      expect(failureCalls).toEqual(["begin"])
      expect(calls).toEqual([])
    })

    it(`counts the check before running it and gives the slot back after a correct ${route.path}`, async () => {
      const { app, calls, failureCalls } = buildApp(undefined, { succeed: true })
      const response = await send(app, route, sameOriginHeaders)

      expect(response.status).toBe(200)
      expect(failureCalls).toEqual(["begin", "refund"])
      expect(calls).toEqual([route.operation])
    })

    it(`records a wrong ${route.path}`, async () => {
      const { app, calls, failureCalls } = buildApp(undefined, { succeed: false })
      const response = await send(app, route, sameOriginHeaders)

      expect(response.status).toBe(route.operation === "connectTotpFinish" ? 400 : 401)
      expect((await apiError(response)).reason).toBe(`CODE_INCORRECT`)
      expect(failureCalls).toEqual(["begin", "fail"])
      expect(calls).toEqual([route.operation])
    })
  }
})

describe("auth routes ask for proof before turning two-factor off", () => {
  const disconnect = (body: unknown) => ({
    method: "POST" as const,
    path: "/auth/totp/disconnect",
    body,
  })

  const freshPasskey = {
    hasPassword: () => Promise.resolve(false),
    confirmedByPasskey: () => Promise.resolve(true),
  }

  it("turns two-factor off after a fresh passkey sign-in without a password", async () => {
    const { app, calls } = buildApp(undefined, { signIn: freshPasskey })
    const response = await send(app, disconnect({}), sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(calls).toEqual(["disconnectTotp"])
  })

  for (
    const [name, signIn, message] of [
      [
        "the account has a password",
        { confirmedByPasskey: freshPasskey.confirmedByPasskey },
        "Enter your password or the code from your authenticator app",
      ],
      [
        "only provider proof is fresh",
        {
          hasPassword: freshPasskey.hasPassword,
          confirmedByProvider: () => Promise.resolve(true),
        },
        "Enter the code from your authenticator app or, if you have a passkey, sign in again with it and retry within five minutes",
      ],
    ] as const
  ) {
    it(`refuses an empty object when ${name}`, async () => {
      const { app, calls } = buildApp(undefined, { signIn })
      const response = await send(app, disconnect({}), sameOriginHeaders)

      expect(response.status).toBe(400)
      expect((await apiError(response)).message).toBe(message)
      expect(calls).toEqual([])
    })
  }

  for (
    const [name, body] of [
      ["no body", undefined],
      ["an array", []],
      ["an unknown field", { code: "123456" }],
    ] as const
  ) {
    it(`refuses ${name} even after a fresh passkey sign-in`, async () => {
      const { app, calls } = buildApp(undefined, { signIn: freshPasskey })
      const response = await send(app, disconnect(body), sameOriginHeaders)

      expect(response.status).toBe(400)
      expect(calls).toEqual([])
    })
  }

  it("refuses a wrong password and leaves two-factor on", async () => {
    const { app, calls } = buildApp(undefined, { succeed: false, signIn: freshPasskey })
    const response = await send(app, disconnect({ password: "wrong-horse" }), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      message: "Invalid password",
      reason: `PASSWORD_INVALID`,
    })
    expect(calls).toEqual(["checkPassword"])
  })

  it("turns two-factor off for the account's password", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, disconnect({ password: "correct-horse" }), sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(calls).toEqual(["checkPassword", "disconnectTotp"])
  })

  it("turns two-factor off for a current code without asking for a password, as an account with none needs", async () => {
    const { app, calls, failureCalls } = buildApp(undefined, {
      signIn: { checkPassword: () => Promise.reject(new Error("no password was sent")) },
    })
    const response = await send(app, disconnect({ otp: "123456" }), sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(calls).toEqual(["verifyTotpCode", "disconnectTotp"])
    expect(failureCalls).toEqual(["begin", "refund"])
  })

  it("refuses a wrong code, counts it and leaves two-factor on", async () => {
    const { app, calls, failureCalls } = buildApp(undefined, {
      succeed: false,
      signIn: freshPasskey,
    })
    const response = await send(app, disconnect({ otp: "123456" }), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      message: "Code is incorrect",
      reason: `CODE_INCORRECT`,
    })
    expect(calls).toEqual(["verifyTotpCode"])
    expect(failureCalls).toEqual(["begin", "fail"])
  })

  it("refuses a code while the user is locked after wrong codes, without checking it", async () => {
    const { app, calls } = buildApp(undefined, { lockedForMs: 90_500 })
    const response = await send(app, disconnect({ otp: "123456" }), sameOriginHeaders)

    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("91")
    expect(calls).toEqual([])
  })

  it("refuses a code that is not six digits", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, disconnect({ otp: "12345" }), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })
})

describe("auth routes ask for proof before turning two-factor on (#406)", () => {
  const start = (body: unknown) => ({
    method: "POST" as const,
    path: "/auth/totp/connect/start",
    body,
  })

  it("refuses an account with a password that sends none, and starts nothing", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, start({}), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      message: "Invalid password",
      reason: `PASSWORD_INVALID`,
    })
    expect(calls).toEqual([])
  })

  it("refuses a wrong password and starts nothing", async () => {
    const { app, calls } = buildApp(undefined, { succeed: false })
    const response = await send(app, start({ password: "wrong-horse" }), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      message: "Invalid password",
      reason: `PASSWORD_INVALID`,
    })
    expect(calls).toEqual(["checkPassword"])
  })

  it("starts the set-up for the account's password", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, start({ password: "correct-horse" }), sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ qrcode: "qr", secret: "s" })
    expect(calls).toEqual(["checkPassword", "connectTotpStart"])
  })

  it("refuses an account without a password whose provider sign-in is not recent", async () => {
    const { app, calls } = buildApp(undefined, {
      signIn: { hasPassword: () => Promise.resolve(false) },
    })
    const response = await send(app, start({}), sameOriginHeaders)

    expect(response.status).toBe(400)
    expect((await apiError(response)).message).toBe(PROVIDER_PROOF_REQUIRED)
    expect(calls).toEqual([])
  })

  it("starts the set-up for an account without a password after a provider sign-in a moment ago", async () => {
    const { app, calls } = buildApp(undefined, {
      signIn: {
        hasPassword: () => Promise.resolve(false),
        confirmedByProvider: () => Promise.resolve(true),
      },
    })
    const response = await send(app, start({}), sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(calls).toEqual(["connectTotpStart"])
  })
})
