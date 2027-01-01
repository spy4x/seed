/**
 * The website's subscribe page with the bot check on (docs/bot-check.md): Cloudflare's widget on
 * the page, the footer's post sent on to that page, the widget's token passed to the API, and a
 * refused token shown on the widget.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { BOT_CHECK_FIELD, BOT_CHECK_FIELD_CODE, isSiteLanguage } from "@domain/identity"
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
const REFUSED = "Confirm you are a person and try again."

/** The subscribe page in front of a fake API that gives `answer` and records each JSON body. */
function subscribePage(answer = () => Response.json({}, { status: 202 })) {
  const bodies: unknown[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    if (new URL(request.url).pathname === "/api/subscribers/ticket") {
      return Response.json({ ticket: "page-ticket" })
    }
    bodies.push(await request.json())
    return answer()
  }
  const app = new App<State>()
    .use(pageMiddleware(config, fetch as typeof globalThis.fetch, () => true))
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .post("{/:lang}?/subscribe", subscribe.POST!)
    .handler()
  return {
    bodies,
    app: (request: Request) => {
      request.headers.set("accept", "text/html")
      return app(request, info)
    },
  }
}

function formPost(fields: Record<string, string>, path = "/subscribe"): Request {
  return new Request(`${config.webAppOrigin}${path}`, {
    method: "POST",
    headers: { origin: config.webAppOrigin, "sec-fetch-site": "same-origin" },
    body: new URLSearchParams(fields),
  })
}

describe("the subscribe page with the bot check on", () => {
  it("shows Cloudflare's widget for the subscribe form, and says without JavaScript that it needs it", async () => {
    const { app } = subscribePage()

    const page = await (await app(new Request(`${config.webAppOrigin}/subscribe`))).text()

    expect(page).toContain(`data-sitekey="1x0000AA"`)
    expect(page).toContain(`data-action="subscribe"`)
    expect(page).toContain(`src="https://challenges.cloudflare.com/turnstile/v0/api.js"`)
    expect(page).toMatch(/<noscript><input [^>]*><p [^>]*>The bot check needs JavaScript\./)
    expect(page).not.toMatch(/<p [^>]*role="alert"[^>]*>The bot check needs JavaScript/)
    expect(page).not.toContain(`subscribe-bot-check-handoff`)
    // Tells this form's post from the footer's, which has no widget.
    expect(page).toMatch(/<input [^>]*name="bot-check-shown"/)
    // Only a browser without JavaScript parses the noscript block, so only it sends the field.
    expect(page).toMatch(/<noscript><input [^>]*name="bot-check-no-js"/)
  })

  it("sends the footer's address and ticket, which had no widget, to the form with one, and says why, not to the API", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost({ ...subscription, ticket: "footer-ticket" }))

    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain(`value="ada@example.com"`)
    // Already aged, so the next press counts as a person's.
    expect(page).toContain(`name="ticket" value="footer-ticket"`)
    expect(page).toContain(`data-sitekey="1x0000AA"`)
    // The message takes focus on load, so a screen reader reads it first.
    expect(page).toMatch(
      /<p [^>]*tabindex="-1" autofocus[^>]*>One more step: once the bot check below passes, this page sends your sign-up by itself\. If nothing happens, press Subscribe\./,
    )
    expect(page).not.toContain(`id="subscribe-email-error"`)
    expect(bodies).toEqual([])
  })

  it("has the hand-off page send the form by itself, with the script that does it run before Cloudflare's", async () => {
    const { app } = subscribePage()

    const page = await (await app(formPost(subscription))).text()

    expect(page).toContain(`data-callback="sendAfterBotCheck"`)
    // Neither async nor defer: it has run before the parser creates Cloudflare's script tag.
    const own = page.indexOf(`<script src="/bot-check.js"></script>`)
    expect(own).toBeGreaterThan(-1)
    expect(own).toBeLessThan(page.indexOf(`https://challenges.cloudflare.com/turnstile/v0/api.js`))
  })

  it("leaves the sign-up uncounted on the hand-off page, which the first form's press already counted", async () => {
    const { app } = subscribePage()

    const page = await (await app(formPost(subscription))).text()

    expect(page).not.toContain(`data-analytics-submit`)
  })

  const refusedToken = () =>
    Response.json({
      error: {
        code: "bad_request",
        message: REFUSED,
        fields: { [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } },
      },
    }, { status: 400 })
  const apiError = () =>
    Response.json({ error: { code: "internal", message: "Failed." } }, { status: 500 })
  const otherRenders: [string, () => Request, (() => Response)?][] = [
    ["a direct visit", () => new Request(`${config.webAppOrigin}/subscribe`)],
    ["the sent page", () => new Request(`${config.webAppOrigin}/subscribe?state=sent`)],
    ["the load error", () => formPost({ ...subscription, "bot-check-shown": "1" })],
    [
      "the page without JavaScript",
      () => formPost({ ...subscription, "bot-check-shown": "1", "bot-check-no-js": "1" }),
    ],
    ["a refused token", () => formPost({ ...subscription, [BOT_CHECK_FIELD]: "t" }), refusedToken],
    ["an API error", () => formPost({ ...subscription, [BOT_CHECK_FIELD]: "t" }), apiError],
  ]
  for (const [name, request, answer] of otherRenders) {
    it(`never sends by itself on ${name}, and still counts its form`, async () => {
      const { app } = subscribePage(answer)

      const page = await (await app(request())).text()

      expect(page).toContain(`data-analytics-submit="newsletter-subscribe"`)
      expect(page).not.toContain(`data-callback`)
      expect(page).not.toContain(`/bot-check.js`)
    })
  }

  it("passes the widget's token to the API with the subscription", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost({ ...subscription, [BOT_CHECK_FIELD]: "token-1" }))

    expect(response.status).toBe(303)
    expect(bodies).toEqual([expect.objectContaining({ [BOT_CHECK_FIELD]: "token-1" })])
  })

  it("shows a refused token under the widget in the page's language, focused, not under the address", async () => {
    const { app } = subscribePage(() =>
      Response.json({
        error: {
          code: "bad_request",
          message: REFUSED,
          fields: { [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } },
        },
      }, { status: 400 })
    )

    const cases = [
      [`en`, "/subscribe", "Confirm you are a person, then try again\\."],
      [
        `de`,
        "/de/subscribe",
        "Bestätige, dass du ein Mensch bist, und versuche es noch einmal\\.",
      ],
    ] as const

    for (const [, path, message] of cases.filter(([language]) => isSiteLanguage(language))) {
      const response = await app(
        formPost({ ...subscription, [BOT_CHECK_FIELD]: "token-1" }, path),
      )

      expect(response.status, path).toBe(400)
      const page = await response.text()
      expect(page, path).toMatch(
        new RegExp(`<p role="alert" [^>]*autofocus[^>]*>${message}</p>`),
      )
      // The API's own message is English whatever the page's language.
      expect(page, path).not.toContain(REFUSED)
      expect(page, path).not.toContain(`id="subscribe-email-error"`)
    }
  })

  it("says the bot check did not load when this page's form comes without a token, instead of asking again", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost({ ...subscription, "bot-check-shown": "1" }))

    expect(response.status).toBe(400)
    const page = await response.text()
    expect(page).toMatch(
      /<p role="alert" [^>]*autofocus[^>]*>The bot check did not load\. Reload the page to try again\.<\/p>/,
    )
    expect(page).not.toContain(`subscribe-bot-check-handoff`)
    // Once: the widget's own line stays empty beside the page's.
    expect(page.split(`The bot check did not load.`).length - 1).toBe(1)
    expect(page).toContain(`value="ada@example.com"`)
    expect(bodies).toEqual([])
  })

  it("words the widget's own load error in the page's language", async () => {
    const { app } = subscribePage()

    const cases = [
      [`en`, "/subscribe", true],
      [`de`, "/de/subscribe", false],
    ] as const

    for (const [, path, english] of cases.filter(([language]) => isSiteLanguage(language))) {
      const page = await (await app(new Request(`${config.webAppOrigin}${path}`))).text()

      expect(page, path).toMatch(
        /<p role="alert" [^>]*>[^<]+<\/p><script src="https:\/\/challenges/,
      )
      expect(page.includes(`The bot check did not load`), path).toBe(english)
    }
  })

  it("says only that the bot check needs JavaScript, focused, when the form comes from a browser without it", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(
      formPost({ ...subscription, "bot-check-shown": "1", "bot-check-no-js": "1" }),
    )

    expect(response.status).toBe(400)
    const page = await response.text()
    expect(page).not.toContain(`did not load`)
    expect(page).not.toContain(`subscribe-bot-check-error`)
    expect(page.split(`The bot check needs JavaScript.`).length - 1).toBe(1)
    expect(page).toMatch(
      /<noscript><input [^>]*><p [^>]*role="alert"[^>]*tabindex="-1" autofocus[^>]*>The bot check needs JavaScript\./,
    )
    expect(page).toContain(`value="ada@example.com"`)
    expect(bodies).toEqual([])
  })

  it("sends a post with a token to the API even when it says JavaScript is off", async () => {
    const { app, bodies } = subscribePage()

    const response = await app(formPost({
      ...subscription,
      [BOT_CHECK_FIELD]: "token-1",
      "bot-check-no-js": "1",
    }))

    expect(response.status).toBe(303)
    expect(bodies.length).toBe(1)
  })

  it("shows another refusal under the address", async () => {
    const { app } = subscribePage(() =>
      Response.json({
        error: {
          code: "bad_request",
          message: "Enter an email address.",
          fields: { email: { code: "email" } },
        },
      }, { status: 400 })
    )

    const page = await (await app(formPost({ ...subscription, [BOT_CHECK_FIELD]: "t" }))).text()

    expect(page).toContain(`id="subscribe-email-error"`)
    // The widget's problem line stays empty.
    expect(page).toMatch(/<p role="alert" class="[^"]*empty:mt-0"><\/p>/)
  })
})
