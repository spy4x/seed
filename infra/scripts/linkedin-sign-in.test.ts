import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { envLines } from "./linkedin-sign-in.ts"

describe(`linkedin:sign-in`, () => {
  it(`prints the token, its expiry as ISO and the member id as env lines`, () => {
    const lines = envLines({ accessToken: `tok`, expiresAt: `2027-01-05T10:00:00.000Z` }, `m-1`)
    expect(lines).toEqual([
      `LINKEDIN_ACCESS_TOKEN=tok`,
      `LINKEDIN_TOKEN_EXPIRES_AT=2027-01-05T10:00:00.000Z`,
      `LINKEDIN_MEMBER_ID=m-1`,
    ])
  })
})
