import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { isSiteLanguage } from "@domain/identity"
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

/** Posts the subscribe form to `path` while the API refuses its ticket; `ticket` answers a new one. */
function postRefused(path: string, ticket: () => Response) {
  const fetch = ((input, init) =>
    Promise.resolve(
      new URL(new Request(input, init).url).pathname === "/api/subscribers/ticket"
        ? ticket()
        : Response.json({
          error: {
            code: "bad_request",
            message: "This form wasn't ready",
            reason: "SUBSCRIBE_TICKET_REFUSED",
          },
        }, { status: 400 }),
    )) as typeof globalThis.fetch
  const app = new App<State>()
    .use(pageMiddleware(config, fetch, () => true))
    .post("{/:lang}?/subscribe", subscribe.POST!)
    .handler()
  return app(
    new Request(`${config.webAppOrigin}${path}`, {
      method: "POST",
      headers: { origin: config.webAppOrigin, "sec-fetch-site": "same-origin" },
      body: new URLSearchParams({
        email: "ada@example.com",
        list: "news",
        ticket: "posted-ticket",
      }),
    }),
    info,
  )
}

describe("a subscribe form whose ticket the API refuses", () => {
  it("says in the page's language that nothing was sent, keeps the address and carries a fresh ticket", async () => {
    const cases = [
      [`en`, "/subscribe", "so nothing was sent"],
      [`de`, "/de/subscribe", "deshalb wurde nichts gesendet"],
    ] as const

    for (const [, path, message] of cases.filter(([language]) => isSiteLanguage(language))) {
      const response = await postRefused(path, () => Response.json({ ticket: "fresh" }))

      expect(response.status, path).toBe(400)
      const page = await response.text()
      expect(page, path).toContain(message)
      expect(page, path).toContain(`value="ada@example.com"`)
      // The page reloads at the top: focus brings the field and the message under it into view.
      expect(page, path).toMatch(/<input(?=[^>]*name="email")[^>]*\sautofocus/)
      expect(page, path).toMatch(/<input[^>]*name="ticket"[^>]*value="fresh"/)
      expect(page, path).not.toContain("posted-ticket")
    }
  })

  it("says signup is unavailable when no fresh ticket can be fetched", async () => {
    const response = await postRefused("/subscribe", () => Response.json({}, { status: 500 }))

    expect(response.status).toBe(503)
    const page = await response.text()
    expect(page).toContain("Signup is temporarily unavailable")
    expect(page).toMatch(/<a[^>]*href="\/subscribe"[^>]*>Try again<\/a>/)
    expect(page).not.toContain(`name="ticket"`)
  })
})
