import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { readMpaConfig } from "./config.ts"

function env(values: Record<string, string>) {
  return { get: (name: string) => values[name] }
}

describe("readMpaConfig", () => {
  const prod = {
    ENV: "prod",
    DOMAIN: "app.example.com",
    MPA_DOMAIN: "www.example.com",
    API_URL: "http://api:8000",
  }

  it("serves MPA_DOMAIN over https outside development, and keeps DOMAIN's origin for the API", () => {
    expect(readMpaConfig(env(prod))).toEqual({
      apiUrl: "http://api:8000",
      webAppOrigin: "https://www.example.com",
      apiOrigin: "https://app.example.com",
      guestMode: true,
      inviteOnly: false,
      notes: true,
      referrals: false,
    })
  })

  it("closes sign-up only for SIGN_UP=invite exactly, as the SPA reads it", () => {
    for (
      const [value, expected] of [["invite", true], ["", false], ["open", false], [
        "Invite",
        false,
      ]] as const
    ) {
      const config = readMpaConfig(env({ ...prod, SIGN_UP: value }))
      expect(!!config.inviteOnly, value).toBe(expected)
    }
    expect(!!readMpaConfig(env(prod)).inviteOnly).toBe(false)
  })

  it("names the referral reward only when referrals and billing are on, as the API reads them", () => {
    const rows: [env: string, provider: string | undefined, flag: string | undefined, boolean][] = [
      ["prod", "stripe", "true", true],
      ["prod", " stripe ", "true", false],
      ["prod", "stripe", " true ", false],
      ["dev", "stripe", "true", true],
      ["dev", "fake", "true", true],
      ["dev", undefined, "true", true],
      ["dev", "", "true", true],
      ["prod", undefined, "true", false],
      ["prod", "", "true", false],
      ["prod", "fake", "true", false],
      ["prod", "off", "true", false],
      ["dev", "off", "true", false],
      ["dev", "paddle", "true", false],
      ["prod", "stripe", undefined, false],
      ["prod", "stripe", "", false],
      ["prod", "stripe", "false", false],
      ["prod", "stripe", "yes", false],
    ]

    for (const [ENV, provider, flag, expected] of rows) {
      const values = {
        ...prod,
        ENV,
        ...(provider === undefined ? {} : { BILLING_PROVIDER: provider }),
        ...(flag === undefined ? {} : { BILLING_REFERRALS: flag }),
      }
      expect(readMpaConfig(env(values)).referrals, `${ENV} ${provider} ${flag}`).toBe(expected)
    }
  })

  it("keeps the notes on unless NOTES is false, as the API reads it", () => {
    expect(readMpaConfig(env(prod)).notes).toBe(true)
    expect(readMpaConfig(env({ ...prod, NOTES: "" })).notes).toBe(true)
    expect(readMpaConfig(env({ ...prod, NOTES: "0" })).notes).toBe(true)
    expect(readMpaConfig(env({ ...prod, NOTES: "false" })).notes).toBe(false)
  })

  it("knows the admin app's origin only while the public demo is on", () => {
    const demo = { ...prod, DEMO_MODE: "true", ADMIN_DOMAIN: "admin.example.com" }
    expect(readMpaConfig(env(demo)).demoAdminOrigin).toBe("https://admin.example.com")
    expect(readMpaConfig(env({ ...demo, DEMO_MODE: "1" })).demoAdminOrigin).toBeUndefined()
    const { ADMIN_DOMAIN: _, ...noAdmin } = demo
    expect(readMpaConfig(env(noAdmin)).demoAdminOrigin).toBeUndefined()
  })

  it("expects the browser at plain http in development", () => {
    const config = readMpaConfig(
      env({ ...prod, ENV: "dev", DOMAIN: "app.localhost:8080", MPA_DOMAIN: "www.localhost:8080" }),
    )
    expect(config.webAppOrigin).toBe("http://www.localhost:8080")
    expect(config.apiOrigin).toBe("http://app.localhost:8080")
  })

  it("refuses to start without its own host instead of taking the SPA's", () => {
    const { MPA_DOMAIN: _, ...withoutHost } = prod
    expect(() => readMpaConfig(env(withoutHost))).toThrow("MPA_DOMAIN is required")
    expect(() => readMpaConfig(env({ ...prod, MPA_DOMAIN: "" }))).toThrow("MPA_DOMAIN is required")
  })

  it("refuses an MPA_DOMAIN that carries a scheme instead of serving the host `https`", () => {
    expect(() => readMpaConfig(env({ ...prod, MPA_DOMAIN: "https://www.example.com" }))).toThrow(
      "MPA_DOMAIN must be a host",
    )
  })

  it("refuses to start without the API's address", () => {
    const { API_URL: _, ...withoutApi } = prod
    expect(() => readMpaConfig(env(withoutApi))).toThrow("API_URL is required")
  })

  it("leaves analytics off when neither Umami value is set", () => {
    expect(readMpaConfig(env(prod)).analytics).toBeUndefined()
    expect(
      readMpaConfig(env({ ...prod, MPA_UMAMI_ORIGIN: "", MPA_UMAMI_WEBSITE_ID: "" })).analytics,
    ).toBeUndefined()
  })

  it("turns analytics on with both Umami values, keeping only the origin of the address", () => {
    const config = readMpaConfig(
      env({
        ...prod,
        MPA_UMAMI_ORIGIN: "https://stats.example.com/",
        MPA_UMAMI_WEBSITE_ID: "0199f1a2-0000-7000-8000-000000000001",
      }),
    )
    expect(config.analytics).toEqual({
      origin: "https://stats.example.com",
      websiteId: "0199f1a2-0000-7000-8000-000000000001",
    })
    const address = "http://Stats.example.com:8080/path;with,delimiters"
    expect(
      readMpaConfig(env({ ...prod, MPA_UMAMI_ORIGIN: address, MPA_UMAMI_WEBSITE_ID: "id" }))
        .analytics?.origin,
    ).toBe("http://stats.example.com:8080")
  })

  it("refuses to start with only one Umami value instead of quietly counting nothing", () => {
    expect(() => readMpaConfig(env({ ...prod, MPA_UMAMI_ORIGIN: "https://stats.example.com" })))
      .toThrow("set together or not at all")
    expect(() => readMpaConfig(env({ ...prod, MPA_UMAMI_WEBSITE_ID: "0199f1a2" })))
      .toThrow("set together or not at all")
  })

  for (const separator of [";", ",", "%3B", "%2C"]) {
    it(`rejects the CSP separator ${separator} in the Umami origin`, () => {
      const origin = `https://stats${separator}test.example.com`
      expect(() =>
        readMpaConfig(env({ ...prod, MPA_UMAMI_ORIGIN: origin, MPA_UMAMI_WEBSITE_ID: "id" }))
      ).toThrow("MPA_UMAMI_ORIGIN")
    })
  }

  it("refuses a Umami origin that is not a web address", () => {
    for (const origin of ["stats.example.com", "javascript:alert(1)"]) {
      expect(() =>
        readMpaConfig(env({ ...prod, MPA_UMAMI_ORIGIN: origin, MPA_UMAMI_WEBSITE_ID: "id" }))
      ).toThrow("MPA_UMAMI_ORIGIN must be an address")
    }
  })

  it("reads the IndexNow key, and serves none without it or refuses to start with a bad one", () => {
    expect(readMpaConfig(env(prod)).indexNowKey).toBeUndefined()
    expect(readMpaConfig(env({ ...prod, INDEXNOW_KEY: "0123abcd-ef45" })).indexNowKey).toBe(
      "0123abcd-ef45",
    )
    expect(() => readMpaConfig(env({ ...prod, INDEXNOW_KEY: "bad/key" }))).toThrow(
      "INDEXNOW_KEY must be",
    )
  })

  it("reads the bot check's public site key, and leaves the check off without one", () => {
    expect(readMpaConfig(env(prod)).botCheckSiteKey).toBeUndefined()
    expect(readMpaConfig(env({ ...prod, TURNSTILE_SITE_KEY: " " })).botCheckSiteKey)
      .toBeUndefined()
    expect(readMpaConfig(env({ ...prod, TURNSTILE_SITE_KEY: " 1x00000000000000000000AA " })))
      .toMatchObject({ botCheckSiteKey: "1x00000000000000000000AA" })
  })

  it("keeps the try links on the app when DEMO_ORIGIN is empty, and keeps only the demo's origin", () => {
    expect(readMpaConfig(env(prod)).demoOrigin).toBeUndefined()
    expect(readMpaConfig(env({ ...prod, DEMO_ORIGIN: "" })).demoOrigin).toBeUndefined()
    expect(readMpaConfig(env({ ...prod, DEMO_ORIGIN: "https://Demo.example.com/" })).demoOrigin)
      .toBe("https://demo.example.com")
  })

  it("refuses to start with a DEMO_ORIGIN that is not a bare https origin", () => {
    for (
      const origin of [
        "javascript:alert(1)",
        "http://demo.example.com",
        "demo.example.com",
        "https://demo.example.com/try",
        "https://demo.example.com/?next=1",
        "https://demo.example.com/#top",
        "https://user@demo.example.com",
      ]
    ) {
      expect(() => readMpaConfig(env({ ...prod, DEMO_ORIGIN: origin })), origin).toThrow(
        "DEMO_ORIGIN must be an origin",
      )
    }
  })

  it(`turns SECURITY_CONTACT into the Contact address, and is off when it is blank`, () => {
    for (
      const [value, contact] of [
        [undefined, undefined],
        [``, undefined],
        [`  `, undefined],
        [` Security@Example.com `, `mailto:security@example.com`],
        [`a?b#c@example.com`, `mailto:a%3Fb%23c@example.com`],
        [`https://example.com/report`, `https://example.com/report`],
        [`HTTPS://Example.com`, `https://example.com/`],
      ] as const
    ) {
      const config = readMpaConfig({ get: (name) => ({ ...prod, SECURITY_CONTACT: value })[name] })
      expect(config.securityContact, String(value)).toBe(contact)
    }
  })

  it(`refuses to start with a SECURITY_CONTACT that is no email or https address`, () => {
    for (
      const value of [
        `security`,
        `mailto:security@example.com`,
        `javascript:alert(1)`,
        `http://example.com/report`,
        `https:example.com`,
        `//example.com/report`,
        `https://`,
        `https://user@example.com/report`,
        `https://user:pass@example.com/report`,
        `https://example.com/a report`,
        `https://example.com/\nContact: mailto:x@example.com`,
        `https://example.com/\u0000`,
        `https:\\\\example.com`,
        `security @example.com`,
        `security@example.com\nPolicy: x`,
        `Security <security@example.com>`,
      ]
    ) {
      expect(() => readMpaConfig(env({ ...prod, SECURITY_CONTACT: value })), value).toThrow(
        `SECURITY_CONTACT must be an email address or an https:// address`,
      )
    }
  })

  it(`reads SECURITY_PAGE as a path on the website, and refuses anything else at start`, () => {
    expect(readMpaConfig(env({ ...prod, SECURITY_PAGE: ` ` })).securityPage).toBeUndefined()
    expect(readMpaConfig(env({ ...prod, SECURITY_PAGE: `/security` })).securityPage)
      .toBe(`/security`)
    for (const value of [`security`, `//evil.example`, `https://evil.example`, `/a/../b`]) {
      expect(() => readMpaConfig(env({ ...prod, SECURITY_PAGE: value })), value).toThrow(
        `SECURITY_PAGE must be a path on the website`,
      )
    }
  })
})
