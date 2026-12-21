import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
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

  it("renders the subscribe form without a ticket when the API gives none", async () => {
    const { fetch } = fakeApi(() =>
      Response.json({ error: { code: "internal", message: "down" } }, { status: 503 })
    )

    const response = await appWith(fetch)(
      new Request(`${config.webAppOrigin}/subscribe`, { headers: pageView }),
      info,
    )

    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain(`name="email"`)
    expect(page).not.toContain(`name="ticket"`)
  })

  it("asks no ticket for a request that is no page view, or while subscriptions are off", async () => {
    const { asked, fetch } = fakeApi(() => Response.json({ ticket: "fresh-ticket" }))

    await appWith(fetch)(new Request(`${config.webAppOrigin}/page`), info)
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
