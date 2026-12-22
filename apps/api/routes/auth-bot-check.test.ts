import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BOT_CHECK_ACTIONS, BOT_CHECK_FIELD, BOT_CHECK_FIELD_CODE } from "@domain/identity"
import { sameOriginWithoutCookieHeaders } from "../_testing/mutation-requests.ts"
import { apiError } from "../_testing/api-error.ts"
import { TEST_BOT_CHECK_TOKEN, testBotCheck } from "../_testing/bot-check.ts"
import { anonymousRoutes, buildApp, send } from "../_testing/auth-routes.ts"

/**
 * Every anonymous auth route that mails an address nobody has proven yet, with the forms whose
 * token it takes. "Email me a code" sits on both the sign-in and the sign-up screen, so `/auth/code`
 * takes a token from either.
 */
const MAILING_ROUTES = [
  { path: `/auth/password/sign-up`, actions: [BOT_CHECK_ACTIONS.signUp] },
  { path: `/auth/code`, actions: [BOT_CHECK_ACTIONS.signInCode, BOT_CHECK_ACTIONS.signUp] },
  { path: `/auth/password/forgot`, actions: [BOT_CHECK_ACTIONS.passwordReset] },
]

const fromClient = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.9` }

for (const { path, actions } of MAILING_ROUTES) {
  const route = anonymousRoutes.find((candidate) => candidate.path === path)!
  const withToken = {
    ...route,
    body: { ...route.body as object, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN },
  }

  describe(`POST ${path} with the bot check on (${actions.join(`, `)})`, () => {
    it(`mails for a token Cloudflare passes, sending the client's address`, async () => {
      const { botCheck, asked } = testBotCheck(`pass`)
      const { app, calls } = buildApp(null, { botCheck })

      const response = await send(app, withToken, fromClient)

      expect(response.status).toBe(200)
      expect(calls).toContain(route.operation)
      expect(asked).toEqual([
        { secret: `test-secret`, response: TEST_BOT_CHECK_TOKEN, remoteip: `192.0.2.9` },
      ])
    })

    it(`accepts a live token solved on its own forms only`, async () => {
      const statuses = []
      for (const action of actions) {
        const own = buildApp(null, { botCheck: testBotCheck({ action }).botCheck })
        statuses.push((await send(own.app, withToken, fromClient)).status)
      }
      const other = buildApp(null, { botCheck: testBotCheck({ action: `elsewhere` }).botCheck })
      statuses.push((await send(other.app, withToken, fromClient)).status)

      expect(statuses).toEqual([...actions.map(() => 200), 400])
      expect(other.calls).not.toContain(route.operation)
    })

    it(`refuses a body without a token as a bad field, mailing nothing`, async () => {
      const { botCheck } = testBotCheck(`pass`)
      const { app, calls } = buildApp(null, { botCheck })

      const response = await send(app, route, fromClient)

      expect(response.status).toBe(400)
      expect((await apiError(response)).fields).toEqual({
        [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE },
      })
      expect(calls).not.toContain(route.operation)
    })

    it(`refuses a token Cloudflare fails, mailing nothing`, async () => {
      const { botCheck } = testBotCheck(`fail`)
      const { app, calls } = buildApp(null, { botCheck })

      const response = await send(app, withToken, fromClient)

      expect(response.status).toBe(400)
      expect(calls).not.toContain(route.operation)
    })

    it(`answers 503 while Cloudflare cannot be reached, mailing nothing`, async () => {
      const { botCheck } = testBotCheck(`down`)
      const { app, calls } = buildApp(null, { botCheck })

      const response = await send(app, withToken, fromClient)

      expect(response.status).toBe(503)
      expect((await apiError(response)).reason).toBe(`BOT_CHECK_UNAVAILABLE`)
      expect(calls).not.toContain(route.operation)
    })
  })
}
