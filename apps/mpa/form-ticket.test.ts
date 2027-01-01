import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { App } from "@spy4x/preact-server"
import { handler as subscribe } from "./routes/[[lang]]/subscribe/index.ts"
import { pageMiddleware } from "./middleware.ts"
import type { MpaConfig } from "./config.ts"
import type { State } from "./utils.ts"

const config: MpaConfig = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://app.example.com",
  apiOrigin: "https://app.example.com",
}
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>
const pageView = { accept: "text/html" }

/** A fake API that answers every call with `answer(path)` and records each call's path. */
function fakeApi(answer: (path: string) => Response) {
  const asked: string[] = []
  const fetch = (input: string | URL | Request) => {
    const path = new URL(new Request(input).url).pathname
    asked.push(path)
    return Promise.resolve(answer(path))
  }
  return { asked, fetch: fetch as typeof globalThis.fetch }
}

function appWith(fetch: typeof globalThis.fetch, newsletter: () => boolean = () => true) {
  return new App<State>()
    .use(pageMiddleware(config, fetch, newsletter))
    .get("/page", (ctx) => ctx.html("<p>page</p>"))
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .handler()
}

describe("the form ticket of a page view", () => {
  it("gives a page a browser opens a fresh ticket from the API in the subscribe form", async () => {
    const { asked, fetch } = fakeApi((path) =>
      path === "/api/subscribers/ticket"
        ? Response.json({ ticket: "fresh-ticket" })
        : Response.json({}, { status: 404 })
    )

    const response = await appWith(fetch)(
      new Request(`${config.webAppOrigin}/subscribe`, { headers: pageView }),
      info,
    )

    expect(await response.text()).toMatch(/<input[^>]*name="ticket"[^>]*value="fresh-ticket"/)
    expect(asked).toEqual(["/api/subscribers/ticket"])
  })

  const visit = () => new Request(`${config.webAppOrigin}/subscribe`, { headers: pageView })

  for (const stall of ["headers", "body"]) {
    it(`aborts stalled ticket ${stall} after 300 ms and still serves the page (#2727)`, async () => {
      using time = new FakeTime()
      const started = Promise.withResolvers<AbortSignal>()
      const fetch = ((_input, init) => {
        const signal = init!.signal!
        started.resolve(signal)
        if (stall === "headers") {
          return new Promise<Response>((_, reject) => {
            signal.onabort = () => reject(signal.reason)
          })
        }
        return Promise.resolve(
          new Response(
            new ReadableStream({
              start(controller) {
                signal.onabort = () => controller.error(signal.reason)
              },
            }),
          ),
        )
      }) as typeof globalThis.fetch
      const page = appWith(fetch)(
        new Request(`${config.webAppOrigin}/page`, { headers: pageView }),
        info,
      )
      const signal = await started.promise
      await time.tickAsync(299)
      expect(signal.aborted).toBe(false)
      await time.tickAsync(1)
      expect(signal.aborted).toBe(true)
      expect(await (await page).text()).toBe("<p>page</p>")
    })
  }

  for (
    const [name, answer] of Object.entries({
      unavailable: () => Response.json({ ticket: "ignored" }, { status: 503 }),
      malformed: () => new Response("{"),
      missing: () => Response.json({}),
      invalid: () => Response.json({ ticket: 42 }),
      empty: () => Response.json({ ticket: "" }),
      blank: () => Response.json({ ticket: " " }),
      offline: () => {
        throw new TypeError("offline")
      },
    })
  ) {
    it(`offers a retry and alternatives when the signup ticket is ${name}`, async () => {
      const { fetch } = fakeApi(answer)
      const response = await appWith(fetch)(visit(), info)
      expect(response.status).toBe(503)
      const page = await response.text()
      expect(page).toContain("Signup is temporarily unavailable. Please try again in a minute.")
      expect(page).not.toContain("The newsletter is off")
      expect(page).toContain(`data-e2e="newsletter-off-releases"`)
      expect(page).not.toContain(`name="email"`)
    })
  }

  it("pauses only this site's requests for five seconds after a failure", async () => {
    using time = new FakeTime()
    const { fetch, asked } = fakeApi(() =>
      Response.json(asked.length === 1 ? {} : { ticket: "recovered" })
    )
    const app = appWith(fetch)
    await app(visit(), info)
    time.tick(4999)
    const paused = await app(visit(), info)
    expect(asked).toHaveLength(1)
    expect(paused.status).toBe(503)
    expect((await appWith(fetch)(visit(), info)).status).toBe(200)
    time.tick(1)
    expect(await (await app(visit(), info)).text()).toContain(`value="recovered"`)
    expect(asked).toHaveLength(3)
  })

  it("keeps concurrent and subsequent visitors' tickets separate", async () => {
    const { fetch, asked } = fakeApi(() => Response.json({ ticket: `visitor-${asked.length}` }))
    const app = appWith(fetch)
    const pair = await Promise.all([app(visit(), info), app(visit(), info)])
    const pages = [...pair, await app(visit(), info)]
    for (const [i, page] of pages.entries()) {
      expect(await page.text()).toContain(`value="visitor-${i + 1}"`)
    }
  })

  for (const accept of ["*/*", undefined]) {
    it(`gives a client that accepts ${accept ?? "nothing by name"} the page's text without the form`, async () => {
      const { fetch } = fakeApi(() => Response.json({}, { status: 503 }))
      const response = await appWith(fetch)(
        new Request(`${config.webAppOrigin}/subscribe`, { headers: accept ? { accept } : {} }),
        info,
      )
      const html = await response.text()

      expect(response.status).toBe(200)
      expect(html).not.toContain("noindex")
      expect(html).not.toContain(`name="email"`)
      expect(html).not.toContain("temporarily unavailable")
      expect(html).toContain("You confirm with a link first")
      expect(html).toContain(`data-e2e="newsletter-off-releases"`)
    })
  }

  it("asks no ticket for a request that is no page view, or while subscriptions are off", async () => {
    const { asked, fetch } = fakeApi(() => Response.json({ ticket: "fresh-ticket" }))

    await appWith(fetch)(new Request(`${config.webAppOrigin}/subscribe`), info)
    await appWith(fetch)(
      new Request(`${config.webAppOrigin}/page`, { method: "POST", headers: pageView }),
      info,
    )
    await appWith(fetch, () => false)(
      new Request(`${config.webAppOrigin}/page`, { headers: pageView }),
      info,
    )

    expect(asked).toEqual([])
  })
})
