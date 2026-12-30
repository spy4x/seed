import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { isSiteLanguage } from "@domain/identity"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import { NOT_FOUND_SUGGESTIONS, pathWords } from "./error-page.tsx"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"

const config = {
  apiUrl: `http://api:8000`,
  webAppOrigin: `https://www.example.com`,
  apiOrigin: `https://app.example.com`,
}
const info = {
  remoteAddr: { transport: `tcp`, hostname: `192.0.2.7`, port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

const view = (component: unknown) => component as Parameters<App<State>[`appWrapper`]>[0]

/** The site's middleware and frame with no page at all: every address is a 404, as served. */
const handler = new App<State>()
  .use(pageMiddleware(config, () => Promise.reject(new Error(`api`)), () => true))
  .appWrapper(view(AppWrapper))
  .layout(`*`, view(Layout))
  .get(`/broken`, () => {
    throw new Error(`a route failed`)
  })
  .handler()

/** The status and the server's HTML for `path`, as a visitor without JavaScript gets them. */
async function get(path: string) {
  const response = await handler(new Request(`${config.webAppOrigin}${path}`), info)
  return { status: response.status, body: await response.text() }
}

/** The links of the "Maybe you were looking for" list, best first; `[]` without the list. */
function suggestions(html: string): string[] {
  const list = html.match(/<ul[^>]*data-e2e="not-found-suggestions"[\s\S]*?<\/ul>/)?.[0] ?? ``
  return [...list.matchAll(/href="([^"]+)"/g)].map((match) => match[1])
}

/** Where the "Search the site" link goes, or `undefined` without one. */
function searchLink(html: string): string | undefined {
  const link = html.match(/<a\b[^>]*data-e2e="not-found-search"[^>]*>/)?.[0] ?? ``
  return link.match(/href="([^"]+)"/)?.[1]?.replaceAll(`&amp;`, `&`)
}

describe(`pathWords`, () => {
  it(`reads the words of a missing address`, () => {
    expect(pathWords(`/pricng`)).toBe(`pricng`)
    expect(pathWords(`/docs/file_upload.html`)).toBe(`docs file upload`)
    expect(pathWords(`/compare/ship-fast/`)).toBe(`compare ship fast`)
    expect(pathWords(`/caf%C3%A9`)).toBe(`café`)
  })

  it(`gives nothing for an address of symbols only, and keeps a malformed escape as typed`, () => {
    expect(pathWords(`/`)).toBe(``)
    expect(pathWords(`/--/%21%21/`)).toBe(``)
    expect(pathWords(`/%E0%A4%A`)).toBe(`E0 A4 A`)
  })

  it(`keeps an accent typed as a combining mark inside its word, in NFC`, () => {
    expect(pathWords(`/cafe%CC%81`)).toBe(`caf\u00e9`)
    expect(pathWords(`/caf%C3%A9`)).toBe(`caf\u00e9`)
  })

  it(`keeps an Arabic word with its vowel marks as one word`, () => {
    const word = `مَرْحَبًا`
    expect(pathWords(`/${encodeURIComponent(word)}`)).toBe(word)
  })

  it(`gives nothing for an address of a lone combining mark`, () => {
    expect(pathWords(`/%CC%81`)).toBe(``)
  })

  it(`drops a leading default-language segment only`, () => {
    expect(pathWords(`/en/pricng`)).toBe(`pricng`)
    expect(pathWords(`/en`)).toBe(``)
    expect(pathWords(`/en/`)).toBe(``)
    expect(pathWords(`/english-guide`)).toBe(`english guide`)
    expect(pathWords(`/docs/en/x`)).toBe(`docs en x`)
  })
})

describe(`the 404 page`, () => {
  it(`lists Pricing first for /pricng in its server HTML, with JavaScript off`, async () => {
    const { status, body } = await get(`/pricng`)

    expect(status).toBe(404)
    expect(body).toContain(`Page not found`)
    expect(body).toContain(`Maybe you were looking for`)
    const links = suggestions(body)
    expect(links[0]).toBe(`/pricing`)
    expect(links).toHaveLength(NOT_FOUND_SUGGESTIONS)
    expect(NOT_FOUND_SUGGESTIONS).toBe(3)
    expect(searchLink(body)).toBe(`/search?q=pricng`)
  })

  it(`suggests in the language of a prefixed address, by the page's English address`, {
    ignore: !isSiteLanguage(`es`),
  }, async () => {
    const { status, body } = await get(`/es/pricng`)

    expect(status).toBe(404)
    expect(body).toContain(`Quizás buscabas`)
    expect(suggestions(body)[0]).toBe(`/es/pricing`)
    expect(searchLink(body)).toBe(`/es/search?q=pricng`)
  })

  it(`suggests Pricing for /en/pricng and searches its words without the en prefix`, async () => {
    const { status, body } = await get(`/en/pricng`)

    expect(status).toBe(404)
    expect(suggestions(body)[0]).toBe(`/pricing`)
    expect(searchLink(body)).toBe(`/search?q=pricng`)
  })

  it(`leaves the list out when nothing matches, and still offers the search`, async () => {
    const { status, body } = await get(`/zzqqxx`)

    expect(status).toBe(404)
    expect(body).not.toContain(`Maybe you were looking for`)
    expect(body).not.toContain(`not-found-suggestions`)
    expect(searchLink(body)).toBe(`/search?q=zzqqxx`)
  })

  it(`offers the empty search page for an address with no words, under an intact heading`, async () => {
    const { status, body } = await get(`/--/%21%21`)

    expect(status).toBe(404)
    expect(body).toMatch(/<h1 id="error-title"[^>]*>Page not found<\/h1>/)
    expect(suggestions(body)).toEqual([])
    expect(searchLink(body)).toBe(`/search`)
  })

  it(`is not offered on the page of a server error`, async () => {
    const original = console.error
    console.error = () => {}
    try {
      const { status, body } = await get(`/broken`)
      expect(status).toBe(500)
      expect(searchLink(body)).toBeUndefined()
      expect(suggestions(body)).toEqual([])
    } finally {
      console.error = original
    }
  })
})
