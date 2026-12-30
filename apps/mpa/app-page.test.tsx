import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { renderToString } from "preact-render-to-string"
import { isSiteLanguage } from "@domain/identity"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import GetApp, { handler as getApp, InstallPage } from "./routes/[[lang]]/app.tsx"
import { pageMiddleware } from "./middleware.ts"
import { SiteLanguage } from "./use-site.tsx"
import type { State } from "./utils.ts"

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

const handler = new App<State>()
  .use(
    pageMiddleware(config, () => Promise.reject(new Error("the page called the API")), () => true),
  )
  .appWrapper(view(AppWrapper))
  .layout("*", view(Layout))
  .route("{/:lang}?/app", { component: view(GetApp), handler: getApp })
  .handler()

const AGENTS = {
  iphone:
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1`,
  instagram:
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.24.106`,
  android:
    `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36`,
  windows:
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`,
  bingbot: `Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)`,
}

/** `/app` as the website answers a browser that sends `agent`. */
async function get(agent: string, path = `/app`): Promise<{ response: Response; html: string }> {
  const request = new Request(`${config.webAppOrigin}${path}`, { headers: { "user-agent": agent } })
  const response = await handler(request, info)
  expect(response.status, path).toBe(200)
  return { response, html: await response.text() }
}

/** The device sections' ids, in the order the page draws them. */
function order(html: string): string[] {
  return [...html.matchAll(/<section[^>]*\bid="(iphone|android|computer)"/g)].map((m) => m[1])
}

/** The markup of the device section `id`, up to the next section. */
function section(html: string, id: string): string {
  return html.match(new RegExp(`<section[^>]*\\bid="${id}"[\\s\\S]*?</section>`))?.[0] ?? ``
}

/** The markup of the jump nav to the device sections. */
function deviceNav(html: string): string {
  return html.match(/<nav id="devices"[\s\S]*?<\/nav>/)?.[0] ?? ``
}

/** The page body alone, as `InstallPage` renders it for `stores`, in English. */
function body(stores: { appStore?: string; googlePlay?: string }): string {
  return renderToString(
    <SiteLanguage language="en">
      <InstallPage spaOrigin={config.apiOrigin} device="unknown" stores={stores} />
    </SiteLanguage>,
  )
}

describe("the install page", () => {
  it("puts the iPhone section first with the badge on an iPhone, and the others after it", async () => {
    const { html } = await get(AGENTS.iphone)

    expect(order(html)).toEqual([`iphone`, `android`, `computer`])
    expect(section(html, `iphone`)).toContain(`Your device`)
    expect(html.match(/Your device/g)).toHaveLength(1)
  })

  it("puts the Android section first with the badge on an Android phone", async () => {
    const { html } = await get(AGENTS.android)

    expect(order(html)).toEqual([`android`, `iphone`, `computer`])
    expect(section(html, `android`)).toContain(`Your device`)
    expect(html.match(/Your device/g)).toHaveLength(1)
  })

  it("puts the Computer section first with the badge on a computer, and marks its jump link", async () => {
    const { html } = await get(AGENTS.windows)

    expect(order(html)).toEqual([`computer`, `iphone`, `android`])
    expect(section(html, `computer`)).toContain(`Your device`)
    expect(deviceNav(html)).toMatch(/<a[^>]*href="#computer"[^>]*aria-current="true"/)
    expect(deviceNav(html).match(/aria-current="true"/g)).toHaveLength(1)
  })

  it("keeps the neutral order and shows no badge to a crawler that names no device", async () => {
    const { html } = await get(AGENTS.bingbot)

    expect(order(html)).toEqual([`iphone`, `android`, `computer`])
    expect(html).not.toContain(`Your device`)
    expect(deviceNav(html)).toContain(`href="#iphone"`)
    expect(deviceNav(html)).not.toContain(`aria-current`)
    expect(html).toContain(`Pick your device to see the steps.`)
  })

  it("warns only a visitor inside another app's browser on iOS to open Safari first, above the drawing", async () => {
    const inApp = (await get(AGENTS.instagram)).html
    const safari = (await get(AGENTS.iphone)).html
    const iphone = section(inApp, `iphone`)

    expect(order(inApp)[0]).toBe(`iphone`)
    expect(iphone).toContain(`Open this page in Safari first`)
    expect(iphone.indexOf(`Open this page in Safari first`)).toBeLessThan(
      iphone.indexOf(`role="img"`),
    )
    expect(safari).not.toContain(`Open this page in Safari first`)
  })

  it("tells caches the page differs by user agent", async () => {
    const { response } = await get(AGENTS.iphone)

    expect(response.headers.get(`vary`)?.toLowerCase()).toContain(`user-agent`)
  })

  it("opens the app itself from the one primary button", async () => {
    const { html } = await get(AGENTS.iphone)

    expect(html).toContain(`href="${config.apiOrigin}/"`)
    expect(html).toContain(`Open Seed`)
  })

  it("links an iPad, which reports a Mac, from the computer section to the iPhone steps", async () => {
    const { html } = await get(AGENTS.windows)

    expect(section(html, `computer`)).toMatch(/<a[^>]*href="#iphone"[^>]*>iPhone and iPad steps</)
  })

  it(
    "renders the page in Arabic with the product name whole",
    { ignore: !isSiteLanguage(`ar`) },
    async () => {
      const { html } = await get(AGENTS.iphone, `/ar/app`)

      expect(html).toMatch(/<html lang="ar" dir="rtl"/)
      expect(html).not.toContain(`{site}`)
    },
  )

  it("shows no store section and says there is no store app while no store link is set", () => {
    const html = body({})

    expect(html).not.toContain(`id="stores-title"`)
    expect(html).toContain(`Not yet. The app you install from this page is the full Seed`)
  })

  it("shows a store section with only the stores that have a link, and says the links are above", () => {
    const html = body({ googlePlay: `https://play.google.com/store/apps/details?id=com.example` })

    expect(html).toContain(`id="stores-title"`)
    expect(html).toContain(`href="https://play.google.com/store/apps/details?id=com.example"`)
    expect(html).toContain(`Get it on Google Play`)
    expect(html).not.toContain(`Download on the App Store`)
    expect(html).toContain(`Yes, the links are above.`)
    expect(html).not.toContain(`Not yet.`)
  })
})
