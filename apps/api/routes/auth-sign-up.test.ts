import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { SignUpOutcome } from "../services/sign-up.ts"
import {
  API_URL,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
} from "../_testing/mutation-requests.ts"
import {
  createAuthRateLimits,
  SIGN_UP_CODE_MAILS_PER_ADDRESS,
  SIGN_UP_CODE_MAILS_PER_CLIENT,
  SIGN_UP_CODE_STORE,
  SIGN_UP_CODE_WINDOW_MS,
  signUpCodeBudgetKeys,
  signUpResendReserveKey,
} from "../middlewares/auth-rate-limits.ts"
import type { RateLimitStore } from "@spy4x/platform/rate-limit"
import { EMAIL_CODE_REFUSED, MAILED_CODE_DEAD } from "./auth-answers.ts"
import { SIGN_UP_CODES_TOO_MANY, SIGN_UP_EXPIRED, SIGN_UP_REQUESTED } from "./auth-sign-up.ts"
import { apiError } from "../_testing/api-error.ts"
import { signUpLabel } from "@server/auth/sign-up-requests.ts"
import { readMailSetup } from "@server/mail/mail.ts"
import { BOT_CHECK_FIELD } from "@domain/identity"
import { TEST_BOT_CHECK_TOKEN, testBotCheck } from "../_testing/bot-check.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  anonymousRoutes,
  buildApp,
  generousLimits,
  memoryStore,
  send,
  sessionRoutes,
  signUpBody,
  WAITING_SIGN_UP_ID,
  WAITING_UNTIL,
} from "../_testing/auth-routes.ts"

describe("auth routes sign up with an e-mail address", () => {
  const signUp = anonymousRoutes.find((route) => route.path === "/auth/password/sign-up")!
  const signInRoute = anonymousRoutes.find((route) => route.path === "/auth/password/check")!

  it("signs up with the address as normalizeEmail leaves it", async () => {
    const { app, logins } = buildApp(null)

    const response = await send(
      app,
      { ...signUp, body: { ...signUpBody, email: "  Ada@Example.COM " } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(200)
    expect(logins).toEqual(["ada@example.com"])
  })

  it(`names the invalid email before sign-up runs, even for an address browsers accept`, async () => {
    const { app, calls } = buildApp(null)

    for (const email of [`ada@example`, `ada`, `a`.repeat(321)]) {
      const response = await send(
        app,
        { ...signUp, body: { ...signUpBody, email } },
        sameOriginWithoutCookieHeaders,
      )
      expect(response.status).toBe(400)
      expect((await apiError(response)).fields).toEqual({
        email: email.length > 320
          ? { code: `maxLength`, values: { rule: 320 } }
          : { code: `email` },
      })
    }
    expect(calls).toEqual([])
  })

  it("refuses a sign-up without the honeypot field or with it filled with 400, mailing no code", async () => {
    const { app, calls } = buildApp(null)
    const { [HONEYPOT_FIELD_NAME]: _, ...withoutHoneypot } = signUpBody

    const missing = await send(
      app,
      { ...signUp, body: withoutHoneypot },
      sameOriginWithoutCookieHeaders,
    )
    const filled = await send(
      app,
      { ...signUp, body: { ...signUpBody, [HONEYPOT_FIELD_NAME]: "Ada" } },
      sameOriginWithoutCookieHeaders,
    )

    expect([missing.status, filled.status]).toEqual([400, 400])
    expect(calls).toEqual([])
  })

  it("hands sign-in the login as typed, so an older account's username still reaches it", async () => {
    const { app, logins } = buildApp(null)

    const response = await send(
      app,
      { ...signInRoute, body: { login: "Ada", password: "correct-horse" } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(200)
    expect(logins).toEqual(["Ada"])
  })
})

describe("auth routes prove the address before a sign-up creates anything (#142)", () => {
  const route = (path: string) => anonymousRoutes.find((candidate) => candidate.path === path)!
  const signUp = route("/auth/password/sign-up")
  const verify = route("/auth/password/sign-up/verify")
  const resend = route("/auth/password/sign-up/resend")

  it("answers a free and a taken address alike, with the same body and no session", async () => {
    const { app, calls } = buildApp(null)
    const answers = []
    for (const email of ["free@example.com", "taken@example.com"]) {
      const response = await send(
        app,
        { ...signUp, body: { ...signUpBody, email } },
        sameOriginWithoutCookieHeaders,
      )
      answers.push({ status: response.status, body: await response.text() })
    }

    expect(answers[0]).toEqual({ status: 200, body: JSON.stringify(SIGN_UP_REQUESTED) })
    expect(answers[1]).toEqual(answers[0])
    expect(calls).toEqual(["requestSignUp", "requestSignUp"])
  })

  it("refuses past one client's code budget for an address with one answer for every address", async () => {
    const { app, calls } = buildApp(null)
    const refusals = []
    for (const email of ["free@example.com", "taken@example.com"]) {
      const body = { ...signUpBody, email }
      for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
        await send(app, { ...signUp, body }, sameOriginWithoutCookieHeaders)
      }
      const refused = await send(app, { ...signUp, body }, sameOriginWithoutCookieHeaders)
      refusals.push({
        status: refused.status,
        retryAfter: refused.headers.get("retry-after"),
        // Only the request's own id may differ between the two addresses.
        body: { ...await apiError(refused), requestId: undefined },
      })
    }

    expect(refusals[0].status).toBe(429)
    expect(refusals[0].body).toMatchObject({
      code: "rate_limited",
      message: SIGN_UP_CODES_TOO_MANY,
    })
    expect(refusals[1]).toEqual(refusals[0])
    expect(calls).toEqual(Array(2 * SIGN_UP_CODE_MAILS_PER_CLIENT).fill("requestSignUp"))
  })

  /** The headers of an anonymous request from `ip`. */
  const from = (ip: string) => ({ ...sameOriginWithoutCookieHeaders, "x-real-ip": ip })

  it("leaves the address's owner a code after a stranger keeps signing the address up (#494)", async () => {
    const { app, calls } = buildApp(null)
    const stranger = []
    for (let attempt = 0; attempt <= SIGN_UP_CODE_MAILS_PER_ADDRESS; attempt++) {
      stranger.push((await send(app, signUp, from("192.0.2.1"))).status)
    }
    const owner = await send(app, signUp, from("198.51.100.7"))

    expect(stranger).toEqual([
      ...Array(SIGN_UP_CODE_MAILS_PER_CLIENT).fill(200),
      ...Array(SIGN_UP_CODE_MAILS_PER_ADDRESS + 1 - SIGN_UP_CODE_MAILS_PER_CLIENT).fill(429),
    ])
    expect(owner.status).toBe(200)
    expect(calls).toEqual(Array(SIGN_UP_CODE_MAILS_PER_CLIENT + 1).fill("requestSignUp"))
  })

  it("counts every /64 of one IPv6 /48 as one client (#176)", async () => {
    const { app } = buildApp(null)
    const statuses = []
    for (let attempt = 0; attempt <= SIGN_UP_CODE_MAILS_PER_CLIENT; attempt++) {
      // A different /64 each time, all inside 2001:db8:1::/48, as one tunnel broker's /48 gives.
      statuses.push((await send(app, signUp, from(`2001:db8:1:${attempt + 1}::1`))).status)
    }
    const nextNetwork = await send(app, signUp, from(`2001:db8:2::1`))

    expect(statuses).toEqual([...Array(SIGN_UP_CODE_MAILS_PER_CLIENT).fill(200), 429])
    expect(nextNetwork.status).toBe(200)
  })

  it("leaves the address's owner a code after a stranger signs it up from every /64 of one /48 (#176)", async () => {
    const { app, calls } = buildApp(null)
    const stranger = []
    // More /64s than the address's whole total, so per /64 the stranger would spend all of it.
    for (let network = 1; network <= SIGN_UP_CODE_MAILS_PER_ADDRESS + 1; network++) {
      stranger.push((await send(app, signUp, from(`2001:db8:1:${network.toString(16)}::1`))).status)
    }
    const owner = await send(app, signUp, from(`2001:db8:feed::7`))

    expect(stranger.filter((status) => status === 200)).toHaveLength(SIGN_UP_CODE_MAILS_PER_CLIENT)
    expect(owner.status).toBe(200)
    expect(calls).toEqual(Array(SIGN_UP_CODE_MAILS_PER_CLIENT + 1).fill("requestSignUp"))
  })

  it("caps sign-up codes to one address from many networks together", async () => {
    const { app, calls } = buildApp(null)
    const statuses = []
    for (let network = 1; statuses.length <= SIGN_UP_CODE_MAILS_PER_ADDRESS; network++) {
      for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
        statuses.push((await send(app, signUp, from(`192.0.2.${network}`))).status)
      }
    }
    const fresh = await send(app, signUp, from("198.51.100.7"))
    const otherAddress = await send(
      app,
      { ...signUp, body: { ...signUpBody, email: "bob@example.com" } },
      from("198.51.100.7"),
    )

    expect(statuses.slice(0, SIGN_UP_CODE_MAILS_PER_ADDRESS)).toEqual(
      Array(SIGN_UP_CODE_MAILS_PER_ADDRESS).fill(200),
    )
    expect(statuses.slice(SIGN_UP_CODE_MAILS_PER_ADDRESS)).not.toContain(200)
    expect(fresh.status).toBe(429)
    expect(otherAddress.status).toBe(200)
    expect(calls).toHaveLength(SIGN_UP_CODE_MAILS_PER_ADDRESS + 1)
  })

  it("leaves a signed-in account's own code budget whole after strangers sign its address up", async () => {
    const rateLimits = createAuthRateLimits(generousLimits)
    const anonymous = buildApp(null, { rateLimits })
    for (let network = 1; network <= 4; network++) {
      for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
        await send(anonymous.app, signUp, from(`192.0.2.${network}`))
      }
    }
    const signedIn = buildApp(undefined, { rateLimits })
    const sendCode = sessionRoutes.find((candidate) => candidate.path === "/auth/email/send")!
    const response = await send(signedIn.app, sendCode, sameOriginHeaders)

    expect(response.status).toBe(200)
    expect(signedIn.mailed).toEqual(["alice@example.com"])
  })

  it("signs in the account a right code created", async () => {
    const { app } = buildApp(null)
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(200)
    expect(await response.json()).toHaveProperty("id")
  })

  it("marks the answer of a new account that already joined its invitation's group, and no other", async () => {
    for (const invitationAccepted of [true, false]) {
      const { app } = buildApp(null, {
        signIn: {
          completeSignUp: () =>
            Promise.resolve({
              outcome: SignUpOutcome.Created,
              signedIn: buildAuthData({ user: { id: 7 } }),
              invitationAccepted,
            }),
        },
      })
      const answer = await (await send(app, verify, sameOriginWithoutCookieHeaders)).json()

      expect(answer.id).toBe(7)
      expect(answer.invitationAccepted).toBe(invitationAccepted ? true : undefined)
    }
  })

  it("closes the guest's other sockets when a right code keeps the guest's account", async () => {
    const { app, emitted } = buildApp(null, {
      signIn: {
        completeSignUp: () =>
          Promise.resolve({
            outcome: SignUpOutcome.GuestKept,
            signedIn: buildAuthData({ user: { id: 7 } }),
          }),
      },
    })
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(200)
    expect(emitted.map((event) => event.data.userId)).toEqual([7])
  })

  it("tells the holder of the mailbox how the account that uses the address signs in", async () => {
    const { app } = buildApp(null, {
      signIn: {
        completeSignUp: () =>
          Promise.resolve({
            outcome: SignUpOutcome.AccountExists,
            email: "alice@example.com",
            account: { userId: 7, password: false, providers: ["google"] },
          }),
      },
    })
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      accountExists: { email: "alice@example.com", password: false, providers: ["google"] },
    })
  })

  it("hands the sign-up a referral code, and ignores a malformed one instead of refusing", async () => {
    const valid = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
    const referrals: unknown[] = []
    const { app } = buildApp(null, {
      signIn: {
        completeSignUp: (_c, _code, _invitation, referral) => {
          referrals.push(referral)
          return Promise.resolve({ outcome: SignUpOutcome.Expired })
        },
      },
    })
    const statuses = []
    for (const referral of [valid, "not-a-code", "", "x".repeat(65), 42, undefined]) {
      const response = await send(
        app,
        { ...verify, body: { code: "abcd1234", referral } },
        sameOriginWithoutCookieHeaders,
      )
      statuses.push(response.status)
    }

    expect(referrals).toEqual([valid, null, null, null, null, null])
    expect(statuses).toEqual([410, 410, 410, 410, 410, 410])
  })

  it("accepts a referral code on the request for a sign-up code", async () => {
    const { app } = buildApp(null)
    const response = await send(
      app,
      { ...signUp, body: { ...signUpBody, referral: "x".repeat(65) } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(200)
  })

  it("answers a wrong code with the e-mail code message", async () => {
    const { app } = buildApp(null, { succeed: false })
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(400)
    expect((await apiError(response)).message).toBe(EMAIL_CODE_REFUSED)
  })

  it("asks for a new code, with 400, when a waiting sign-up's code is used up", async () => {
    const { app } = buildApp(null, {
      signIn: { completeSignUp: () => Promise.resolve({ outcome: SignUpOutcome.DeadCode }) },
    })
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(400)
    expect((await apiError(response)).message).toBe(MAILED_CODE_DEAD)
  })

  it("answers 410 when no sign-up waits for a code", async () => {
    const { app } = buildApp(null, {
      signIn: { completeSignUp: () => Promise.resolve({ outcome: SignUpOutcome.Expired }) },
    })
    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(410)
    expect((await apiError(response)).message).toBe(SIGN_UP_EXPIRED)
  })

  it("sends no new code when no sign-up waits", async () => {
    const { app, calls } = buildApp(null, {
      signIn: { waitingSignUp: () => Promise.resolve(null) },
    })
    const response = await send(app, resend, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(410)
    expect(calls).toEqual([])
  })

  it("spends the client's sign-up code budget for the waiting address on a new code", async () => {
    const { app, calls } = buildApp(null)
    const statuses = []
    for (let mail = 0; mail <= SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
      statuses.push((await send(app, resend, sameOriginWithoutCookieHeaders)).status)
    }

    expect(statuses).toEqual([...Array(SIGN_UP_CODE_MAILS_PER_CLIENT).fill(200), 429])
    expect(calls).toEqual(Array(SIGN_UP_CODE_MAILS_PER_CLIENT).fill("resendSignUpCode"))
  })

  it("shares one client's sign-up code budget between a sign-up and its new codes", async () => {
    const { app } = buildApp(null)
    for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
      await send(app, signUp, sameOriginWithoutCookieHeaders)
    }
    const response = await send(app, resend, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(429)
  })

  it("reads back the waiting sign-up's address and label, never its id, for the page that asks for the code", async () => {
    const { app } = buildApp(null)
    const response = await app.request(`${API_URL}/auth/password/sign-up`)

    expect(await response.json()).toEqual({
      pending: {
        email: "alice@example.com",
        expiresAt: WAITING_UNTIL.toISOString(),
        label: await signUpLabel(WAITING_SIGN_UP_ID),
      },
    })
  })

  it("answers no waiting sign-up as null", async () => {
    const { app } = buildApp(null, { signIn: { waitingSignUp: () => Promise.resolve(null) } })
    const response = await app.request(`${API_URL}/auth/password/sign-up`)

    expect(await response.json()).toEqual({ pending: null })
  })
})

describe("auth routes keep a waiting sign-up one new code after strangers spend its address's total (#938)", () => {
  const route = (path: string) => anonymousRoutes.find((candidate) => candidate.path === path)!
  const signUp = route("/auth/password/sign-up")
  const resend = route("/auth/password/sign-up/resend")
  const OWNER_IP = "198.51.100.7"
  const from = (ip: string) => ({ ...sameOriginWithoutCookieHeaders, "x-real-ip": ip })
  const OTHER_REQUEST_ID = "0199f2a0-0000-7000-8000-000000000002"

  /**
   * Auth limits over in-process stores, a clock the test moves, and a way to count what the
   * sign-up store holds under a key. `failReserve` makes the store fail on any reserve key.
   */
  function limits({ failReserve = false } = {}) {
    const clock = { now: 1_000_000 }
    const stores = new Map<string, RateLimitStore>()
    const reservePrefix = `auth-sign-up-resend:`
    const store = (name: string): RateLimitStore => {
      const inner = memoryStore()
      const down = (key: string) =>
        failReserve && key.startsWith(reservePrefix)
          ? Promise.reject(new Error("valkey is down"))
          : null
      const wrapped: RateLimitStore = {
        read: (key, now) => down(key) ?? inner.read(key, now),
        write: (key, ...rest) => down(key) ?? inner.write(key, ...rest),
        delete: (key) => down(key) ?? inner.delete(key),
      }
      stores.set(name, wrapped)
      return wrapped
    }
    const rateLimits = createAuthRateLimits({ ...generousLimits, store, clock: () => clock.now })
    const held = async (key: string) =>
      (await stores.get(SIGN_UP_CODE_STORE)!.read(key, clock.now))?.length ?? 0
    return {
      rateLimits,
      clock,
      addressSpent: async () =>
        held((await signUpCodeBudgetKeys(`alice@example.com`, OWNER_IP)).address),
      reserveSpent: async (id = WAITING_SIGN_UP_ID) => held(await signUpResendReserveKey(id)),
    }
  }

  /** Strangers on networks of their own sign the address up until its total is spent. */
  async function spendAddressTotal(app: ReturnType<typeof buildApp>["app"]) {
    for (let network = 1; network <= 4; network++) {
      for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
        await send(app, signUp, from(`192.0.2.${network}`))
      }
    }
  }

  it("sends a new code from the address's total while it lasts, leaving the reserve whole", async () => {
    const { rateLimits, addressSpent, reserveSpent } = limits()
    const { app, calls } = buildApp(null, { rateLimits })

    const response = await send(app, resend, from(OWNER_IP))

    expect(response.status).toBe(200)
    expect(calls).toEqual(["resendSignUpCode"])
    expect(await addressSpent()).toBe(1)
    expect(await reserveSpent()).toBe(0)
  })

  it("refuses a new code past the client's own share and spends neither the total nor the reserve", async () => {
    const { rateLimits, addressSpent, reserveSpent } = limits()
    const { app, calls } = buildApp(null, { rateLimits })
    for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
      await send(app, resend, from(OWNER_IP))
    }
    await spendAddressTotal(app)
    const totalBefore = await addressSpent()

    const refused = await send(app, resend, from(OWNER_IP))

    expect(refused.status).toBe(429)
    expect(totalBefore).toBe(SIGN_UP_CODE_MAILS_PER_ADDRESS)
    expect(await addressSpent()).toBe(totalBefore)
    expect(await reserveSpent()).toBe(0)
    expect(calls.filter((call) => call === "resendSignUpCode")).toHaveLength(
      SIGN_UP_CODE_MAILS_PER_CLIENT,
    )
  })

  it("sends a new code from the request's reserve once the address's total is spent", async () => {
    const { rateLimits, reserveSpent } = limits()
    const { app, calls } = buildApp(null, { rateLimits })
    await spendAddressTotal(app)

    const response = await send(app, resend, from(OWNER_IP))

    expect(response.status).toBe(200)
    expect(calls.at(-1)).toBe("resendSignUpCode")
    expect(await reserveSpent()).toBe(1)
  })

  it("refuses a second new code once the total and the reserve are both spent, until the sooner frees", async () => {
    const { rateLimits, clock } = limits()
    const { app, calls } = buildApp(null, { rateLimits })
    await spendAddressTotal(app)
    // The reserve is spent ten minutes after the total, so the total frees first.
    clock.now += 10 * 60_000
    await send(app, resend, from(OWNER_IP))

    const refused = await send(app, resend, from(OWNER_IP))

    expect(refused.status).toBe(429)
    expect((await apiError(refused)).message).toBe(SIGN_UP_CODES_TOO_MANY)
    expect(refused.headers.get("retry-after")).toBe(
      String((SIGN_UP_CODE_WINDOW_MS - 10 * 60_000) / 1000),
    )
    expect(calls.filter((call) => call === "resendSignUpCode")).toHaveLength(1)
  })

  it("keeps a reserve per sign-up request, so one request's spent reserve leaves another's", async () => {
    const { rateLimits, reserveSpent } = limits()
    const first = buildApp(null, { rateLimits })
    const second = buildApp(null, {
      rateLimits,
      signIn: {
        waitingSignUp: () =>
          Promise.resolve({
            id: OTHER_REQUEST_ID,
            email: "alice@example.com",
            expiresAt: WAITING_UNTIL,
          }),
      },
    })
    await spendAddressTotal(first.app)
    await send(first.app, resend, from(OWNER_IP))
    const firstAgain = await send(first.app, resend, from(OWNER_IP))

    const response = await send(second.app, resend, from(OWNER_IP))

    expect(firstAgain.status).toBe(429)
    expect(response.status).toBe(200)
    expect(second.calls).toEqual(["resendSignUpCode"])
    expect(await reserveSpent(OTHER_REQUEST_ID)).toBe(1)
  })

  it("refuses a new code with 500 and sends none while the reserve's store is down", async () => {
    const { rateLimits } = limits({ failReserve: true })
    const { app, calls } = buildApp(null, { rateLimits })
    await spendAddressTotal(app)
    const before = calls.length

    const response = await send(app, resend, from(OWNER_IP))

    expect(response.status).toBe(500)
    expect(calls.slice(before)).toEqual([])
  })

  it("refuses a new sign-up once the address's total is spent: the reserve is for new codes only", async () => {
    const { rateLimits, reserveSpent } = limits()
    const { app, calls } = buildApp(null, { rateLimits })
    await spendAddressTotal(app)
    const before = calls.length

    const response = await send(app, signUp, from(OWNER_IP))

    expect(response.status).toBe(429)
    expect(calls.slice(before)).toEqual([])
    expect(await reserveSpent()).toBe(0)
  })
})

describe("auth routes promise no sign-up code while the server's mail is off (#3216)", () => {
  const route = (path: string) => anonymousRoutes.find((candidate) => candidate.path === path)!
  const signUp = route("/auth/password/sign-up")
  const verify = route("/auth/password/sign-up/verify")
  const resend = route("/auth/password/sign-up/resend")
  const cancel = route("/auth/password/sign-up/cancel")

  const setup = (values: Record<string, string>) =>
    readMailSetup({ get: (name: string) => values[name] })
  const mailOff = setup({ ENV: "prod" })
  const REFUSAL = {
    code: "internal",
    reason: "SIGN_UP_CODES_UNAVAILABLE",
    message: "We can't email sign-up codes right now. Try again later.",
  }

  it("refuses a sign-up with 503, creating nothing and setting no cookie", async () => {
    const { app, calls } = buildApp(null, { mail: mailOff })
    const response = await send(app, signUp, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(503)
    expect(response.headers.get("set-cookie")).toBe(null)
    expect(await apiError(response)).toMatchObject(REFUSAL)
    expect(calls).toEqual([])
  })

  it("answers every address alike, naming neither the address nor a setting", async () => {
    const { app } = buildApp(null, { mail: mailOff })
    const answers = []
    for (const email of ["free@example.com", "taken@example.com"]) {
      const response = await send(
        app,
        { ...signUp, body: { ...signUpBody, email } },
        sameOriginWithoutCookieHeaders,
      )
      const { requestId: _, ...error } = await apiError(response)
      answers.push({ status: response.status, error })
    }

    expect(answers[0]).toEqual({ status: 503, error: REFUSAL })
    expect(answers[1]).toEqual(answers[0])
  })

  it("still refuses an invalid sign-up as invalid", async () => {
    const { app } = buildApp(null, { mail: mailOff })
    const response = await send(
      app,
      { ...signUp, body: { ...signUpBody, password: "" } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe("validation")
  })

  it("refuses a sign-up before asking the bot check", async () => {
    const { botCheck, asked } = testBotCheck("pass")
    const { app } = buildApp(null, { mail: mailOff, botCheck })
    const response = await send(
      app,
      { ...signUp, body: { ...signUpBody, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(503)
    expect(asked).toEqual([])
  })

  it("refuses a guest's sign-up too, leaving the guest as it was", async () => {
    const guest = buildAuthData({ user: { guestSince: new Date("2026-10-01T08:00:00.000Z") } })
    const { app, calls } = buildApp(guest, { mail: mailOff })
    const response = await send(app, signUp, sameOriginHeaders)

    expect(response.status).toBe(503)
    expect(await apiError(response)).toMatchObject(REFUSAL)
    expect(calls).toEqual([])
  })

  it("refuses a new code with one answer, without looking for a waiting sign-up", async () => {
    const answers = []
    for (const waiting of [true, false]) {
      let reads = 0
      const { app, calls } = buildApp(null, {
        mail: mailOff,
        signIn: {
          waitingSignUp: () => {
            reads++
            return Promise.resolve(
              waiting
                ? { id: WAITING_SIGN_UP_ID, email: "alice@example.com", expiresAt: WAITING_UNTIL }
                : null,
            )
          },
        },
      })
      const response = await send(app, resend, sameOriginWithoutCookieHeaders)
      const { requestId: _, ...error } = await apiError(response)
      answers.push({ status: response.status, error, calls, reads })
    }

    expect(answers[0]).toEqual({ status: 503, error: REFUSAL, calls: [], reads: 0 })
    expect(answers[1]).toEqual(answers[0])
  })

  for (const refused of [signUp, resend]) {
    it(`spends no code budget on a refused ${refused.path}`, async () => {
      const rateLimits = createAuthRateLimits(generousLimits)
      const off = buildApp(null, { mail: mailOff, rateLimits })
      const on = buildApp(null, { rateLimits })
      const statuses = []
      for (let attempt = 0; attempt <= SIGN_UP_CODE_MAILS_PER_CLIENT; attempt++) {
        statuses.push((await send(off.app, refused, sameOriginWithoutCookieHeaders)).status)
      }
      for (let mail = 0; mail < SIGN_UP_CODE_MAILS_PER_CLIENT; mail++) {
        statuses.push((await send(on.app, refused, sameOriginWithoutCookieHeaders)).status)
      }

      expect(statuses).toEqual([
        ...Array(SIGN_UP_CODE_MAILS_PER_CLIENT + 1).fill(503),
        ...Array(SIGN_UP_CODE_MAILS_PER_CLIENT).fill(200),
      ])
    })
  }

  it("still accepts a code mailed before, and still cancels", async () => {
    const { app, calls } = buildApp(null, { mail: mailOff })
    const verified = await send(app, verify, sameOriginWithoutCookieHeaders)
    const cancelled = await send(app, cancel, sameOriginWithoutCookieHeaders)

    expect([verified.status, cancelled.status]).toEqual([200, 200])
    expect(calls).toEqual([verify.operation, cancel.operation])
  })

  const sending = {
    "in production with every SMTP setting": setup({
      ENV: "prod",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_USER: "mailer",
      SMTP_PASS: "not-a-real-password",
      SMTP_FROM: "App <hi@example.com>",
    }),
    "in development without SMTP": setup({ ENV: "dev" }),
  }
  for (const [where, mail] of Object.entries(sending)) {
    it(`mails a code and a new one ${where}`, async () => {
      const { app, calls } = buildApp(null, { mail })
      const signedUp = await send(app, signUp, sameOriginWithoutCookieHeaders)
      const resent = await send(app, resend, sameOriginWithoutCookieHeaders)

      expect([signedUp.status, resent.status]).toEqual([200, 200])
      expect(calls).toEqual([signUp.operation, resend.operation])
    })
  }
})
