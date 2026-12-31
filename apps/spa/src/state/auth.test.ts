import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { BOT_CHECK_FIELD, type User, UserMFAStatus } from "@domain/identity"
import type { PasskeyBrowser } from "@spy4x/platform/browser/passkey"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import {
  bootstrapSession,
  checkTotp,
  confirmProviderSignUp,
  deleteAccount,
  requestPasswordReset,
  requestSignInCode,
  resendResetCode,
  resetPassword,
  settleOwedSignOut,
  signIn,
  signInWithPasskey,
  signOut,
  signUp,
  totpConnectFinish,
  totpDisconnect,
  useFlagStorage,
  verifyResetCode,
  verifySignInCode,
  verifySignUp,
} from "./auth.ts"
import { configureAnalytics } from "../analytics.ts"
import { startPassedBotCheck } from "./bot-check-testing.ts"
import { replaceSignIn, sessionState, signOutChosen } from "./session.ts"
import { forgetReferral, keepReferral, useReferralStorage } from "./referral.ts"

const realFetch = globalThis.fetch
const user = { id: 1, firstName: "Test", lastName: "User" }

/** What the API sends for `status`: no profile while the second factor is pending. */
function body(status: number) {
  if (status === 401) return { error: "User not signed in" }
  return status === 202 ? { secondFactor: "Pending" } : user
}

/** Makes the next `/api/auth/me` answer with `status` and the user (or an error for 401). */
function meAnswers(status: number) {
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(JSON.stringify(body(status)), {
        status,
        headers: { "content-type": "application/json" },
      }),
    )
}

describe("bootstrapSession", () => {
  // Never read or write the real `localStorage`, which persists between runs.
  beforeEach(() => useFlagStorage(memoryFlags()))
  afterEach(() => {
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false, isReady: false }
  })

  it("marks the session as owing its second factor when /me answers 202", async () => {
    meAnswers(202)

    await bootstrapSession()

    expect(sessionState.value.isMfaRequired).toBe(true)
    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isReady).toBe(true)
  })

  it("clears the second-factor state when /me answers 200", async () => {
    sessionState.value = { ...sessionState.value, isMfaRequired: true }
    meAnswers(200)

    await bootstrapSession()

    expect(sessionState.value.isMfaRequired).toBe(false)
    expect(sessionState.value.user?.id).toBe(1)
  })

  it("leaves no user and no second-factor state when /me answers 401", async () => {
    meAnswers(401)

    await bootstrapSession()

    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isMfaRequired).toBe(false)
    expect(sessionState.value.isReady).toBe(true)
  })

  it("opens as the remembered user when the server cannot be reached", async () => {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(sessionState.value.user?.id).toBe(5)
    expect(sessionState.value.isReady).toBe(true)
  })

  it("signs the person out when the server cannot be reached and nobody is remembered", async () => {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

    await bootstrapSession(() => null)

    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isReady).toBe(true)
  })

  it("ignores the remembered user when the server answers 401", async () => {
    meAnswers(401)

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(sessionState.value.user).toBeNull()
  })

  // What a person meets while the API is replaced by a deploy, or struggles: none of these answers
  // says that the session ended.
  const errorAnswers = [
    { name: "a proxy's 502", status: 502, body: "<html>Bad Gateway</html>", type: "text/html" },
    { name: "a proxy's bare 404", status: 404, body: "404 page not found", type: "text/plain" },
    { name: "a 403", status: 403, body: "<html>Forbidden</html>", type: "text/html" },
    { name: "a 500", status: 500, body: "Internal Server Error", type: "text/plain" },
    {
      name: "a 429",
      status: 429,
      body: JSON.stringify({ error: "Too many requests" }),
      type: "application/json",
    },
  ]
  for (const { name, status, body, type } of errorAnswers) {
    it(`opens as the remembered user when /me answers ${name}`, async () => {
      globalThis.fetch = () =>
        Promise.resolve(new Response(body, { status, headers: { "content-type": type } }))

      await bootstrapSession(() => ({ id: 5 } as User))

      expect(sessionState.value.user?.id).toBe(5)
      expect(sessionState.value.isMfaRequired).toBe(false)
      expect(sessionState.value.isReady).toBe(true)
    })
  }

  // A 2xx that is not the API's: a maintenance page, a captive portal, a misrouted proxy.
  const strangerAnswers = [
    { name: "a 200 with a page", answer: () => new Response("<html>Back soon</html>") },
    { name: "a 200 with an empty object", answer: () => Response.json({}) },
    { name: "a 204", answer: () => new Response(null, { status: 204 }) },
  ]
  for (const { name, answer } of strangerAnswers) {
    it(`opens as the remembered user when /me answers ${name}`, async () => {
      globalThis.fetch = () => Promise.resolve(answer())

      await bootstrapSession(() => ({ id: 5 } as User))

      expect(sessionState.value.user).toEqual({ id: 5 })
      expect(sessionState.value.isReady).toBe(true)
    })

    it(`shows the sign-in page when /me answers ${name} and nobody is remembered`, async () => {
      globalThis.fetch = () => Promise.resolve(answer())

      await bootstrapSession(() => null)

      expect(sessionState.value.user).toBeNull()
      expect(sessionState.value.isReady).toBe(true)
    })
  }

  it("shows the sign-in page when /me answers 502 and nobody is remembered", async () => {
    globalThis.fetch = () => Promise.resolve(new Response("Bad Gateway", { status: 502 }))

    await bootstrapSession(() => null)

    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isReady).toBe(true)
  })
})

function memoryFlags() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

describe("a sign-out made while the server was out of reach", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
    useFlagStorage(undefined)
    sessionState.value = { ...sessionState.value, user: null, isReady: false, isMfaRequired: false }
    signOutChosen.value = false
  })

  /** The `X-Realtime-User` of each request {@link serverThat} saw, `null` where none was sent. */
  let namedUsers: (string | null)[] = []

  /** Records each request's path and named user; answers with `answer`. */
  function serverThat(answer: (path: string) => Response | Promise<never>) {
    const paths: string[] = []
    namedUsers = []
    globalThis.fetch = (input, init) => {
      const path = new URL(String(input), "http://x").pathname
      paths.push(path)
      namedUsers.push(new Headers(init?.headers).get("x-realtime-user"))
      return Promise.resolve(answer(path))
    }
    return paths
  }

  /** Flag storage holding `owed` as the owed sign-out. */
  function owing(owed: string) {
    const flags = memoryFlags()
    flags.setItem("auth:sign-out-owed", owed)
    useFlagStorage(flags)
    return flags
  }

  it("sends no sign-out when none is owed, and asks the server who is signed in", async () => {
    useFlagStorage(memoryFlags())
    const paths = serverThat(() => Response.json(user))

    await bootstrapSession()

    expect(paths).toEqual(["/api/auth/me"])
    expect(sessionState.value.user?.id).toBe(1)
  })

  it("is sent before the session is asked for, naming its user, and the person stays signed out", async () => {
    const flags = owing(`{"userId":5}`)
    const paths = serverThat(() => Response.json({ success: true }))

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(paths).toEqual(["/api/auth/sign-out"])
    expect(namedUsers).toEqual(["5"])
    expect(sessionState.value.user).toBeNull()
    expect(flags.getItem("auth:sign-out-owed")).toBeNull()
  })

  for (const pageUser of [5, 9]) {
    it(`names only its own user from a tab still showing user ${pageUser}, and keeps that tab`, async () => {
      const flags = owing(`{"userId":5}`)
      sessionState.value = { ...sessionState.value, user: { id: pageUser } as User }
      serverThat(() =>
        pageUser === 5
          ? Response.json({ success: true })
          : Response.json({ error: { code: "unauthorized", message: "no" } }, { status: 401 })
      )

      const outcome = await settleOwedSignOut()

      expect(namedUsers).toEqual(["5"])
      expect(outcome).toBe(pageUser === 5 ? "ended" : "refused")
      expect(flags.getItem("auth:sign-out-owed")).toBeNull()
      expect(sessionState.value.user?.id).toBe(pageUser)
    })
  }

  it("is dropped, ending nothing, when the session is now another user's, who stays signed in", async () => {
    const flags = owing(`{"userId":5}`)
    const paths = serverThat((path) =>
      path === "/api/auth/sign-out"
        ? Response.json({ error: { code: "unauthorized", message: "no" } }, { status: 401 })
        : Response.json({ ...user, id: 9 })
    )

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(paths).toEqual(["/api/auth/sign-out", "/api/auth/me"])
    expect(flags.getItem("auth:sign-out-owed")).toBeNull()
    expect(sessionState.value.user?.id).toBe(9)
    expect(signOutChosen.value).toBe(false)
  })

  it("is sent naming nobody when an older page stored it as the bare flag", async () => {
    const flags = owing("1")
    const paths = serverThat(() => Response.json({ success: true }))

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(paths).toEqual(["/api/auth/sign-out"])
    expect(namedUsers).toEqual([null])
    expect(sessionState.value.user).toBeNull()
    expect(flags.getItem("auth:sign-out-owed")).toBeNull()
  })

  it("is kept while the server is still unreachable, and the remembered user is not used", async () => {
    const flags = owing(`{"userId":5}`)
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(flags.getItem("auth:sign-out-owed")).toBe(`{"userId":5}`)
    expect(sessionState.value.user).toBeNull()
  })

  it("is kept when the server answers the sign-out with an error", async () => {
    const flags = owing(`{"userId":5}`)
    serverThat((path) =>
      path === "/api/auth/sign-out"
        ? Response.json({ error: "Bad Gateway" }, { status: 502 })
        : Response.json(user)
    )

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(flags.getItem("auth:sign-out-owed")).toBe(`{"userId":5}`)
    expect(sessionState.value.user).toBeNull()
  })

  it("names the user who signed out offline", async () => {
    const flags = memoryFlags()
    useFlagStorage(flags)
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    sessionState.value = { ...sessionState.value, user: { id: 5 } as User }

    await signOut()

    expect(flags.getItem("auth:sign-out-owed")).toBe(`{"userId":5}`)
  })

  it("names nobody when the sign-out is made offline during the second-factor step", async () => {
    const flags = memoryFlags()
    useFlagStorage(flags)
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: true }

    await signOut()

    expect(flags.getItem("auth:sign-out-owed")).toBe("1")
  })

  it("clears the page and owes nothing when the cookie is now another user's", async () => {
    const flags = memoryFlags()
    useFlagStorage(flags)
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    const sent: Headers[] = []
    globalThis.fetch = (_input, init) => {
      sent.push(new Headers(init?.headers))
      return Promise.resolve(
        Response.json({ error: { code: "unauthorized", message: "no" } }, { status: 401 }),
      )
    }

    await signOut()

    expect(sent[0].get("x-realtime-user")).toBe("1")
    expect(sessionState.value.user).toBeNull()
    expect(flags.getItem("auth:sign-out-owed")).toBeNull()
  })

  it("is owed when the server answers the sign-out with an error", async () => {
    const flags = memoryFlags()
    useFlagStorage(flags)
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    serverThat(() => Response.json({ error: "Bad Gateway" }, { status: 502 }))

    await signOut()

    expect(sessionState.value.user).toBeNull()
    expect(flags.getItem("auth:sign-out-owed")).toBe(`{"userId":1}`)
  })

  it("is remembered until the page closes when the browser blocks storage", async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError")
      },
    })
    try {
      useFlagStorage(undefined)
      sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
      globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

      await signOut()

      const paths = serverThat(() => Response.json({ success: true }))
      await bootstrapSession(() => ({ id: 5 } as User))
      expect(paths).toEqual(["/api/auth/sign-out"])
      expect(sessionState.value.user).toBeNull()
    } finally {
      if (real) Object.defineProperty(globalThis, "localStorage", real)
    }
  })

  it("is forgotten once the person signs in again", async () => {
    const flags = memoryFlags()
    flags.setItem("auth:sign-out-owed", "1")
    useFlagStorage(flags)
    serverThat(() => Response.json(user))

    await signIn("ada", "Passw0rd!")

    expect(flags.getItem("auth:sign-out-owed")).toBeNull()
  })
})

describe("signOut", () => {
  afterEach(() => {
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null }
  })

  it("signs the page out even when the server cannot be reached", async () => {
    useFlagStorage(memoryFlags())
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

    await signOut()

    expect(sessionState.value.user).toBeNull()
  })

  /**
   * Gives the test's `navigator` a service worker whose registration holds one push subscription.
   * `unsubscribe` answers with `settle`; the returned record says whether it was called.
   */
  function browserWithSubscription(settle: () => Promise<boolean>) {
    const record = { unsubscribed: false }
    const subscription = {
      unsubscribe: () => {
        record.unsubscribed = true
        return settle()
      },
    }
    const registration = { pushManager: { getSubscription: () => Promise.resolve(subscription) } }
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: () => Promise.resolve(registration) },
    })
    return record
  }

  /** Lets the chained promises of the push sign-out settle. */
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

  it("ends this browser's push subscription, also when the server cannot be reached", async () => {
    useFlagStorage(memoryFlags())
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    const browser = browserWithSubscription(() => Promise.resolve(true))
    try {
      await signOut()
      await settled()

      expect(browser.unsubscribed).toBe(true)
      expect(sessionState.value.user).toBeNull()
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker")
    }
  })

  it("does not wait for the browser to end its push subscription", async () => {
    useFlagStorage(memoryFlags())
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    globalThis.fetch = () => Promise.resolve(Response.json({ success: true }))
    // A push service that never answers: sign-out must finish anyway.
    const browser = browserWithSubscription(() => new Promise(() => {}))
    try {
      await signOut()
      await settled()

      expect(browser.unsubscribed).toBe(true)
      expect(sessionState.value.user).toBeNull()
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker")
    }
  })

  it("signs out when the browser refuses to read its push subscription", async () => {
    useFlagStorage(memoryFlags())
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    globalThis.fetch = () => Promise.resolve(Response.json({ success: true }))
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: () => Promise.reject(new DOMException("denied", "SecurityError")) },
    })
    try {
      await signOut()
      await settled()

      expect(sessionState.value.user).toBeNull()
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker")
    }
  })
})

describe("confirming a sign-up a provider vouched for", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  })

  /** Makes the API answer `status`, and records the method and path of each request. */
  function confirmAnswers(status: number, answer: unknown): string[] {
    const asked: string[] = []
    globalThis.fetch = (input, init) => {
      const url = new URL(String(input instanceof Request ? input.url : input), "http://x")
      asked.push(`${init?.method ?? "GET"} ${url.pathname}`)
      return Promise.resolve(
        new Response(JSON.stringify(answer), {
          status,
          headers: { "content-type": "application/json" },
        }),
      )
    }
    return asked
  }

  it("signs the page in as the account the server created", async () => {
    const asked = confirmAnswers(201, user)

    expect(await confirmProviderSignUp()).toEqual({ ok: true, mfaRequired: false })

    expect(asked).toEqual(["POST /api/auth/sign-up/confirm"])
    expect(sessionState.value.user?.id).toBe(1)
  })

  it("gives the server's reason and signs nobody in when the sign-up no longer waits", async () => {
    confirmAnswers(400, { error: "This took too long. Start again from the sign-in page." })

    const result = await confirmProviderSignUp()

    expect(result.ok).toBe(false)
    expect(result.error).toBe("This took too long. Start again from the sign-in page.")
    expect(sessionState.value.user).toBeNull()
  })
})

describe("a sign-up from an invitation link", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  })

  /** Answers every request `status` with `payload`, and records each path and JSON body sent. */
  function recording(status = 200, payload: unknown = { success: true }) {
    const sent: { path: string; body: Record<string, unknown> | null }[] = []
    globalThis.fetch = (input, init) => {
      const url = new URL(String(input instanceof Request ? input.url : input), "http://x")
      const raw = init?.body
      sent.push({ path: url.pathname, body: typeof raw === "string" ? JSON.parse(raw) : null })
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status,
          headers: { "content-type": "application/json" },
        }),
      )
    }
    return sent
  }

  it("sends the invitation with the password sign-up and its code", async () => {
    const sent = recording()
    await signUp("ann@example.com", "long-enough", "", "AbC_9")
    const verified = recording(201, user)
    await verifySignUp("aB3x_Q9k", "AbC_9")

    expect(sent[0].path).toBe("/api/auth/password/sign-up")
    expect(sent[0].body?.invitation).toBe("AbC_9")
    expect(verified[0].path).toBe("/api/auth/password/sign-up/verify")
    expect(verified[0].body).toEqual({ code: "aB3x_Q9k", invitation: "AbC_9" })
  })

  it("sends the invitation with a sign-in code, which signs up a new address", async () => {
    const sent = recording(200, {
      email: "ann@example.com",
      next: null,
      created: true,
      secondFactorPending: false,
    })
    await verifySignInCode("aB3x_Q9k", "AbC_9")

    expect(sent).toEqual([
      { path: "/api/auth/code/verify", body: { code: "aB3x_Q9k", invitation: "AbC_9" } },
    ])
  })

  it("sends the invitation with a provider's sign-up", async () => {
    const sent = recording(201, user)
    await confirmProviderSignUp("AbC_9")

    expect(sent).toEqual([{ path: "/api/auth/sign-up/confirm", body: { invitation: "AbC_9" } }])
  })

  it("says when the new account already joined the invitation's group, and keeps that out of the profile", async () => {
    recording(200, { ...user, invitationAccepted: true })
    expect(await verifySignUp("aB3x_Q9k", "AbC_9")).toEqual({ ok: true, invitationAccepted: true })
    expect(sessionState.value.user).toEqual(user)

    recording(201, { ...user, invitationAccepted: true })
    expect(await confirmProviderSignUp("AbC_9"))
      .toEqual({ ok: true, mfaRequired: false, invitationAccepted: true })
    expect(sessionState.value.user).toEqual(user)
  })

  it("sends the bot check's token with each request that mails a code, once", async () => {
    const stop = startPassedBotCheck("token-1")
    try {
      const sent = recording()
      await signUp("ann@example.com", "long-enough", "")
      await signUp("ann@example.com", "long-enough", "")
      startPassedBotCheck("token-2")
      await requestSignInCode("ann@example.com", null, "")
      startPassedBotCheck("token-3")
      await requestPasswordReset("ann@example.com", "")

      expect(sent.map(({ path, body }) => [path, body?.[BOT_CHECK_FIELD]])).toEqual([
        ["/api/auth/password/sign-up", "token-1"],
        ["/api/auth/password/sign-up", ""],
        ["/api/auth/code", "token-2"],
        ["/api/auth/password/forgot", "token-3"],
      ])
    } finally {
      stop()
    }
  })

  it("sends what the honeypot field holds with a sign-in code request", async () => {
    const sent = recording()
    await requestSignInCode("ann@example.com", null, "http://spam.example")

    expect(sent[0].body?.[HONEYPOT_FIELD_NAME]).toBe("http://spam.example")
  })

  it("sends what the honeypot field holds with a password reset request", async () => {
    const sent = recording()
    await requestPasswordReset("ann@example.com", "http://spam.example")

    expect(sent[0].body?.[HONEYPOT_FIELD_NAME]).toBe("http://spam.example")
  })

  it("sends the kept referral code with every sign-up request, and none once it is forgotten", async () => {
    const code = "0190a6f2-7c3e-7d1a-9b2c-4e5f6a7b8c9d"
    useReferralStorage(memoryFlags())
    try {
      keepReferral(code)
      const sent = recording()
      await signUp("ann@example.com", "long-enough", "")
      await verifySignUp("aB3x_Q9k")
      await verifySignInCode("aB3x_Q9k", null)
      await confirmProviderSignUp(null)
      forgetReferral()
      await confirmProviderSignUp(null)

      expect(sent.map(({ body }) => body?.referral ?? null)).toEqual([code, code, code, code, null])
      expect(sent.at(-1)).toEqual({ path: "/api/auth/sign-up/confirm", body: null })
    } finally {
      useReferralStorage(undefined)
    }
  })

  it("sends no invitation field without one", async () => {
    const sent = recording()
    await signUp("ann@example.com", "long-enough", "")
    await signUp("ann@example.com", "long-enough", "", null)
    await verifySignUp("aB3x_Q9k")
    await verifySignInCode("aB3x_Q9k", null)
    await confirmProviderSignUp(null)

    for (const { body } of sent) expect(body === null || !("invitation" in body)).toBe(true)
    expect(sent.at(-1)).toEqual({ path: "/api/auth/sign-up/confirm", body: null })
  })

  it("hands back the API's words when the server refuses a sign-up without an invitation", async () => {
    const message = "New accounts on this server are by invitation. Ask a member to invite you."
    recording(403, { error: { code: "forbidden", reason: "SIGN_UP_CLOSED", message } })

    expect(await signUp("ann@example.com", "long-enough", "")).toMatchObject({
      ok: false,
      error: message,
    })
    expect(await verifySignUp("aB3x_Q9k")).toEqual({ ok: false, error: message })
  })
})

describe("two-factor enrolment", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null }
  })

  it("marks the user's authenticator app as connected after the first code", async () => {
    sessionState.value = {
      ...sessionState.value,
      user: { ...user, mfa: UserMFAStatus.CONFIGURATION_NOT_FINISHED } as unknown as User,
    }
    const recoveryCodes = [`ABCD-EFGH-IJKL-MNOP`]
    globalThis.fetch = () => Promise.resolve(Response.json({ success: true, recoveryCodes }))

    expect(await totpConnectFinish("123456")).toEqual({ ok: true, recoveryCodes })

    expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.CONFIGURED)
  })

  it(`discards a late setup response when the signed-in account changes`, async () => {
    const reply = Promise.withResolvers<Response>()
    globalThis.fetch = () => reply.promise
    sessionState.value = { ...sessionState.value, user: user as User }
    const result = totpConnectFinish(`123456`)
    replaceSignIn({
      ...sessionState.value,
      user: { ...sessionState.value.user!, id: 2, mfa: UserMFAStatus.NOT_CONFIGURED },
    })
    reply.resolve(Response.json({ success: true, recoveryCodes: [`previous account`] }))
    expect(await result).toEqual({ ok: false })
    expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.NOT_CONFIGURED)
  })

  const otp: string = "123456"
  for (
    const [name, proof] of [
      ["password", { password: "correct-horse" }],
      ["current authenticator code", { otp }],
      ["recent passkey sign-in", {}],
    ] as const
  ) {
    it(`removes the authenticator with a ${name}`, async () => {
      sessionState.value = {
        ...sessionState.value,
        user: { ...user, mfa: UserMFAStatus.CONFIGURED } as unknown as User,
      }
      const expectedBody = JSON.stringify(proof)
      const sent: unknown[] = []
      globalThis.fetch = (_input, init) => {
        sent.push(init?.body)
        return Promise.resolve(Response.json({ success: true }))
      }

      expect(await totpDisconnect(proof)).toEqual({ ok: true })
      expect(sent).toEqual([expectedBody])
      expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.NOT_CONFIGURED)
    })
  }

  for (
    const [proof, error] of [
      [{ password: "wrong-horse" }, "Invalid password"],
      [{}, "Sign in again with your passkey"],
    ] as const
  ) {
    it(`keeps the authenticator and returns the refusal: ${error}`, async () => {
      sessionState.value = {
        ...sessionState.value,
        user: { ...user, mfa: UserMFAStatus.CONFIGURED } as unknown as User,
      }
      globalThis.fetch = () => Promise.resolve(Response.json({ error }, { status: 400 }))

      expect(await totpDisconnect(proof)).toEqual({ ok: false, error })
      expect(sessionState.value.user?.mfa).toBe(UserMFAStatus.CONFIGURED)
    })
  }
})

describe("deleteAccount", () => {
  const sent: { url: string; body: unknown }[] = []

  /** Makes every request answer `status` with `body`, and records what was sent. */
  function apiAnswers(status: number, body: unknown) {
    globalThis.fetch = (input, init) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      )
    }
  }

  beforeEach(() => {
    sent.length = 0
    sessionState.value = { ...sessionState.value, user: user as unknown as User }
  })
  afterEach(() => {
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null }
  })

  it("signs the page out and returns the day the account goes once the server accepts", async () => {
    apiAnswers(200, { success: true, deleteAfter: "2026-10-11T08:00:00.000Z" })

    const result = await deleteAccount("secret-pass", "123456")

    expect(result).toEqual({ ok: true, deleteAfter: new Date("2026-10-11T08:00:00.000Z") })
    expect(sent).toEqual([
      { url: "/api/auth/account/delete", body: { password: "secret-pass", otp: "123456" } },
    ])
    expect(sessionState.value.user).toBeNull()
  })

  it("leaves the page while still signed in, then signs it out", async () => {
    apiAnswers(200, { success: true, deleteAfter: "2026-10-11T08:00:00.000Z" })
    const signedInOnLeave: boolean[] = []

    await deleteAccount("secret-pass", undefined, () => {
      signedInOnLeave.push(sessionState.value.user !== null)
    })

    expect(signedInOnLeave).toEqual([true])
    expect(sessionState.value.user).toBeNull()
  })

  it("does not leave the page when the server refuses", async () => {
    apiAnswers(400, { error: "Invalid password" })
    let left = 0

    await deleteAccount("wrong", undefined, () => void left++)

    expect(left).toBe(0)
  })

  it("sends no code without two-factor, and keeps the session when groups block it", async () => {
    apiAnswers(409, { error: "You own groups", blockers: [] })

    const result = await deleteAccount("secret-pass")

    expect(result).toEqual({ ok: false, blocked: true, error: "You own groups" })
    expect(sent[0].body).toEqual({ password: "secret-pass" })
    expect(sessionState.value.user?.id).toBe(1)
  })

  it("keeps the session and reports the server's message when the password is refused", async () => {
    apiAnswers(400, { error: "Invalid password" })

    expect(await deleteAccount("wrong")).toEqual({
      ok: false,
      blocked: false,
      error: "Invalid password",
    })
    expect(sessionState.value.user?.id).toBe(1)
  })
})

describe("the mailed code steps (#752)", () => {
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  /** Makes every request answer `status` with the JSON `payload`. */
  function answers(status: number, payload: unknown) {
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(JSON.stringify(payload), {
          status,
          headers: { "content-type": "application/json" },
        }),
      )
  }

  it("tells a dead sign-in code apart from a wrong one, and a guest's taken address", async () => {
    answers(410, { error: { code: "not_found", message: "This code no longer works." } })
    expect(await verifySignInCode("aB3x_Q9k")).toEqual({ ok: false, dead: true })

    answers(400, { error: { code: "bad_request", message: "That code isn't right." } })
    expect(await verifySignInCode("aB3x_Q9k")).toMatchObject({
      ok: false,
      error: "That code isn't right.",
    })

    answers(200, { guestTaken: true })
    expect(await verifySignInCode("aB3x_Q9k")).toEqual({ ok: false, guestTaken: true })
  })

  it("passes on no message of a server failure, so the page shows its own", async () => {
    answers(500, {})
    expect(await verifySignInCode("aB3x_Q9k")).toEqual({ ok: false, error: undefined })
    expect(await verifyResetCode("aB3x_Q9k")).toEqual({ ok: false, error: undefined })
  })

  it("passes on no message of a server failure, and the API's words for a refusal", async () => {
    globalThis.fetch = () => Promise.resolve(new Response("Bad Gateway", { status: 502 }))
    expect(await requestSignInCode("ann@example.com", null, "")).toEqual({
      ok: false,
      error: undefined,
      field: false,
    })

    globalThis.fetch = () => Promise.resolve(Response.json({ error: "Too many" }, { status: 429 }))
    expect(await requestSignInCode("ann@example.com", null, "")).toMatchObject({
      ok: false,
      error: "Too many",
      field: false,
    })
  })

  it("hands over the reset token of a right code, and says when a code is dead", async () => {
    answers(200, { token: "reset-token" })
    expect(await verifyResetCode("aB3x_Q9k")).toEqual({ ok: true, token: "reset-token" })

    answers(410, { error: { code: "not_found", message: "This code no longer works." } })
    expect(await verifyResetCode("aB3x_Q9k")).toEqual({ ok: false, dead: true })
    expect(await resendResetCode()).toEqual({ ok: false, dead: true })
  })

  it("starts a reset again when its token is refused, but not when the password is", async () => {
    answers(400, { error: { code: "bad_request", message: "This reset no longer works." } })
    expect(await resetPassword("reset-token", "new-password")).toEqual({ ok: false, refused: true })

    answers(400, {
      error: { code: "bad_request", message: "Too short", reason: "validation" },
    })
    expect(await resetPassword("reset-token", "short")).toEqual({
      ok: false,
      error: "Some fields need fixing. Check them and try again.",
    })
  })
})

describe("which end of a session is the person's own choice", () => {
  beforeEach(() => {
    useFlagStorage(memoryFlags())
    signOutChosen.value = false
    sessionState.value = { ...sessionState.value, user: user as unknown as User }
  })
  afterEach(() => {
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    signOutChosen.value = false
    sessionState.value = { ...sessionState.value, user: null, isReady: false }
  })

  it("is a sign-out, also one the server could not be told of yet", async () => {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))

    await signOut()

    expect(signOutChosen.value).toBe(true)
  })

  it("is a sign-out owed to the server, finished at the next start", async () => {
    const flags = memoryFlags()
    flags.setItem("auth:sign-out-owed", "1")
    useFlagStorage(flags)
    globalThis.fetch = () => Promise.resolve(Response.json({ success: true }))

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(signOutChosen.value).toBe(true)
  })

  it("is an account deletion", async () => {
    globalThis.fetch = () =>
      Promise.resolve(Response.json({ success: true, deleteAfter: "2026-10-11T08:00:00.000Z" }))

    await deleteAccount("secret-pass")

    expect(signOutChosen.value).toBe(true)
  })

  it("is not a session the server ended, such as a start answered with 401", async () => {
    meAnswers(401)

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(sessionState.value.user).toBeNull()
    expect(signOutChosen.value).toBe(false)
  })
})

describe("a session that still owes its one-time code has no user", () => {
  beforeEach(() => useFlagStorage(memoryFlags()))
  afterEach(() => {
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false, isReady: false }
  })

  it("ignores the remembered user when /me answers 202", async () => {
    meAnswers(202)

    await bootstrapSession(() => ({ id: 5 } as User))

    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isMfaRequired).toBe(true)
  })

  it("leaves the user empty when the password check answers 202", async () => {
    meAnswers(202)

    const result = await signIn("ada@example.com", "secret-pass")

    expect(result).toEqual({ ok: true, mfaRequired: true })
    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isMfaRequired).toBe(true)
  })
})

describe("the signed-up event (docs/analytics.md)", () => {
  const sentEvents: string[] = []

  beforeEach(() => {
    sentEvents.length = 0
    // Deno has no page; the helper reads the host name from it.
    Object.defineProperty(globalThis, "location", {
      value: new URL("https://app.example.com/"),
      configurable: true,
    })
    configureAnalytics(
      {
        origin: "https://stats.example.com",
        websiteId: "0199f1a2-0000-7000-8000-00000000e2e0",
      },
      ((_url: string, init?: RequestInit) => {
        sentEvents.push(JSON.parse(String(init?.body)).payload.name)
        return Promise.resolve(new Response("{}"))
      }) as unknown as typeof fetch,
    )
  })

  afterEach(() => {
    configureAnalytics({})
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  })

  /** Makes the app's own API answer `status` with `payload`. */
  function apiAnswers(status: number, payload: unknown) {
    globalThis.fetch = () => Promise.resolve(Response.json(payload, { status }))
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const codeAnswer = (created: boolean) => ({
    email: "ann@example.com",
    next: null,
    created,
    secondFactorPending: false,
  })

  it("is sent when a sign-in code makes a new account", async () => {
    apiAnswers(200, codeAnswer(true))
    await verifySignInCode("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual(["signed-up"])
  })

  it("is not sent when a sign-in code signs an existing account in", async () => {
    apiAnswers(200, codeAnswer(false))
    await verifySignInCode("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual([])
  })

  it("is not sent when a sign-in code is refused", async () => {
    apiAnswers(400, { error: { code: "bad_request", message: "That code isn't right." } })
    await verifySignInCode("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual([])
  })

  it("is sent when a password sign-up's code makes the account", async () => {
    apiAnswers(201, user)
    await verifySignUp("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual(["signed-up"])
  })

  it("is not sent when the password sign-up finds an account at the address", async () => {
    apiAnswers(200, { accountExists: "password" })
    await verifySignUp("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual([])
  })

  it("is not sent when the password sign-up's code is refused", async () => {
    apiAnswers(400, { error: { code: "bad_request", message: "That code isn't right." } })
    await verifySignUp("aB3x_Q9k")
    await settle()

    expect(sentEvents).toEqual([])
  })

  it("is sent when a provider's sign-up is confirmed", async () => {
    apiAnswers(201, user)
    await confirmProviderSignUp()
    await settle()

    expect(sentEvents).toEqual(["signed-up"])
  })

  it("is not sent when the provider's sign-up is refused", async () => {
    apiAnswers(400, { error: "This took too long. Start again from the sign-in page." })
    await confirmProviderSignUp()
    await settle()

    expect(sentEvents).toEqual([])
  })

  it("is not sent for a password sign-in", async () => {
    apiAnswers(200, user)
    await signIn("ann@example.com", "long-enough")
    await settle()

    expect(sentEvents).toEqual([])
  })
})

describe("signing in while the server cannot be reached (#1690)", () => {
  const unreachable = () => Promise.reject(new TypeError("Failed to fetch"))
  let signalled: string[] = []
  /** A device that picks passkey `cred-1` and records each passkey signalled as unknown. */
  const device: PasskeyBrowser = {
    PublicKeyCredential: {
      parseCreationOptionsFromJSON: (options) =>
        options as unknown as PublicKeyCredentialCreationOptions,
      parseRequestOptionsFromJSON: (options) =>
        options as unknown as PublicKeyCredentialRequestOptions,
      signalUnknownCredential: ({ credentialId }) => {
        signalled.push(credentialId)
        return Promise.resolve()
      },
    },
    credentials: {
      create: () => Promise.resolve(null),
      get: () =>
        Promise.resolve({
          toJSON: () => ({ id: "cred-1", rawId: "cred-1", type: "public-key", response: {} }),
        }),
    },
  }
  beforeEach(() => {
    useFlagStorage(memoryFlags())
    signalled = []
  })
  afterEach(() => {
    useFlagStorage(undefined)
    globalThis.fetch = realFetch
    sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false, isReady: false }
  })

  it("answers a password sign-in as offline and leaves the session alone", async () => {
    globalThis.fetch = unreachable

    const result = await signIn("ada@example.com", "secret-pass")

    expect(result).toEqual({ ok: false, mfaRequired: false, offline: true })
    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isMfaRequired).toBe(false)
  })

  it("answers a one-time code as offline and still waits for the second factor", async () => {
    sessionState.value = { ...sessionState.value, isMfaRequired: true }
    globalThis.fetch = unreachable

    const result = await checkTotp("123456")

    expect(result).toEqual({ ok: false, offline: true })
    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.isMfaRequired).toBe(true)
  })

  it(`retries a refused recovery code on the same challenge and signs in without disabling MFA`, async () => {
    sessionState.value = { ...sessionState.value, isMfaRequired: true }
    const calls: unknown[] = []
    const signedIn = { ...user, mfa: UserMFAStatus.CONFIGURED }
    globalThis.fetch = (path, init) => {
      calls.push([String(path), init?.method, JSON.parse(String(init?.body))])
      return Promise.resolve(
        calls.length === 1
          ? Response.json({
            error: { code: `unauthorized`, reason: `CODE_INCORRECT`, message: `Invalid` },
          }, { status: 401 })
          : Response.json(signedIn),
      )
    }
    expect((await checkTotp({ code: `wrong` })).refusal?.reason).toBe(`CODE_INCORRECT`)
    expect(sessionState.value.isMfaRequired).toBe(true)
    expect(sessionState.value.user).toBeNull()
    expect(await checkTotp({ code: `ABCD-EFGH-IJKL-MNOP` })).toEqual({ ok: true })
    expect(calls).toEqual([
      [`/api/auth/totp/recover`, `POST`, { code: `wrong` }],
      [`/api/auth/totp/recover`, `POST`, { code: `ABCD-EFGH-IJKL-MNOP` }],
    ])
    expect(sessionState.value.user).toEqual(signedIn)
    expect(sessionState.value.isMfaRequired).toBe(false)
  })

  it("stays silent when the passkey options request was aborted", async () => {
    const controller = new AbortController()
    controller.abort()
    globalThis.fetch = unreachable

    const answer = await signInWithPasskey({ signal: controller.signal, browser: device })

    expect(answer).toEqual({ ok: false, cancelled: true })
  })

  it("answers as offline when the passkey options request cannot reach the server", async () => {
    globalThis.fetch = unreachable

    const answer = await signInWithPasskey({ browser: device })

    expect(answer).toEqual({ ok: false, cancelled: false, picked: false, error: "", offline: true })
  })

  it("answers as offline after a picked passkey when its check cannot reach the server", async () => {
    globalThis.fetch = (input) =>
      new URL(String(input), "http://x").pathname.endsWith("/options")
        ? Promise.resolve(Response.json({ challenge: "c", rpId: "example.com" }))
        : unreachable()

    const answer = await signInWithPasskey({ browser: device })

    expect(answer).toEqual({ ok: false, cancelled: false, picked: true, error: "", offline: true })
    expect(signalled).toEqual([])
  })

  it("signs in with a picked passkey when the server answers", async () => {
    globalThis.fetch = (input) =>
      Promise.resolve(
        new URL(String(input), "http://x").pathname.endsWith("/options")
          ? Response.json({ challenge: "c", rpId: "example.com" })
          : Response.json(user),
      )

    const answer = await signInWithPasskey({ browser: device })

    expect(answer).toEqual({ ok: true, mfaRequired: false })
    expect(sessionState.value.user?.id).toBe(1)
  })
})
