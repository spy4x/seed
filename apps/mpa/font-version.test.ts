import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { buildIdFrom, versionFontUrls } from "./font-version.ts"

describe("versionFontUrls", () => {
  it("adds the build id to a font url, quoted or not", () => {
    const css = `a{src:url("/fonts/geist-sans.var.woff2") format("woff2")}` +
      `b{src:url(/fonts/geist-mono.var.woff2)}`

    expect(versionFontUrls(css, `abc`)).toBe(
      `a{src:url("/fonts/geist-sans.var.woff2?__v=abc") format("woff2")}` +
        `b{src:url(/fonts/geist-mono.var.woff2?__v=abc)}`,
    )
  })

  it("leaves a font url that already carries a build id", () => {
    const css = `a{src:url(/fonts/geist-sans.var.woff2?__v=old)}`

    expect(versionFontUrls(css, `abc`)).toBe(css)
  })

  it("leaves a url that is not a font", () => {
    const css = `a{background:url(/shots/home.webp)}b{src:url(/fonts/readme.txt)}`

    expect(versionFontUrls(css, `abc`)).toBe(css)
  })
})

describe("buildIdFrom", () => {
  const env = (values: Record<string, string>) => (name: string) => values[name]

  it("prefers the deployment id, then the GitHub sha, then the CI commit sha", () => {
    const all = { DENO_DEPLOYMENT_ID: `d`, GITHUB_SHA: `g`, CI_COMMIT_SHA: `c` }

    expect(buildIdFrom(env(all))).toBe(`d`)
    expect(buildIdFrom(env({ GITHUB_SHA: `g`, CI_COMMIT_SHA: `c` }))).toBe(`g`)
    expect(buildIdFrom(env({ CI_COMMIT_SHA: `c` }))).toBe(`c`)
  })

  it("falls back to a time-based id that is not empty", () => {
    expect(buildIdFrom(env({}))).toMatch(/^[0-9a-z]+$/)
  })
})
