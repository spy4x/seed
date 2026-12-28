import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  adminApiTokenFilterQuery,
  API_TOKEN_NAME_MAX_LENGTH,
  ApiTokenAccess,
  ApiTokenError,
  apiTokenExpiresAt,
  APP_REDIRECT_URI_MAX_LENGTH,
  isApiTokenFormat,
  parseAdminApiTokenFilter,
  parseApiTokenCreateRequest,
  parseAppCredentialsCreateRequest,
} from "./+lib.ts"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"

function request(overrides: Record<string, unknown> = {}) {
  return {
    name: "Zapier",
    groupId,
    access: ApiTokenAccess.READ,
    expiresInDays: 90,
    password: "correct horse",
    ...overrides,
  }
}

function refusal(body: unknown): string | undefined {
  try {
    parseApiTokenCreateRequest(body)
  } catch (error) {
    if (error instanceof ApiTokenError) return error.code
    throw error
  }
}

describe("parseApiTokenCreateRequest", () => {
  it("reads a valid request and trims the name", () => {
    expect(parseApiTokenCreateRequest(request({ name: "  Zapier  " }))).toEqual(request())
  })

  it("accepts a token that never expires", () => {
    expect(parseApiTokenCreateRequest(request({ expiresInDays: null })).expiresInDays).toBe(null)
  })

  it("refuses a lifetime that is not offered", () => {
    expect(refusal(request({ expiresInDays: 7 }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ expiresInDays: undefined }))).toBe("INVALID_REQUEST")
  })

  it("refuses an unknown access level", () => {
    expect(refusal(request({ access: 3 }))).toBe("INVALID_REQUEST")
  })

  it("refuses an empty name, a blank one and one over the limit in characters", () => {
    expect(refusal(request({ name: "" }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ name: "   " }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ name: "a".repeat(API_TOKEN_NAME_MAX_LENGTH + 1) }))).toBe(
      "INVALID_REQUEST",
    )
    // Emoji are two UTF-16 units each, but one character: the limit counts characters.
    expect(
      parseApiTokenCreateRequest(request({ name: "🔑".repeat(API_TOKEN_NAME_MAX_LENGTH) })).name,
    )
      .toBe("🔑".repeat(API_TOKEN_NAME_MAX_LENGTH))
  })

  it("refuses a name Postgres cannot store", () => {
    expect(refusal(request({ name: "a\u0000b" }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ name: "a\uD800b" }))).toBe("INVALID_REQUEST")
  })

  it("refuses a name with a line break, a control character or a text-direction character", () => {
    // The name goes into the owner's mail as plain text: a line break would let it fake a line.
    for (const name of ["a\nb", "a\r\nb", "a\tb", "a\u001bb", "a\u2028b", "a\u202eb"]) {
      expect(refusal(request({ name }))).toBe("INVALID_REQUEST")
    }
    expect(parseApiTokenCreateRequest(request({ name: "Zoë's 🔑 script" })).name).toBe(
      "Zoë's 🔑 script",
    )
  })

  it("refuses a request without the password, with an empty one or one longer than a password", () => {
    const { password: _password, ...withoutPassword } = request()
    expect(refusal(withoutPassword)).toBe("INVALID_REQUEST")
    expect(refusal(request({ password: "" }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ password: "a".repeat(51) }))).toBe("INVALID_REQUEST")
    expect(parseApiTokenCreateRequest(request({ password: "a".repeat(50) })).password).toHaveLength(
      50,
    )
  })

  it("refuses a group id that is not a UUID and any extra field", () => {
    expect(refusal(request({ groupId: "personal" }))).toBe("INVALID_REQUEST")
    expect(refusal(request({ secret: "tpl_chosen" }))).toBe("INVALID_REQUEST")
  })
})

describe("isApiTokenFormat", () => {
  it("accepts the prefix and 22 base64url characters only", () => {
    expect(isApiTokenFormat("tpl_AAAAAAAAAAAAAAAAAAAA-_")).toBe(true)
    expect(isApiTokenFormat("tpl_AAAAAAAAAAAAAAAAAAAAA")).toBe(false)
    expect(isApiTokenFormat("xyz_AAAAAAAAAAAAAAAAAAAA-_")).toBe(false)
    expect(isApiTokenFormat("tpl_AAAAAAAAAAAAAAAAAAAA+/")).toBe(false)
  })
})

describe("apiTokenExpiresAt", () => {
  it("adds whole days, and never expires without them", () => {
    const now = new Date("2026-10-04T10:00:00.000Z")
    expect(apiTokenExpiresAt(now, 90)?.toISOString()).toBe("2027-01-02T10:00:00.000Z")
    expect(apiTokenExpiresAt(now, null)).toBe(null)
  })
})

describe("parseAppCredentialsCreateRequest", () => {
  const credentials = (overrides: Record<string, unknown> = {}) => ({
    name: "Gemini",
    redirectUri: "https://assistant.example.org/oauth/callback?a=1",
    password: "correct horse",
    ...overrides,
  })
  const refused = (body: unknown) => {
    try {
      parseAppCredentialsCreateRequest(body)
      return null
    } catch (error) {
      return error instanceof ApiTokenError ? error.code : error
    }
  }

  it("tidies the name, and only drops the spaces around the redirect address", () => {
    expect(parseAppCredentialsCreateRequest(credentials({ name: "  Gemini " }))).toEqual(
      credentials(),
    )
    // Apps send exactly the address they show, so it is never rewritten.
    const redirectUri = "https://Assistant.example.org"
    const parsed = parseAppCredentialsCreateRequest(credentials({ redirectUri: `${redirectUri} ` }))
    expect(parsed.redirectUri).toBe(redirectUri)
  })

  it("refuses a redirect address that is not https, holds credentials or a fragment, or is unsafe text", () => {
    for (
      const redirectUri of [
        "http://assistant.example.org/callback",
        "http://127.0.0.1:4567/callback",
        "javascript:alert(1)",
        "myapp://callback",
        "assistant.example.org/callback",
        "https:assistant.example.org/callback",
        "https://",
        "https://user:pass@assistant.example.org/callback",
        "https://user@assistant.example.org/callback",
        "https://assistant.example.org/callback#top",
        "https://assistant.example.org/callback#",
        "https://assistant.example.org\\@evil.example/",
        "https://assistant.example.org/call\nback",
        `https://assistant.example.org/${"a".repeat(APP_REDIRECT_URI_MAX_LENGTH)}`,
        "",
        7,
        undefined,
      ]
    ) {
      expect([redirectUri, refused(credentials({ redirectUri }))])
        .toEqual([redirectUri, "INVALID_REQUEST"])
    }
  })

  it("refuses a missing password, an unsafe name and any extra field", () => {
    expect(refused(credentials({ password: undefined }))).toBe("INVALID_REQUEST")
    expect(refused(credentials({ name: "a\nb" }))).toBe("INVALID_REQUEST")
    expect(refused(credentials({ name: " " }))).toBe("INVALID_REQUEST")
    expect(refused(credentials({ secret: "chosen" }))).toBe("INVALID_REQUEST")
  })
})

describe("the operator's token list filter", () => {
  it("round-trips the kind, state and page through the address, and drops an unknown kind", () => {
    const filter = { kind: "app", state: "live", page: 2 } as const
    expect(adminApiTokenFilterQuery(filter)).toBe("kind=app&state=live&page=2")
    expect(parseAdminApiTokenFilter(new URLSearchParams("kind=app&state=live&page=2")))
      .toEqual(filter)
    expect(parseAdminApiTokenFilter(new URLSearchParams("kind=stolen")))
      .toEqual({ kind: null, state: null, page: 1 })
  })
})
