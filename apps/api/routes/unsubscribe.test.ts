import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import {
  createUnsubscribeTokens,
  unsubscribeLink,
} from "@server/notifications/unsubscribe-tokens.ts"
import { createWeeklyDigestTokens } from "@server/notifications/weekly-digest.ts"
import type { APIContext } from "../_types.ts"
import { mountRoute, WEB_APP_URL } from "../_testing/mutation-requests.ts"
import { apiError } from "../_testing/api-error.ts"
import { createUnsubscribeRoute } from "./unsubscribe.ts"
import { createWeeklyDigestRoute } from "./weekly-digest.ts"

/** A throwaway secret for these tests only, shared by both kinds. */
const SETUP: SubscribersSetup = {
  secret: `unsubscribe-route-test-secret-0123456789ab`, // gitleaks:allow
  previousSecrets: [],
}

/** A second kind of mail, configured as a product would configure its own. */
const SAMPLE = {
  purpose: `sample.unsubscribe`,
  apiPath: `/api/sample/unsubscribe`,
  page: `/sample/unsubscribe`,
  linksOff: `Sample links are off`,
  maxLength: 256,
}
const DIGEST_API_PATH = `/api/weekly-digest/unsubscribe`

const sampleTokens = createUnsubscribeTokens({ setup: SETUP, ...SAMPLE })
const digestTokens = createWeeklyDigestTokens(SETUP)
const noLimit: MiddlewareHandler<APIContext> = (_c, next) => next()
/** A mail client's one-click POST (RFC 8058): no session, no browser header. */
const oneClick = {
  method: `POST`,
  body: `List-Unsubscribe=One-Click`,
  headers: { "content-type": `application/x-www-form-urlencoded` },
}

/** The sample kind and the weekly digest side by side, recording each `turnOff` as `kind:id`. */
function build({ sampleOn = true } = {}) {
  const turnedOff: string[] = []
  const app = mountRoute(
    `/sample`,
    createUnsubscribeRoute({
      tokens: sampleOn ? sampleTokens : null,
      webAppUrl: WEB_APP_URL,
      page: SAMPLE.page,
      maxLength: SAMPLE.maxLength,
      linksOff: SAMPLE.linksOff,
      tokenByIp: noLimit,
      turnOff: (userId) => Promise.resolve(void turnedOff.push(`sample:${userId}`)),
    }),
    null,
  )
  app.route(
    `/weekly-digest`,
    createWeeklyDigestRoute({
      tokens: digestTokens,
      webAppUrl: WEB_APP_URL,
      tokenByIp: noLimit,
      turnOff: (userId) => Promise.resolve(void turnedOff.push(`digest:${userId}`)),
    }),
  )
  return { app, turnedOff }
}

describe(`unsubscribe route of a second kind`, () => {
  it(`sends a person to the kind's own page and turns off the kind's own mail`, async () => {
    const { app, turnedOff } = build()
    const token = await sampleTokens.sign(7)
    const link = unsubscribeLink(WEB_APP_URL, SAMPLE.apiPath, token)

    const get = await app.request(link)
    const post = await app.request(link, oneClick)

    expect(get.status).toBe(303)
    expect(get.headers.get(`location`)).toBe(
      `${WEB_APP_URL}/sample/unsubscribe?${new URLSearchParams({ token })}`,
    )
    expect(post.status).toBe(200)
    expect(await post.json()).toEqual({ state: `done` })
    expect(turnedOff).toEqual([`sample:7`])
  })

  it(`refuses a token of the other kind signed from the same secret, both ways`, async () => {
    const { app, turnedOff } = build()
    const crossed = [
      unsubscribeLink(WEB_APP_URL, SAMPLE.apiPath, await digestTokens.sign(7)),
      unsubscribeLink(WEB_APP_URL, DIGEST_API_PATH, await sampleTokens.sign(7)),
    ]
    for (const link of crossed) {
      const response = await app.request(link, oneClick)
      expect(response.status).toBe(404)
      expect(await apiError(response)).toMatchObject({
        code: `not_found`,
        reason: `not-recognised`,
        message: `This link is not recognised.`,
      })
    }
    expect(turnedOff).toEqual([])
  })

  it(`answers 503 with the kind's own message when no secret signs its links`, async () => {
    const { app } = build({ sampleOn: false })
    const response = await app.request(
      unsubscribeLink(WEB_APP_URL, SAMPLE.apiPath, `7.x`),
      oneClick,
    )
    expect(response.status).toBe(503)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await apiError(response)).toMatchObject({ message: SAMPLE.linksOff })
  })
})
