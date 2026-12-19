import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserMFAStatus } from "@domain/identity"
import type { LiveApiToken } from "@server/api-tokens/api-tokens.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { memoryKv } from "../../_testing/token-api-app.ts"
import type { TokenApiContext } from "../../routes/token-api.ts"
import { createGroupFileRateLimits, GROUP_EXPORTS_PER_USER } from "./file-rate-limits.ts"

function token(userId: number): LiveApiToken {
  return {
    id: `token-1`,
    userId,
    userMfa: UserMFAStatus.NOT_CONFIGURED,
    groupId: `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002`,
    access: ApiTokenAccess.READ,
  }
}

/**
 * An app behind the export budget: the `x-session-user` header signs a person in, and
 * `x-token-owner` presents a token of that person, as the session and token routes set them.
 */
function app() {
  const limits = createGroupFileRateLimits({ store: () => memoryKv() })
  return new Hono<TokenApiContext>()
    .use(async (c, next) => {
      const session = c.req.header(`x-session-user`)
      c.set(`auth`, session ? buildAuthData({ user: { id: Number(session) } }) : null)
      const owner = c.req.header(`x-token-owner`)
      if (owner) c.set(`apiToken`, token(Number(owner)))
      await next()
    })
    .get(`/export`, limits.exportByUser, (c) => c.text(`file`))
}

describe(`group export budget`, () => {
  it(`charges a token's exports to its owner, sharing the budget of their session`, async () => {
    const exports = app()
    // Each from another address and with someone else's session: only the token's owner is shared.
    for (let index = 0; index < GROUP_EXPORTS_PER_USER; index++) {
      const response = await exports.request(`/export`, {
        headers: {
          "x-token-owner": `7`,
          "x-session-user": `8`,
          "x-real-ip": `198.51.100.${index}`,
        },
      })
      expect(response.status).toBe(200)
    }
    const session = await exports.request(`/export`, { headers: { "x-session-user": `7` } })
    expect(session.status).toBe(429)
    const other = await exports.request(`/export`, { headers: { "x-session-user": `8` } })
    expect(other.status).toBe(200)
  })
})
