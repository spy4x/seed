/**
 * The website's subscribe page with the bot check on (docs/bot-check.md): Cloudflare's widget on
 * the page, the footer's post sent on to that page, and the widget's token passed to the API.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { BOT_CHECK_FIELD } from "@domain/identity"
import { handler as subscribe } from "./routes/[[lang]]/subscribe/index.ts"
import { pageMiddleware } from "./middleware.ts"
import type { MpaConfig } from "./config.ts"
import type { State } from "./utils.ts"

const config: MpaConfig = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://app.example.com",
  apiOrigin: "https://app.example.com",
  botCheckSiteKey: "1x0000AA",
}
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>
const subscription = { email: "ada@example.com", list: "news" }

/** The subscribe page in front of a fake API that answers 202 and records each JSON body. */
function subscribePage() {
  const bodies: unknown[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    bodies.push(await new Request(input, init).json())
    return Response.json({}, { status: 202 })
  }
  const app = new App<State>()
    .use(pageMiddleware(config, fetch as typeof globalThis.fetch, () => true))
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .post("{/:lang}?/subscribe", subscribe.POST!)
    .handler()
  return { bodies, app: (request: Request) => app(request, info) }
}

function formPost(fields: Record<string, string>): Request {
  return new Request(`${config.webAppOrigin}/subscribe`, {
    method: "POST",
    headers: { origin: config.webAppOrigin, "sec-fetch-site": "same-origin" },
    body: new URLSearchParams(fields),
  })
}

describe("the subscribe page with the bot check on", () => {
  it("shows Cloudflare's widget for the subscribe form", async () => {
    const { app } = subscribePage()

    const page = await (await app(new Request(`${config.webAppOrigin}/subscribe`))).text()

    expect(page).toContain(`data-sitekey="1x0000AA"`)
    expect(page).toContain(`data-action="subscribe"`)
    expect(page).toContain(`src="https://challenges.cloudflare.com/turnstile/v0/api.js"`)
  })

  it("sends the footer's address, which had no widget, to the form with one, not to the API", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost(subscription))

    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain(`value="ada@example.com"`)
    expect(page).toContain(`data-sitekey="1x0000AA"`)
    expect(page).not.toContain(`role="alert"`)
    expect(bodies).toEqual([])
  })

  it("passes the widget's token to the API with the subscription", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost({ ...subscription, [BOT_CHECK_FIELD]: "token-1" }))

    expect(response.status).toBe(303)
    expect(bodies).toEqual([expect.objectContaining({ [BOT_CHECK_FIELD]: "token-1" })])
  })
})
