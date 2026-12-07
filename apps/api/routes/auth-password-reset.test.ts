import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { PasswordResetOutcome } from "../services/password-reset.ts"
import { sameOriginWithoutCookieHeaders } from "../_testing/mutation-requests.ts"
import {
  createAuthRateLimits,
  RESET_MAILS_PER_ADDRESS,
  RESET_MAILS_PER_CLIENT,
  RESET_WINDOW_MS,
} from "../middlewares/auth-rate-limits.ts"
import { MAILED_CODE_DEAD, MAILED_CODE_WRONG } from "./auth-answers.ts"
import {
  PASSWORD_RESET_REFUSED,
  PASSWORD_RESET_REQUESTED,
  PASSWORD_RESET_TOO_MANY,
} from "./auth-password-reset.ts"
import { apiError } from "../_testing/api-error.ts"
import {
  anonymousRoutes,
  brokenStore,
  buildApp,
  EMPTY_HONEYPOT,
  generousLimits,
  memoryStore,
  resetBody,
  send,
} from "../_testing/auth-routes.ts"

describe("auth routes reset a password by e-mailed code (#752)", () => {
  const forgot = anonymousRoutes.find((route) => route.path === "/auth/password/forgot")!
  const verify = anonymousRoutes.find((route) => route.path === "/auth/password/reset/verify")!
  const resend = anonymousRoutes.find((route) => route.path === "/auth/password/reset/resend")!
  const reset = anonymousRoutes.find((route) => route.path === "/auth/password/reset")!
  const json = (body: object) => ({ ...forgot, body: { ...EMPTY_HONEYPOT, ...body } })
  /** The headers of an anonymous request from `ip`, as Traefik's `X-Real-IP` names it. */
  const from = (ip: string) => ({ ...sameOriginWithoutCookieHeaders, "x-real-ip": ip })
  /** Asks for a reset code for alice@example.com from `ip`. */
  const ask = (app: ReturnType<typeof buildApp>["app"], ip: string) =>
    send(app, json({ email: "alice@example.com" }), from(ip))

  it("asks for the code for the address as normalizeEmail leaves it", async () => {
    const { app, queued } = buildApp(null)

    const response = await send(
      app,
      json({ email: "  Alice@Example.COM " }),
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(200)
    expect(queued).toEqual(["alice@example.com"])
  })

  it("answers with the same body whatever the address, so it tells nothing about an account", async () => {
    const { app } = buildApp(null)
    const bodies = []
    for (const email of ["alice@example.com", "nobody@example.com"]) {
      const response = await send(app, json({ email }), sameOriginWithoutCookieHeaders)
      bodies.push({ status: response.status, body: await response.json() })
    }

    expect(bodies[0]).toEqual({ status: 200, body: PASSWORD_RESET_REQUESTED })
    expect(bodies[1]).toEqual(bodies[0])
  })

  it("refuses a value that is not an e-mail address with 400 and queues nothing", async () => {
    const { app, calls } = buildApp(null)

    const response = await send(app, json({ email: "alice" }), sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })

  it("refuses a request without the honeypot field or with it filled with 400, mailing no code", async () => {
    const { app, calls } = buildApp(null)

    const missing = await send(
      app,
      { ...forgot, body: { email: "alice@example.com" } },
      sameOriginWithoutCookieHeaders,
    )
    const filled = await send(
      app,
      json({ email: "alice@example.com", [HONEYPOT_FIELD_NAME]: "alice" }),
      sameOriginWithoutCookieHeaders,
    )

    expect([missing.status, filled.status]).toEqual([400, 400])
    expect(calls).toEqual([])
  })

  it(`queues requests 1 to ${RESET_MAILS_PER_CLIENT} for an address from one client`, async () => {
    const { app, queued } = buildApp(null)
    const statuses = []
    for (let attempt = 0; attempt < RESET_MAILS_PER_CLIENT; attempt++) {
      // The case changes too: the budget belongs to the normalised address.
      const email = attempt % 2 ? "ALICE@example.com" : "alice@example.com"
      statuses.push((await send(app, json({ email }), from("192.0.2.1"))).status)
    }

    expect(statuses).toEqual(Array(RESET_MAILS_PER_CLIENT).fill(200))
    expect(queued).toEqual(Array(RESET_MAILS_PER_CLIENT).fill("alice@example.com"))
  })

  it(`answers request ${RESET_MAILS_PER_CLIENT + 1} from one client with 429 and queues nothing`, async () => {
    const { app, queued } = buildApp(null)
    for (let attempt = 0; attempt < RESET_MAILS_PER_CLIENT; attempt++) {
      await ask(app, `192.0.2.1`)
    }

    const response = await ask(app, `192.0.2.1`)

    expect(response.status).toBe(429)
    expect((await apiError(response)).message).toBe(PASSWORD_RESET_TOO_MANY)
    expect(queued).toHaveLength(RESET_MAILS_PER_CLIENT)
  })

  it("still mails the owner a code from their own network after a stranger keeps asking (#778)", async () => {
    const { app, queued } = buildApp(null)
    for (let attempt = 0; attempt < RESET_MAILS_PER_ADDRESS; attempt++) {
      await ask(app, `203.0.113.9`)
    }

    const owner = await ask(app, `198.51.100.7`)

    expect(owner.status).toBe(200)
    expect(queued).toHaveLength(RESET_MAILS_PER_CLIENT + 1)
  })

  it(`mails an address at most ${RESET_MAILS_PER_ADDRESS} codes an hour from all networks together (#778)`, async () => {
    const { app, queued } = buildApp(null)
    const statuses = []
    for (let network = 1; network <= 4; network++) {
      for (let attempt = 0; attempt < RESET_MAILS_PER_CLIENT; attempt++) {
        statuses.push((await ask(app, `192.0.2.${network}`)).status)
      }
    }

    expect(statuses).toEqual([...Array(RESET_MAILS_PER_ADDRESS).fill(200), 429, 429])
    expect(queued).toHaveLength(RESET_MAILS_PER_ADDRESS)
  })

  it("spends nothing of the address's total on a request its client's share refuses", async () => {
    const { app, queued } = buildApp(null)
    // The stranger's share allows 3; the other 7 are refused and must cost the owner nothing.
    for (let attempt = 0; attempt < RESET_MAILS_PER_ADDRESS; attempt++) {
      await ask(app, `203.0.113.9`)
    }
    const others = []
    for (let network = 1; network <= RESET_MAILS_PER_ADDRESS; network++) {
      others.push((await ask(app, `198.51.100.${network}`)).status)
    }

    const left = RESET_MAILS_PER_ADDRESS - RESET_MAILS_PER_CLIENT
    expect(others).toEqual([...Array(left).fill(200), ...Array(RESET_MAILS_PER_CLIENT).fill(429)])
    expect(queued).toHaveLength(RESET_MAILS_PER_ADDRESS)
  })

  it("counts every /64 of one IPv6 /48 as one client", async () => {
    const { app } = buildApp(null)
    const statuses = []
    for (let attempt = 0; attempt <= RESET_MAILS_PER_CLIENT; attempt++) {
      // A different /64 each time, all inside 2001:db8:1::/48.
      statuses.push((await ask(app, `2001:db8:1:${attempt + 1}::1`)).status)
    }

    expect(statuses).toEqual([...Array(RESET_MAILS_PER_CLIENT).fill(200), 429])
  })

  it("spends the client's reset budget on a new code too, and leaves other networks theirs", async () => {
    const { app, calls } = buildApp(null)
    for (let attempt = 0; attempt < RESET_MAILS_PER_CLIENT; attempt++) {
      await ask(app, `192.0.2.1`)
    }

    const sameClient = await send(app, resend, from("192.0.2.1"))
    const otherClient = await send(app, resend, from("198.51.100.7"))

    expect(sameClient.status).toBe(429)
    expect((await apiError(sameClient)).message).toBe(PASSWORD_RESET_TOO_MANY)
    expect(otherClient.status).toBe(200)
    expect(calls.filter((call) => call === "resendPasswordReset")).toHaveLength(1)
  })

  it("allows an address's codes again once the hour since the spent ones has passed", async () => {
    let now = 0
    const { app } = buildApp(null, {
      rateLimits: createAuthRateLimits({ ...generousLimits, clock: () => now }),
    })
    for (let network = 1; network <= 4; network++) {
      for (let attempt = 0; attempt < RESET_MAILS_PER_CLIENT; attempt++) {
        await ask(app, `192.0.2.${network}`)
      }
    }
    now = RESET_WINDOW_MS - 1
    const beforeHour = await ask(app, `198.51.100.7`)
    now = RESET_WINDOW_MS + 1
    const afterHour = await ask(app, `198.51.100.7`)

    expect(beforeHour.status).toBe(429)
    expect(afterHour.status).toBe(200)
  })

  it("answers the right code with the reset token", async () => {
    const { app } = buildApp(null)

    const response = await send(app, verify, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ token: "a-reset-token" })
  })

  it("answers a wrong code with 400 and a dead request with 410", async () => {
    const wrong = buildApp(null, { succeed: false })
    const dead = buildApp(null, {
      signIn: {
        verifyPasswordReset: () => Promise.resolve({ outcome: PasswordResetOutcome.Expired }),
      },
    })

    const wrongAnswer = await send(wrong.app, verify, sameOriginWithoutCookieHeaders)
    const deadAnswer = await send(dead.app, verify, sameOriginWithoutCookieHeaders)

    expect(wrongAnswer.status).toBe(400)
    expect((await apiError(wrongAnswer)).message).toBe(MAILED_CODE_WRONG)
    expect(deadAnswer.status).toBe(410)
    expect((await apiError(deadAnswer)).message).toBe(MAILED_CODE_DEAD)
  })

  it("gives each address its own reset budget", async () => {
    const { app, queued } = buildApp(null)
    for (let attempt = 0; attempt < RESET_MAILS_PER_ADDRESS; attempt++) {
      await send(app, json({ email: "alice@example.com" }), sameOriginWithoutCookieHeaders)
    }

    const other = await send(
      app,
      json({ email: "bob@example.com" }),
      sameOriginWithoutCookieHeaders,
    )

    expect(other.status).toBe(200)
    expect(queued.at(-1)).toBe("bob@example.com")
  })

  it("refuses a reset request without queueing it while the address budget's store is down", async () => {
    const { app, calls } = buildApp(null, {
      rateLimits: createAuthRateLimits({
        ...generousLimits,
        store: (name) => name === "ratelimit-reset" ? brokenStore() : memoryStore(),
      }),
    })

    const response = await send(app, forgot, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(500)
    expect(calls).toEqual([])
  })

  it("answers a token the reset refuses with 400 and says to ask for a new code", async () => {
    const { app, calls } = buildApp(null, { succeed: false })

    const response = await send(app, reset, sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(400)
    expect((await apiError(response)).message).toBe(PASSWORD_RESET_REFUSED)
    expect(calls).toEqual(["finishPasswordReset"])
  })

  it("refuses a new password shorter than 8 characters before spending the token", async () => {
    const { app, calls } = buildApp(null)

    const response = await send(
      app,
      { ...reset, body: { ...resetBody, newPassword: "short" } },
      sameOriginWithoutCookieHeaders,
    )

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })
})
