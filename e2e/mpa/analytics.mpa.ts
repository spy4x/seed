/// <reference lib="deno.ns" />
import { expect, type Page, test } from "@playwright/test"
import { watchCspViolations } from "../fixtures/csp.ts"
import { trackerRan } from "./tracker.ts"

/**
 * The website's analytics against the stand-in tracker `spa-shell.ts` serves at
 * `MPA_UMAMI_ORIGIN` (`e2e/mpa/run.sh`), which keeps every `umami.track` call in `__umamiEvents`.
 * Clicks and submits are stopped before they navigate, so the calls stay readable.
 */

const UMAMI = Deno.env.get("MPA_UMAMI_ORIGIN")!

interface Tracked {
  name: string
  data?: Record<string, unknown>
}

function events(page: Page): Promise<Tracked[]> {
  return page.evaluate(() =>
    (globalThis as unknown as { __umamiEvents?: Tracked[] }).__umamiEvents ?? []
  )
}

/** Opens `path` and waits for the tracker, so that an event after this is sent at once. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await trackerRan(page)
}

/**
 * Keeps the page where it is after a click on a link, or after a submit, once the website's own
 * listeners (which run first, in the capture phase) have seen it.
 */
function stayOnPage(page: Page, type: "click" | "submit"): Promise<void> {
  return page.evaluate((type) => {
    document.addEventListener(type, (event) => event.preventDefault())
  }, type)
}

/** A link of the shared header. */
function headerLink(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Main navigation" }).first()
    .getByRole("link", { name })
}

test("asks for the tracker only after the page has loaded and painted, with its attributes and no refusal", async ({ context, page }) => {
  const violations = await watchCspViolations(context)
  // The stand-in runs, so the policy let the tracker in.
  await open(page, "/")

  const tracker = page.locator(`script[src="${UMAMI}/script.js"]`)
  await expect(tracker).toHaveCount(1)
  await expect(tracker).toHaveAttribute("data-website-id", Deno.env.get("MPA_UMAMI_WEBSITE_ID")!)
  await expect(tracker).toHaveAttribute("data-domains", new URL(page.url()).hostname)
  await expect(tracker).toHaveAttribute("data-do-not-track", "true")
  await expect(tracker).toHaveAttribute("data-exclude-hash", "true")
  await expect(tracker).toHaveAttribute("data-performance", "true")
  const [asked, loaded] = await page.evaluate((src) => [
    performance.getEntriesByName(src)[0].startTime,
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).loadEventStart,
  ], `${UMAMI}/script.js`)
  // Half a second later; the margin is for the timer's rounding.
  expect(asked).toBeGreaterThanOrEqual(loaded + 490)
  expect(violations).toEqual([])
})

test("holds the events made before the tracker ran, then sends each once, in order, past one that throws", async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => release = resolve)
  await page.route(`${UMAMI}/script.js`, async (route) => {
    await held
    await route.fulfill({
      contentType: "text/javascript",
      body: `globalThis.umami = { track: (name, data) => {
        if (name === "internal-link") throw new Error("refused")
        ;(globalThis.__umamiEvents ??= []).push({ name, data })
      } }`,
    })
  })
  await page.goto("/")
  await stayOnPage(page, "click")
  await headerLink(page, "GitHub").click()
  await headerLink(page, "Pricing").click()
  await headerLink(page, "For founders").click()
  expect(await events(page)).toEqual([])

  release()

  const kept = [
    { name: "github", data: { from: "header" } },
    { name: "founders-page", data: { from: "nav" } },
  ]
  await expect.poll(() => events(page)).toEqual(kept)
  await page.getByRole("contentinfo").getByRole("link", { name: "For founders" }).click()
  expect(await events(page)).toEqual([
    ...kept,
    { name: "founders-page", data: { from: "footer" } },
  ])
})

test("works with a blocked tracker, and holds no event for it", async ({ page }) => {
  const errors: Error[] = []
  page.on("pageerror", (error) => errors.push(error))
  await page.route(`${UMAMI}/script.js`, (route) => route.abort())
  await page.addInitScript(() => {
    addEventListener("error", (event) => {
      if (event.target instanceof HTMLScriptElement) {
        ;(globalThis as unknown as { __trackerFailed: boolean }).__trackerFailed = true
      }
    }, true)
  })
  await page.goto("/")
  await page.waitForFunction(() => "__trackerFailed" in globalThis)

  // A tracker that turns up now is called at once: nothing waits for the one that failed.
  await page.evaluate(() => {
    const sent: Tracked[] = []
    Object.assign(globalThis, {
      __umamiEvents: sent,
      umami: { track: (name: string, data?: Tracked["data"]) => sent.push({ name, data }) },
    })
  })
  await stayOnPage(page, "click")
  await headerLink(page, "Pricing").click()

  expect(await events(page)).toEqual([
    { name: "internal-link", data: { to: "/pricing", from: "header" } },
  ])
  expect(errors).toEqual([])
})

test("serves its own script without the source's comments", async ({ request }) => {
  const script = await request.get("/analytics.js")

  expect(script.ok()).toBe(true)
  expect(await script.text()).not.toMatch(/\/\/ |\/\*/)
})

// The shared header takes no `data-umami-event`, so `/analytics.js` names its links by where they go.
test("counts the shared header's GitHub and Pricing links as clicked in the header", async ({ page }) => {
  await open(page, "/")
  await stayOnPage(page, "click")
  await headerLink(page, "GitHub").click()
  await headerLink(page, "Pricing").click()

  expect(await events(page)).toEqual([
    { name: "github", data: { from: "header" } },
    { name: "internal-link", data: { to: "/pricing", from: "header" } },
  ])
})

test("counts the header's and the footer's For founders links as the founders page, from nav and footer", async ({ page }) => {
  await open(page, "/")
  await stayOnPage(page, "click")
  await headerLink(page, "For founders").click()
  await page.getByRole("contentinfo").getByRole("link", { name: "For founders" }).click()

  expect(await events(page)).toEqual([
    { name: "founders-page", data: { from: "nav" } },
    { name: "founders-page", data: { from: "footer" } },
  ])
})

test("counts a demo plan chosen on the features page, with the plan", async ({ page }) => {
  await open(page, "/features#billing")
  await stayOnPage(page, "submit")

  await page.getByRole("button", { name: "Try in the demo: Pro" }).click()

  expect(await events(page)).toEqual([{ name: "pricing-plan", data: { planId: "pro" } }])
})

test("counts the 404 page once it has loaded", async ({ page }) => {
  await page.goto("/no-such-page")

  await expect.poll(() => events(page)).toEqual([
    { name: "not-found", data: { path: "/no-such-page" } },
  ])
})

test("does not count the 404 page again on a reload", async ({ page }) => {
  await page.goto("/no-such-page")
  await expect.poll(() => events(page)).toEqual([
    { name: "not-found", data: { path: "/no-such-page" } },
  ])

  await page.reload()
  await trackerRan(page)

  expect(await events(page)).toEqual([])
})

test("counts the admin video's first play, each quarter once, and its end", async ({ page }) => {
  await open(page, "/admin")

  // The file is not loaded (`preload="none"`): the test sets the clock the listeners read.
  await page.locator("[data-e2e=admin-video]").evaluate((video: HTMLVideoElement) => {
    let now = 0
    Object.defineProperty(video, "duration", { value: 100 })
    Object.defineProperty(video, "currentTime", { get: () => now })
    const at = (seconds: number) => {
      now = seconds
      video.dispatchEvent(new Event("timeupdate"))
    }
    video.dispatchEvent(new Event("play"))
    at(30)
    video.dispatchEvent(new Event("play"))
    at(80)
    at(81)
    video.dispatchEvent(new Event("ended"))
  })

  expect(await events(page)).toEqual([
    { name: "admin-video-play" },
    { name: "admin-video-progress", data: { percent: 25 } },
    { name: "admin-video-progress", data: { percent: 50 } },
    { name: "admin-video-progress", data: { percent: 75 } },
    { name: "admin-video-progress", data: { percent: 100 } },
    { name: "admin-video-ended" },
  ])
})

// The island swaps the link for the player once pressed, so each way of pressing gets a fresh page.
for (const how of ["a click", "Space"] as const) {
  test(`counts a play of the hero's demo video pressed with ${how}, and not as a link`, async ({ page }) => {
    await open(page, "/")
    await stayOnPage(page, "click")
    const play = page.locator("[data-e2e=hero-demo]")
    if (how === "a click") await play.click()
    else {
      await play.focus()
      await page.keyboard.press("Space")
    }
    expect(await events(page)).toEqual([{ name: "demo-video-play", data: { from: "hero" } }])
  })
}

test("loads no tracker on a page whose address carries a newsletter token", async ({ page }) => {
  await page.goto("/unsubscribe?list=news&token=not-a-real-token")

  await expect(page.locator(`script[src="${UMAMI}/script.js"]`)).toHaveCount(0)
  await expect(page.locator(`script[src="/analytics.js"]`)).toHaveCount(0)
})
