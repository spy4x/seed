import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { App } from "@spy4x/preact-server"
import { createApi } from "./api.ts"
import { pageMiddleware } from "./middleware.ts"
import Layout from "./routes/_layout.tsx"
import AppWrapper from "./routes/_app.tsx"
import * as home from "./routes/index.tsx"
import * as translatedHome from "./routes/[lang]/index.tsx"
import Privacy from "./routes/[[lang]]/privacy.tsx"
import { handler as pictureFile } from "./routes/testimonials/pictures/[id].ts"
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

const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

/** The home page with its loader, as the file routes join them. */
const route = (module: object) => {
  const { default: component, handler } = module as { default: unknown; handler?: never }
  return { component: view(component), handler }
}

const PICTURE_ID = `0199a000-0000-7000-8000-00000000000a`
const PICTURE_SRC = `/testimonials/pictures/${PICTURE_ID}`

interface Row {
  message: string
  quoteName: string | null
  quotePictureId: string | null
}

const quote = (message: string, quoteName: string | null = null, picture = false): Row => ({
  message,
  quoteName,
  quotePictureId: picture ? PICTURE_ID : null,
})

const QUOTES = [
  quote(`First sample quote.`, `Sample One`, true),
  quote(`Second sample quote.`, `Sample Two`),
  quote(`Third sample quote.`),
]

type Answer = (signal?: AbortSignal) => Response | Promise<Response>

/** The website's home, privacy and picture routes behind its middleware, over a fake API. */
function website(list: Answer, picture: Answer = () => new Response(null, { status: 404 })) {
  const asked: string[] = []
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(new Request(input).url).pathname
    asked.push(path)
    if (path === `/api/testimonials`) return await list(init!.signal!)
    if (path.startsWith(`/api/testimonials/pictures/`)) return await picture()
    return new Response(null, { status: 404 })
  }) as typeof globalThis.fetch
  const handler = new App<State>()
    .use(pageMiddleware(config, fetch, () => false))
    .appWrapper(view(AppWrapper))
    .layout(`*`, view(Layout))
    .get(`/testimonials/pictures/:id`, pictureFile.GET!)
    .route(`/`, route(home))
    .route(`/privacy`, { component: view(Privacy) })
    .route(`/:lang`, route(translatedHome))
    .handler()
  const get = async (path: string) => {
    const response = await handler(new Request(`${config.webAppOrigin}${path}`), info)
    const body = await response.text()
    return { status: response.status, headers: response.headers, body }
  }
  return { get, asked }
}

const listing = (rows: unknown) => website(() => Response.json(rows))

/** The home page's HTML for `rows`, after checking the page answered. */
async function homeFor(rows: unknown, path = `/`): Promise<string> {
  const { status, body } = await listing(rows).get(path)
  expect(status).toBe(200)
  return body.replaceAll(`?__v=dev`, ``)
}

const section = (html: string, id: string) =>
  html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))?.[0] ?? ``

const figures = (html: string) =>
  section(html, `testimonials`).match(/<figure[\s\S]*?<\/figure>/g) ?? []

const messages = (html: string) =>
  [...section(html, `testimonials`).matchAll(/<blockquote[^>]*><p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((match) => match[1])

const faqIsAlternate = (html: string) =>
  /^<section id="faq"[^>]*class="[^"]*bg-surface/.test(section(html, `faq`))

/** The page without the section: today's page, after asking the API. */
async function expectNoSection(list: Answer) {
  const { get, asked } = website(list)
  const original = console.error
  console.error = () => {}
  const { status, body } = await get(`/`).finally(() => console.error = original)

  expect(asked).toContain(`/api/testimonials`)
  expect(status).toBe(200)
  expect(body).not.toContain(`id="testimonials`)
  expect(body).not.toContain(`data-e2e="testimonials"`)
  expect(faqIsAlternate(body)).toBe(true)
}

describe(`the home page's testimonials`, () => {
  for (const path of [`/`, `/de`]) {
    it(`shows the three quotes in the API's order on ${path}`, async () => {
      const html = await homeFor(QUOTES, path)

      expect(messages(html)).toEqual(QUOTES.map((row) => row.message))
      expect(section(html, `testimonials`)).toContain(`id="testimonials-title"`)
      expect(section(html, `testimonials`)).toContain(`>Sample One</bdi>`)
      expect(section(html, `testimonials`)).toContain(`>Sample Two</bdi>`)
      expect(section(html, `testimonials`)).toContain(`src="${PICTURE_SRC}"`)
      expect(faqIsAlternate(html)).toBe(false)
    })
  }

  const unusable: [name: string, answer: Answer][] = [
    [`an empty list`, () => Response.json([])],
    [`404`, () => new Response(null, { status: 404 })],
    [`429`, () => new Response(null, { status: 429 })],
    [`500`, () => Response.json(QUOTES, { status: 500 })],
    [`a rejected request`, () => Promise.reject(new TypeError(`refused`))],
    [`a body that is no list`, () => Response.json({ items: QUOTES })],
    [`invalid JSON`, () => new Response(`[{`)],
  ]
  for (const [name, answer] of unusable) {
    it(`leaves the section out when the API answers ${name}`, async () => {
      await expectNoSection(answer)
    })
  }

  it(`gives the API 300 ms for the list, and answers without the section after that`, async () => {
    let aborted = false
    const hanging =
      ((_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(`abort`, () => {
            aborted = true
            reject(init.signal!.reason)
          })
        })) as typeof globalThis.fetch
    {
      using time = new FakeTime()
      const api = createApi({
        apiUrl: config.apiUrl,
        request: new Request(config.webAppOrigin),
        remoteAddress: ``,
        fetch: hanging,
        log: () => {},
      })
      const call = api.call(`GET`, `/api/testimonials`)
      await time.tickAsync(300)
      expect(aborted).toBe(true)
      expect(await call).toEqual({ status: 504, body: null })
    }

    // The page itself, over an API that never answers and ends only when the caller gives up.
    await expectNoSection((signal) =>
      new Promise((_resolve, reject) => {
        signal!.addEventListener(`abort`, () => reject(signal!.reason))
      })
    )
  })

  it(`drops a withdrawn quote on the next request`, async () => {
    let rows: Row[] = QUOTES
    const { get } = website(() => Response.json(rows))

    expect(figures((await get(`/`)).body)).toHaveLength(3)
    rows = []
    expect((await get(`/`)).body).not.toContain(`id="testimonials`)
  })

  it(`drops a picture on the next request once the API names none`, async () => {
    let rows = [quote(`Sample.`, `Sample One`, true)]
    const { get } = website(() => Response.json(rows))

    expect(section((await get(`/`)).body, `testimonials`)).toContain(`<img`)
    rows = [quote(`Sample.`, `Sample One`)]
    const after = section((await get(`/`)).body, `testimonials`)
    expect(after).toContain(`Sample One`)
    expect(after).not.toContain(`<img`)
  })

  it(`credits a quote with what the writer shares: picture, name, both or neither`, async () => {
    const [both, nameOnly] = figures(
      await homeFor([quote(`a`, `Sample One`, true), quote(`b`, `Sample Two`)]),
    )
    const [pictureOnly, neither, blankName] = figures(
      await homeFor([quote(`c`, null, true), quote(`d`), quote(`e`, `   `)]),
    )

    // Preact writes an empty `alt` as the bare attribute.
    expect(both).toMatch(/<img[^>]* alt(="")?[ />]/)
    expect(both).toContain(`>Sample One</bdi>`)
    expect(nameOnly).not.toContain(`<img`)
    expect(nameOnly).toContain(`>Sample Two</bdi>`)
    expect(pictureOnly).toContain(`alt="Profile picture of the person quoted"`)
    expect(pictureOnly).not.toContain(`<bdi`)
    expect(neither).not.toContain(`<figcaption`)
    expect(blankName).not.toContain(`<figcaption`)
  })

  it(`shows a message as text, keeping line breaks and one blank line of each run`, async () => {
    const html = await homeFor([
      quote(`\n <script>alert(1)</script> & more\nnext\n\n \n\n\nlast  \n\n`),
    ])

    expect(messages(html)).toEqual([
      `&lt;script>alert(1)&lt;/script> &amp; more\nnext\n\nlast`,
    ])
    expect(section(html, `testimonials`)).toContain(`whitespace-pre-line`)
  })

  it(`reduces a 2000-character run of blank lines to one`, async () => {
    const html = await homeFor([quote(`a${`\n `.repeat(999)}\nb`)])

    expect(messages(html)).toEqual([`a\n \nb`])
  })

  it(`drops a malformed row and keeps the others, three at most`, async () => {
    const html = await homeFor([
      null,
      { message: 5, quoteName: null, quotePictureId: null },
      { message: `bad name`, quoteName: 7, quotePictureId: null },
      { message: `bad picture`, quoteName: null, quotePictureId: `../../terms` },
      quote(`one`),
      quote(`two`),
      quote(`three`),
      quote(`four`),
    ])

    expect(messages(html)).toEqual([`one`, `two`, `three`])
  })

  it(`never shows a field the API should not send`, async () => {
    const html = await homeFor([
      { ...quote(`Sample.`), email: `writer@example.com`, rating: `rating-9137` },
    ])

    expect(messages(html)).toEqual([`Sample.`])
    expect(html).not.toContain(`writer@example.com`)
    expect(html).not.toContain(`rating-9137`)
  })
})

describe(`a testimonial's picture on the website`, () => {
  const bytes = new Uint8Array([1, 2, 3])
  const image = (headers: Record<string, string>) => () => new Response(bytes, { headers })
  const pictures = (picture: Answer) => website(() => Response.json([]), picture)

  it(`serves the API's bytes and type, never to be stored`, async () => {
    const { get, asked } = pictures(
      image({ "content-type": `image/webp`, "cache-control": `max-age=60` }),
    )
    const answer = await get(`/testimonials/pictures/${PICTURE_ID.toUpperCase()}`)

    expect(asked).toEqual([`/api/testimonials/pictures/${PICTURE_ID}`])
    expect(answer.status).toBe(200)
    expect(answer.headers.get(`content-type`)).toBe(`image/webp`)
    expect(answer.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(answer.headers.get(`cache-control`)).toBe(`no-store`)
    expect(answer.body).toBe(new TextDecoder().decode(bytes))
  })

  it(`says no-store when the API names no cache rule`, async () => {
    const answer = await pictures(image({ "content-type": `image/png` })).get(PICTURE_SRC)

    expect(answer.status).toBe(200)
    expect(answer.headers.get(`cache-control`)).toBe(`no-store`)
  })

  it(`answers 404 for an id that is no UUID, without asking the API`, async () => {
    const { get, asked } = pictures(image({ "content-type": `image/png` }))

    expect((await get(`/testimonials/pictures/nope`)).status).toBe(404)
    expect(asked).toEqual([])
  })

  const failures: [name: string, picture: Answer, status: number][] = [
    [`404 from the API`, () => new Response(null, { status: 404 }), 404],
    [`429 from the API`, () => new Response(null, { status: 429 }), 429],
    [`500 from the API`, () => new Response(null, { status: 500 }), 502],
    [`an API that cannot be reached`, () => Promise.reject(new TypeError(`refused`)), 502],
    [`an HTML answer`, image({ "content-type": `text/html` }), 502],
    [`an SVG answer`, image({ "content-type": `image/svg+xml` }), 502],
  ]
  for (const [name, picture, status] of failures) {
    it(`answers ${status} for ${name}`, async () => {
      const original = console.error
      console.error = () => {}
      const answer = await pictures(picture).get(PICTURE_SRC)
        .finally(() => console.error = original)

      expect(answer.status).toBe(status)
    })
  }
})

describe(`the privacy page on testimonials`, () => {
  const text = async (id: string) => {
    const { body } = await listing([]).get(`/privacy`)
    const from = body.indexOf(`<h2 id="${id}"`)
    return body.slice(from, body.indexOf(`<h2`, from + 3)).replace(/<[^>]+>/g, ``)
      .replaceAll(`&#39;`, `'`).replace(/\s+/g, ` `)
  }

  it(`names what an approved quote makes public, and what it never shows`, async () => {
    const stores = await text(`stores`)

    expect(stores).toContain(`can appear on this website's home page`)
    expect(stores).toContain(`your message, the name you chose (if any)`)
    expect(stores).toContain(`your profile picture, if you allowed it`)
    expect(stores).toContain(`still the same picture`)
    expect(stores).toContain(`Your e-mail address, rating and page are never shown`)
  })

  it(`says how to take a quote off the home page`, async () => {
    const stores = await text(`stores`)
    const deleting = await text(`deleting`)

    expect(stores).toContain(`To have a quote withdrawn, ask through the contact in Questions`)
    expect(stores).toContain(`Changing or removing your profile picture removes it from the quote`)
    expect(deleting).toContain(`removes your quote from the home page at once`)
    expect(deleting).toContain(`Restoring the account within the 7 days brings the quote back`)
  })
})
