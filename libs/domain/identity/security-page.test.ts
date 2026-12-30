import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { securityPagePath } from "./security-page.ts"

describe(`securityPagePath`, () => {
  it(`takes a path on the website`, () => {
    for (
      const [value, path] of [
        [`/security`, `/security`],
        [` /security `, `/security`],
        [`/legal/data-protection/`, `/legal/data-protection/`],
        [`/.well-known`, `/.well-known`],
        [`/a..b`, `/a..b`],
        [`/s%C3%A9curit%C3%A9`, `/s%C3%A9curit%C3%A9`],
      ]
    ) {
      expect(securityPagePath(value), value).toBe(path)
    }
  })

  it(`refuses anything that is not such a path`, () => {
    for (
      const value of [
        ``,
        `  `,
        `security`,
        `//evil.example`,
        `/\\evil.example`,
        `\\security`,
        `https://evil.example/security`,
        `javascript:alert(1)`,
        `/.`,
        `/..`,
        `/a/./b`,
        `/a/../b`,
        `/%2e%2E/b`,
        `/security?next=1`,
        `/security?`,
        `/security#top`,
        `/sec urity`,
        `/sec\nurity`,
        `/sec\turity`,
        `/sec\u0000urity`,
        `/<script>`,
        `/sécurité`,
      ]
    ) {
      expect(securityPagePath(value), JSON.stringify(value)).toBeNull()
    }
  })
})
