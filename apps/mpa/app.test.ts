import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { App, registerIslands } from "@spy4x/preact-server"
import { h } from "preact"
import { isSiteLanguage } from "@domain/identity"
import { handler as subscribe } from "./routes/[[lang]]/subscribe/index.ts"
import { handler as subscriptionConfirm } from "./routes/[[lang]]/subscribe/confirm.ts"
import { handler as unsubscribe } from "./routes/[[lang]]/unsubscribe.ts"
import {
  newsletterPageMiddleware,
  pageMiddleware,
  securityHeadersMiddleware,
} from "./middleware.ts"
import { REPOSITORY_URL } from "./brand.ts"
import type { MpaConfig } from "./config.ts"
import type { State } from "./utils.ts"
import LinkChipsScroll from "./islands/link-chips-scroll.tsx"

const config: MpaConfig = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://app.example.com",
  apiOrigin: "https://app.example.com",
}
const sameOrigin = { origin: config.webAppOrigin, "sec-fetch-site": "same-origin" }
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

/** A fake API that answers every call with `answer()` and records each request's JSON body. */
function fakeApi(answer: (path: string, method: string) => Response) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname
    const text = await request.text()
    calls.push({ method: request.method, path, body: text ? JSON.parse(text) : null })
    return answer(path, request.method)
  }
  return { calls, fetch: fetch as typeof globalThis.fetch }
}

function appWith(fetch: typeof globalThis.fetch, newsletter: () => boolean = () => true) {
  return new App<State>()
    .use(pageMiddleware(config, fetch, newsletter))
    .get("/page", (ctx) => ctx.html("<p>page</p>"))
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .post("{/:lang}?/subscribe", subscribe.POST!)
    .get("{/:lang}?/subscribe/confirm", subscriptionConfirm.GET!)
    .post("{/:lang}?/subscribe/confirm", subscriptionConfirm.POST!)
    .get("{/:lang}?/unsubscribe", unsubscribe.GET!)
    .post("{/:lang}?/unsubscribe", unsubscribe.POST!)
    .handler()
}

/** Runs `run` and returns every line it wrote with `console.error`, as text. */
async function errorLog(run: () => Promise<void>): Promise<string[]> {
  const logged: string[] = []
  const original = console.error
  console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "))
  try {
    await run()
  } finally {
    console.error = original
  }
  return logged
}

function formPost(path: string, fields: Record<string, string>, headers = sameOrigin): Request {
  return new Request(`${config.webAppOrigin}${path}`, {
    method: "POST",
    headers,
    body: new URLSearchParams(fields),
  })
}

describe("pageMiddleware", () => {
  const subscription = { email: "ada@example.com", list: "news" }

  it("refuses a subscription another site posts before the API hears of it", async () => {
    const { calls, fetch } = fakeApi(() => Response.json({}, { status: 202 }))

    const response = await appWith(fetch)(
      formPost("/subscribe", subscription, {
        origin: "https://attacker.example",
        "sec-fetch-site": "cross-site",
      }),
      info,
    )

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it("lets the site's own subscribe form through to the API", async () => {
    const { calls, fetch } = fakeApi(() => Response.json({}, { status: 202 }))

    const response = await appWith(fetch)(formPost("/subscribe", subscription), info)

    expect(response.status).not.toBe(403)
    expect(calls.map((call) => call.path)).toEqual(["/api/subscribers"])
  })

  it("lets a same-origin post under no-referrer through, whose origin is null", async () => {
    const { calls, fetch } = fakeApi(() => Response.json({}, { status: 202 }))

    const response = await appWith(fetch)(
      formPost("/subscribe", subscription, { origin: "null", "sec-fetch-site": "same-origin" }),
      info,
    )

    expect(response.status).not.toBe(403)
    expect(calls).toHaveLength(1)
  })

  it("answers a form over the size cap with 413 and never calls the API", async () => {
    const { calls, fetch } = fakeApi(() => Response.json({}))

    const response = await appWith(fetch)(
      formPost("/subscribe", { email: "x".repeat(300 * 1024), list: "news" }),
      info,
    )

    expect(response.status).toBe(413)
    expect(calls).toEqual([])
  })

  it("answers 400 to a post whose body is not a form and never calls the API", async () => {
    const { calls, fetch } = fakeApi(() => Response.json({}))
    const request = new Request(`${config.webAppOrigin}/subscribe`, {
      method: "POST",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com", list: "news" }),
    })

    const response = await appWith(fetch)(request, info)

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })

  it("lets a browser keep a page but revalidate it before showing it again", async () => {
    const { fetch } = fakeApi(() => Response.json({}))

    const response = await appWith(fetch)(new Request(`${config.webAppOrigin}/page`), info)

    expect(response.headers.get("cache-control")).toBe("no-cache")
  })
})

describe("securityHeadersMiddleware", () => {
  // A test registers the island it renders; the renderer loads islands only inside `<body>`.
  registerIslands({ "./islands/link-chips-scroll.tsx": { default: LinkChipsScroll } })
  const islandPage = h("html", null, h("head", null), h("body", null, h(LinkChipsScroll, {})))
  /** The app as `main.ts` builds it: the security headers first, then the page middleware. */
  async function securedApp(appConfig = config) {
    const { fetch } = fakeApi(() => Response.json({}))
    return new App<State>()
      .use(await securityHeadersMiddleware(appConfig))
      .use(pageMiddleware(appConfig, fetch, () => true))
      .get("/page", (ctx) => ctx.html("<p>page</p>"))
      .get("/rendered", (ctx) => ctx.render(islandPage))
      .get("/image.webp", () => new Response("x", { headers: { "content-type": "image/webp" } }))
      .get("/image.svg", () => new Response("x", { headers: { "content-type": "image/svg+xml" } }))
      .get("/image-upper", () => new Response("x", { headers: { "content-type": "IMAGE/PNG" } }))
      .get("/style.css", () => new Response("x", { headers: { "content-type": "text/css" } }))
      .get("/no-type", () => new Response(null))
      .get("/broken", () => {
        throw new Error("a route failed")
      })
      .post("{/:lang}?/subscribe", subscribe.POST!)
      .handler()
  }

  const policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
    "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; " +
    "frame-ancestors 'none'"

  function expectSecurityHeaders(response: Response) {
    expect(response.headers.get("content-security-policy")).toBe(policy)
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(response.headers.get("x-frame-options")).toBe("DENY")
    expect(response.headers.get("strict-transport-security")).toBe(
      "max-age=15552000; includeSubDomains",
    )
  }

  const responses = [
    ["/page", 200],
    ["/redirect", 302],
    ["/missing", 404],
    ["/unavailable", 503],
    ["/broken", 500],
  ] as const
  for (const [path, status] of responses) {
    it(`logs only the final status once for a ${status} response (#2905)`, async () => {
      const app = new App<State>()
        .use(await securityHeadersMiddleware(config))
        .get("/page", () => new Response("page"))
        .get("/redirect", () => Response.redirect(config.webAppOrigin))
        .post("/unavailable", () => new Response("busy", { status: 503 }))
        .get("/broken", () => {
          throw new Error("a route failed")
        })
        .handler()
      const url = `${path}?token=private-query`
      const request = status === 503
        ? formPost(url, { email: "ada@example.com" })
        : new Request(`${config.webAppOrigin}${url}`, { headers: { cookie: "private-header" } })
      using logged = stub(console, "log")
      const response = await app(request, info)

      expect(response.status).toBe(status)
      expectSecurityHeaders(response)
      expect(logged.calls.map((call) => call.args)).toEqual([[`website status=${status}`]])
    })
  }

  it("allows https: images on the blog's list and a post's page in every language, and nowhere else (#416, #1724)", async () => {
    const app = await securedApp()
    const imgSrc = async (path: string) => {
      const response = await app(new Request(`${config.webAppOrigin}${path}`), info)
      await response.body?.cancel()
      return response.headers.get("content-security-policy")?.match(/img-src [^;]*/)?.[0]
    }

    const german = isSiteLanguage("de") ? ["/de/blog", "/de/blog/a-post"] : []
    for (const path of ["/blog", "/blog/a-post", ...german]) {
      expect(await imgSrc(path)).toBe("img-src 'self' data: https:")
    }
    for (const path of ["/", "/page", "/pricing", "/blogs/a-post"]) {
      expect(await imgSrc(path)).toBe("img-src 'self' data:")
    }
  })

  it("allows youtube-nocookie.com in frame-src on blog pages only", async () => {
    const app = await securedApp()
    const frameSrc = async (path: string) => {
      const response = await app(new Request(`${config.webAppOrigin}${path}`), info)
      await response.body?.cancel()
      return response.headers.get("content-security-policy")?.match(/frame-src [^;]*/)?.[0]
    }
    const german = isSiteLanguage("de") ? ["/de/blog/a-post"] : []
    for (const path of ["/blog", "/blog/a-post", ...german]) {
      expect(await frameSrc(path)).toBe("frame-src 'self' https://www.youtube-nocookie.com")
    }
    for (const path of ["/", "/pricing", "/page"]) {
      expect(await frameSrc(path)).toBeUndefined()
    }
  })

  it("lets other origins embed an image of any path, and no other answer (#1724)", async () => {
    const app = await securedApp()
    const corp = async (path: string) => {
      const response = await app(new Request(`${config.webAppOrigin}${path}`), info)
      await response.body?.cancel()
      return response.headers.get("cross-origin-resource-policy")
    }

    for (const path of ["/image.webp", "/image.svg", "/image-upper"]) {
      expect(await corp(path)).toBe("cross-origin")
    }
    for (const path of ["/page", "/style.css", "/no-type", "/broken"]) {
      expect(await corp(path)).toBe("same-origin")
    }
  })

  it("sends the policy, nosniff, no-referrer, the frame ban and HSTS with a page", async () => {
    const response = await (await securedApp())(new Request(`${config.webAppOrigin}/page`), info)

    expect(response.status).toBe(200)
    expectSecurityHeaders(response)
    expect(response.headers.get("cache-control")).toBe("no-cache")
  })

  it("sends a rendered page the same policy, with no inline script to allow (#623)", async () => {
    const response = await (await securedApp())(
      new Request(`${config.webAppOrigin}/rendered`),
      info,
    )

    const page = await response.text()
    expect(page).toContain(`<script type="application/json" id="__islands">`)
    expect(page).not.toMatch(/<script(?![^>]*type="application\/json")[^>]*>[^<]/)
    expectSecurityHeaders(response)
    expect(response.headers.get("cache-control")).toBe("no-cache")
  })

  it("offers signup on a missing page when guests are off", async () => {
    const app = await securedApp({ ...config, guestMode: false })
    const page = await (await app(new Request(`${config.webAppOrigin}/nope`), info)).text()
    expect(page).toContain("Create an account")
    expect(page).not.toContain("/try")
  })

  it("sends them with the 404 of an unknown address, inside the site's frame", async () => {
    const response = await (await securedApp())(new Request(`${config.webAppOrigin}/nope`), info)

    expect(response.status).toBe(404)
    expectSecurityHeaders(response)
    const page = await response.text()
    expect(page).toContain("Page not found")
    expect(page).toContain(`data-e2e="site-brand"`)
  })

  it("sends them with the 500 of a route that throws, inside the site's frame, and logs the error with the path but not the query", async () => {
    let response = new Response()
    const logged = await errorLog(async () => {
      response = await (await securedApp())(
        new Request(`${config.webAppOrigin}/broken?token=token-from-the-link`),
        info,
      )
    })

    expect(response.status).toBe(500)
    expectSecurityHeaders(response)
    expect(response.headers.get("cache-control")).toBe("no-cache")
    const page = await response.text()
    expect(page).toContain("Something went wrong")
    expect(page).toContain(`data-e2e="site-brand"`)
    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain("GET /broken failed")
    expect(logged[0]).toContain("a route failed")
    expect(logged[0]).not.toContain("token-from-the-link")
  })

  it("sends them with the refusal of a post from another site", async () => {
    const response = await (await securedApp())(
      formPost("/subscribe", { email: "ada@example.com", list: "news" }, {
        origin: "https://attacker.example",
        "sec-fetch-site": "cross-site",
      }),
      info,
    )

    expect(response.status).toBe(403)
    expectSecurityHeaders(response)
  })

  it("lets a form on a website with its own domain redirect to the SPA, and nowhere else", async () => {
    const website = { ...config, webAppOrigin: "https://www.example.com" }

    const response = await (await securedApp(website))(
      new Request(`${website.webAppOrigin}/page`),
      info,
    )

    expect(response.headers.get("content-security-policy")).toBe(
      policy.replace("form-action 'self'", "form-action 'self' https://app.example.com"),
    )
  })

  it("lets the pricing form redirect to a demo on its own host", async () => {
    const response =
      await (await securedApp({ ...config, demoOrigin: "https://demo.example.com" }))(
        new Request(`${config.webAppOrigin}/page`),
        info,
      )

    expect(response.headers.get("content-security-policy")).toBe(
      policy.replace("form-action 'self'", "form-action 'self' https://demo.example.com"),
    )
  })

  it("allows the Umami origin to load its tracker and take its events, and nothing more", async () => {
    const analytics = { origin: "https://stats.example.com", websiteId: "site" }

    const response = await (await securedApp({ ...config, analytics }))(
      new Request(`${config.webAppOrigin}/page`),
      info,
    )

    expect(response.headers.get("content-security-policy")).toBe(
      policy
        .replace("script-src 'self'", "script-src 'self' https://stats.example.com")
        .replace("connect-src 'self'", "connect-src 'self' https://stats.example.com"),
    )
  })

  it("lets Cloudflare's bot check load its script and frame its widget while it is on", async () => {
    const response = await (await securedApp({ ...config, botCheckSiteKey: "1x0000AA" }))(
      new Request(`${config.webAppOrigin}/page`),
      info,
    )

    expect(response.headers.get("content-security-policy")).toBe(
      policy.replace("script-src 'self'", "script-src 'self' https://challenges.cloudflare.com") +
        "; frame-src 'self' https://challenges.cloudflare.com",
    )
    expect(response.headers.get("x-frame-options")).toBe("DENY")
  })
})

describe("the subscription pages", () => {
  /**
   * A fake API that answers every call with `answer(url)`. Records each call's full URL, query
   * included, and its body.
   */
  function subscribersApi(answer: (url: URL) => Response) {
    const calls: { method: string; url: string; body: unknown }[] = []
    const fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init)
      const url = new URL(request.url)
      const text = await request.text()
      calls.push({
        method: request.method,
        url: url.pathname + url.search,
        body: text ? JSON.parse(text) : null,
      })
      return answer(url)
    }
    const apiCalls = () => calls
    return { apiCalls, fetch: fetch as typeof globalThis.fetch }
  }
  const token = { list: "news", token: "token-from-the-link" }
  const tokenQuery = new URLSearchParams(token).toString()

  it("asks the API for a confirm link with the address and the list, then redirects to a page that says it is on its way", async () => {
    const { apiCalls, fetch } = subscribersApi(() => Response.json({}, { status: 202 }))
    const app = appWith(fetch)

    const response = await app(
      formPost("/subscribe", {
        email: "ada@example.com",
        list: "news",
        "hp-field": "",
        ticket: "signed-ticket",
      }),
      info,
    )

    expect(apiCalls()).toEqual([
      {
        method: "POST",
        url: "/api/subscribers",
        body: { email: "ada@example.com", list: "news", "hp-field": "", ticket: "signed-ticket" },
      },
    ])
    // A reload of the page the browser lands on is a GET: it asks the API for nothing.
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/subscribe?state=sent")
    expect(response.headers.get("cache-control")).toBe("no-store")
    const landed = await app(new Request(`${config.webAppOrigin}/subscribe?state=sent`), info)
    expect(landed.status).toBe(200)
    expect(await landed.text()).toContain("Check your inbox")
    expect(apiCalls()).toHaveLength(1)
  })

  it("names the page's language in the subscribe form and forwards it to the API, so the mails use it (#527)", async () => {
    const { apiCalls, fetch } = subscribersApi((url) =>
      url.pathname === "/api/subscribers/ticket"
        ? Response.json({ ticket: "page-ticket" })
        : Response.json({}, { status: 202 })
    )
    const app = appWith(fetch)
    const pages = ([["en", "/subscribe"], ["de", "/de/subscribe"]] as const)
      .filter(([language]) => isSiteLanguage(language))
    for (const [language, path] of pages) {
      const request = new Request(`${config.webAppOrigin}${path}`, {
        headers: { accept: "text/html" },
      })
      const page = await (await app(request, info)).text()
      expect(page).toMatch(new RegExp(`<input[^>]*name="language"[^>]*value="${language}"`))
      await app(formPost(path, { email: "ada@example.com", list: "news", language }), info)
    }

    expect(apiCalls()).toEqual(pages.flatMap(([language]) => [
      { method: "GET", url: "/api/subscribers/ticket", body: null },
      {
        method: "POST",
        url: "/api/subscribers",
        body: { email: "ada@example.com", list: "news", language },
      },
    ]))
  })

  const refusals: { status: number; code: string; error: string; retryAfter: string | null }[] = [
    { status: 400, code: "bad_request", error: "Enter a valid e-mail address", retryAfter: null },
    { status: 429, code: "rate_limited", error: "Too many requests", retryAfter: "30" },
    { status: 503, code: "internal", error: "Mail subscriptions are off", retryAfter: null },
  ]
  for (const refusal of refusals) {
    it(`shows a subscription the API refuses with ${refusal.status} as refused: its status, its message, the address and the ticket still in the form`, async () => {
      const { fetch } = subscribersApi(() =>
        Response.json({ error: { code: refusal.code, message: refusal.error } }, {
          status: refusal.status,
          headers: refusal.retryAfter === null ? {} : { "retry-after": refusal.retryAfter },
        })
      )

      const response = await appWith(fetch)(
        formPost("/subscribe", { email: "ada@example.com", list: "news", ticket: "posted-ticket" }),
        info,
      )

      expect(response.status).toBe(refusal.status)
      expect(response.headers.get("location")).toBeNull()
      expect(response.headers.get("retry-after")).toBe(refusal.retryAfter)
      const page = await response.text()
      expect(page).toContain(refusal.error)
      expect(page).toContain(`value="ada@example.com"`)
      expect(page).toMatch(/<input[^>]*name="ticket"[^>]*value="posted-ticket"/)
      expect(page).not.toContain("Check your inbox")
    })
  }

  it("shows the address a confirm link holds, sends no Referer and keeps the page out of caches", async () => {
    const { apiCalls, fetch } = subscribersApi(() =>
      Response.json({ state: "confirm", email: "ada@example.com" })
    )

    const response = await appWith(fetch)(
      new Request(`${config.webAppOrigin}/subscribe/confirm?${tokenQuery}`),
      info,
    )

    expect(apiCalls()).toEqual([
      { method: "GET", url: `/api/subscribers/confirm?${tokenQuery}`, body: null },
    ])
    expect(response.status).toBe(200)
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(response.headers.get("cache-control")).toBe("no-store")
    const page = await response.text()
    expect(page).toContain("ada@example.com")
    expect(page).toContain(`name="token" value="token-from-the-link"`)
  })

  it("confirms with the link's list and token, then redirects to the page without the token", async () => {
    const { apiCalls, fetch } = subscribersApi(() => Response.json({ state: "done" }))

    const response = await appWith(fetch)(formPost("/subscribe/confirm", token), info)

    expect(apiCalls()).toEqual([{ method: "POST", url: "/api/subscribers/confirm", body: token }])
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/subscribe/confirm?state=done")
    expect(response.headers.get("cache-control")).toBe("no-store")
  })

  it("confirms with the language of the confirm page, so the welcome mail uses it (#527)", async () => {
    const { apiCalls, fetch } = subscribersApi(() => Response.json({ state: "done" }))

    await appWith(fetch)(formPost("/es/subscribe/confirm", { ...token, language: "es" }), info)

    expect(apiCalls()).toEqual([{
      method: "POST",
      url: "/api/subscribers/confirm",
      body: { ...token, language: "es" },
    }])
  })

  it("shows an expired confirm link with the API's status and offers a new one", async () => {
    const { fetch } = subscribersApi(() =>
      Response.json(
        { error: { code: "bad_request", message: "This link has expired.", reason: "expired" } },
        { status: 400 },
      )
    )

    const response = await appWith(fetch)(formPost("/subscribe/confirm", token), info)

    expect(response.status).toBe(400)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.text()).toContain("This link has expired")
  })

  it("keeps the redirect from a newsletter address with a trailing slash out of caches, token and all", async () => {
    const { fetch } = subscribersApi(() => Response.json({ state: "confirm" }))
    const app = appWith(fetch)

    const spanish = isSiteLanguage("es") ? ["/es/unsubscribe"] : []
    for (const path of ["/subscribe/confirm", "/unsubscribe", ...spanish]) {
      const response = await app(new Request(`${config.webAppOrigin}${path}/?${tokenQuery}`), info)

      expect(response.status, path).toBe(301)
      expect(response.headers.get("location"), path).toBe(`${path}?${tokenQuery}`)
      expect(response.headers.get("cache-control"), path).toBe("no-store")
    }
  })

  it("leaves the redirect from a page that is no newsletter address to the browser's cache rules", async () => {
    const response = await appWith(subscribersApi(() => Response.json({})).fetch)(
      new Request(`${config.webAppOrigin}/page/`),
      info,
    )

    expect(response.status).toBe(301)
    expect(response.headers.get("cache-control")).toBeNull()
  })

  it("shows whom an unsubscribe link names, sends no Referer and keeps the page out of caches", async () => {
    const { apiCalls, fetch } = subscribersApi(() =>
      Response.json({ state: "confirm", email: "ada@example.com" })
    )

    const response = await appWith(fetch)(
      new Request(`${config.webAppOrigin}/unsubscribe?${tokenQuery}`),
      info,
    )

    expect(apiCalls()).toEqual([
      { method: "GET", url: `/api/subscribers/unsubscribe/preview?${tokenQuery}`, body: null },
    ])
    expect(response.status).toBe(200)
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.text()).toContain("ada@example.com")
  })

  it("unsubscribes with the token in the API call's query, then redirects without the token", async () => {
    const { apiCalls, fetch } = subscribersApi(() => Response.json({ state: "done" }))

    const response = await appWith(fetch)(formPost("/unsubscribe", token), info)

    expect(apiCalls()).toEqual([
      { method: "POST", url: `/api/subscribers/unsubscribe?${tokenQuery}`, body: null },
    ])
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/unsubscribe?state=done")
  })

  it("keeps the page's language prefix in the address each finished step redirects to", async () => {
    const { fetch } = subscribersApi(() => Response.json({ state: "done" }, { status: 202 }))
    const app = appWith(fetch)
    const subscription = { email: "ada@example.com", list: "news" }
    const steps = [
      ["en", formPost("/subscribe", subscription), "/subscribe?state=sent"],
      ["de", formPost("/de/subscribe", subscription), "/de/subscribe?state=sent"],
      ["ar", formPost("/ar/subscribe/confirm", token), "/ar/subscribe/confirm?state=done"],
      ["pt-BR", formPost("/pt-BR/unsubscribe", token), "/pt-BR/unsubscribe?state=done"],
    ] as const

    for (const [, request, location] of steps.filter(([language]) => isSiteLanguage(language))) {
      const response = await app(request, info)
      expect(response.status, request.url).toBe(303)
      expect(response.headers.get("location"), request.url).toBe(location)
    }
  })

  it("passes the API's 429 and Retry-After on when unsubscribes come too fast", async () => {
    const { fetch } = subscribersApi(() =>
      Response.json(
        { error: { code: "rate_limited", message: "Too many tries.", reason: "limited" } },
        { status: 429, headers: { "retry-after": "30" } },
      )
    )

    const response = await appWith(fetch)(formPost("/unsubscribe", token), info)

    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("30")
    expect(await response.text()).toContain("Couldn't unsubscribe")
  })
})

describe("the subscription pages without an API behind them", () => {
  const token = { list: "news", token: "token-from-the-link" }
  const tokenQuery = new URLSearchParams(token).toString()
  /** What Deno's `fetch` rejects with when nothing listens: the message names the full address. */
  const unreachable = ((input: string | URL | Request) =>
    Promise.reject(
      new TypeError(`error sending request for url (${new Request(input).url})`),
    )) as typeof globalThis.fetch

  const requests: [string, () => Request][] = [
    [
      "a subscribe request",
      () => formPost("/subscribe", { email: "ada@example.com", list: "news" }),
    ],
    ["a confirm link", () => new Request(`${config.webAppOrigin}/subscribe/confirm?${tokenQuery}`)],
    ["a confirm", () => formPost("/subscribe/confirm", token)],
    ["an unsubscribe link", () => new Request(`${config.webAppOrigin}/unsubscribe?${tokenQuery}`)],
    ["an unsubscribe", () => formPost("/unsubscribe", token)],
  ]
  for (const [name, request] of requests) {
    it(`answers ${name} with the page's own error inside the site's frame, and logs neither the token nor the address`, async () => {
      let response = new Response()
      const logged = await errorLog(async () => {
        response = await appWith(unreachable)(request(), info)
      })

      expect(response.status).toBe(502)
      expect(response.headers.get("content-type")).toContain("text/html")
      const page = await response.text()
      expect(page).toContain(`data-e2e="site-brand"`)
      expect(page).toMatch(/Couldn't (send the link|confirm your subscription|unsubscribe you)/)
      expect(logged).toHaveLength(1)
      expect(logged[0]).toMatch(
        /^API call failed: (GET|POST) \/api\/subscribers[a-z/]* \(TypeError\)$/,
      )
      expect(logged.join()).not.toContain("token-from-the-link")
      expect(logged.join()).not.toContain("ada@example.com")
    })
  }
})

describe("the subscription pages while subscriptions are off", () => {
  const token = { list: "news", token: "token-from-the-link" }
  const tokenQuery = new URLSearchParams(token).toString()
  const off = () => false

  const requests: [string, () => Request][] = [
    ["the subscribe page", () => new Request(`${config.webAppOrigin}/subscribe`)],
    [
      "a subscribe request",
      () => formPost("/subscribe", { email: "ada@example.com", list: "news" }),
    ],
    ["a confirm link", () => new Request(`${config.webAppOrigin}/subscribe/confirm?${tokenQuery}`)],
    ["a confirm", () => formPost("/subscribe/confirm", token)],
    ["an unsubscribe link", () => new Request(`${config.webAppOrigin}/unsubscribe?${tokenQuery}`)],
    ["an unsubscribe", () => formPost("/unsubscribe", token)],
  ]
  for (const [name, request] of requests) {
    it(`answers ${name} with a heading, a notice that the newsletter is off, a next step, no form, and no call to the API`, async () => {
      const { calls, fetch } = fakeApi(() => Response.json({ error: "off" }, { status: 503 }))

      const response = await appWith(fetch, off)(request(), info)

      expect(response.status).toBe(503)
      const page = await response.text()
      expect(page).toContain("The newsletter is off")
      expect(page).toMatch(/<h1\b[^>]*>The Seed newsletter<\/h1>/)
      expect(page.match(/<a [^>]*data-e2e="newsletter-off-releases"[^>]*>/)?.[0]).toContain(
        `href="${REPOSITORY_URL}/releases"`,
      )
      expect(page).toContain(`data-e2e="site-brand"`)
      expect(page).not.toContain("<form")
      expect(page).not.toContain("Try again in a minute")
      expect(calls).toEqual([])
    })
  }

  it("takes the API's word that subscriptions are off before the first page, wired as the website starts", async () => {
    const asked: string[] = []
    const api = ((input: string | URL | Request) => {
      asked.push(new URL(new Request(input).url).pathname)
      return Promise.resolve(Response.json({ enabled: false }))
    }) as typeof globalThis.fetch

    const handler = new App<State>()
      .use(await newsletterPageMiddleware(config, api))
      .get("{/:lang}?/subscribe", subscribe.GET!)
      .handler()
    const response = await handler(new Request(`${config.webAppOrigin}/subscribe`), info)

    expect(response.status).toBe(503)
    const page = await response.text()
    expect(page).toContain("The newsletter is off")
    expect(page).not.toContain("<form")
    expect(asked).toEqual(["/api/subscribers"])
  })
})

describe("an MPA on its own domain", () => {
  const ownDomain = { ...config, webAppOrigin: "https://www.example.com" }

  /** An app whose one action calls the API, with a fake API that records each call's headers. */
  function ownDomainApp() {
    const seen: Headers[] = []
    const fetch = (input: string | URL | Request, init?: RequestInit) => {
      seen.push(new Request(input, init).headers)
      return Promise.resolve(Response.json({}))
    }
    const handler = new App<State>()
      .use(pageMiddleware(ownDomain, fetch as typeof globalThis.fetch, () => true))
      .post("/act", async (ctx) => {
        await ctx.state.api.call("POST", "/api/subscribers")
        return new Response(null, { status: 204 })
      })
      .handler()
    const post = (headers: Record<string, string>) =>
      handler(new Request(`${ownDomain.webAppOrigin}/act`, { method: "POST", headers }), info)
    return { seen, post }
  }

  it("presents its own posts to the API as coming from the API's origin", async () => {
    const { seen, post } = ownDomainApp()

    const response = await post({ origin: ownDomain.webAppOrigin, "sec-fetch-site": "same-origin" })

    expect(response.status).toBe(204)
    expect(seen[0].get("origin")).toBe(ownDomain.apiOrigin)
    expect(seen[0].get("sec-fetch-site")).toBe("same-origin")
  })

  it("refuses a post from the API's origin before calling the API", async () => {
    const { seen, post } = ownDomainApp()

    const response = await post({ origin: ownDomain.apiOrigin, "sec-fetch-site": "same-origin" })

    expect(response.status).toBe(403)
    expect(seen).toEqual([])
  })

  it(`links "Try the live demo" to the app's /try at DOMAIN, not to the website's own host`, async () => {
    const response = await new App<State>()
      .use(pageMiddleware(ownDomain, fakeApi(() => Response.json({})).fetch, () => true))
      .get("{/:lang}?/subscribe", subscribe.GET!)
      .handler()(new Request(`${ownDomain.webAppOrigin}/subscribe`), info)

    const page = await response.text()
    expect(page).toMatch(
      new RegExp(`<a [^>]*href="${ownDomain.apiOrigin}/try"[^>]*>Try the live demo</a>`),
    )
    expect(page).not.toContain(`href="${ownDomain.webAppOrigin}/try"`)
  })

  it("passes an origin of null on unchanged for the API to judge", async () => {
    const { seen, post } = ownDomainApp()

    await post({ origin: "null", "sec-fetch-site": "same-origin" })

    expect(seen[0].get("origin")).toBe("null")
  })
})
