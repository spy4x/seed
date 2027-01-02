/// <reference lib="deno.ns" />
import { type APIRequestContext, expect, type Page, test } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { trackerRan } from "./tracker.ts"

/** The app's origin, another host than the website's (`e2e/mpa/run.sh`). `/api` is served there. */
const SPA = new URL(Deno.env.get("SPA_BASE_URL")!).origin

/** The first link in the newest mail to `email` whose subject starts so, exactly as mailed. */
async function mailedLink(request: APIRequestContext, email: string, subject: string) {
  let text = ""
  await expect.poll(async () => {
    const response = await request.post(`${SPA}/api/test/last-mail`, { data: { email } })
    if (!response.ok()) return response.status()
    const mail = (await response.json()) as { subject: string; text: string }
    text = mail.text
    return mail.subject.startsWith(subject)
  }, { timeout: 20_000, message: `the worker mails "${subject}"` }).toBe(true)
  return new URL(text.match(/https?:\/\/\S+/)![0])
}

/** Submits the form with a ticket the API refuses, however long the page took to load. */
async function submitRefused(page: Page) {
  await page.locator("form:has([data-e2e=subscribe-email]) [name=ticket]")
    .evaluate((input: HTMLInputElement) => input.value = "refused")
  await page.locator("[data-e2e=subscribe-submit]").click()
}

// The subscription pages are plain forms: the whole flow runs without a single script.
test.use({ javaScriptEnabled: false })

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true })

  test("a quick signup sends the confirmation and counts once", async ({ page, request }) => {
    const email = `quick-${uuidV7().slice(-8)}@example.com`
    await page.goto("/subscribe")
    await trackerRan(page)
    const held = await page.evaluate((email) => {
      addEventListener("pagehide", () => {
        const tracker = globalThis as typeof globalThis & { __umamiEvents: { name: string }[] }
        sessionStorage.setItem("events", JSON.stringify(tracker.__umamiEvents.map((e) => e.name)))
      })
      const field = document.querySelector<HTMLInputElement>("[data-e2e=subscribe-email]")!
      field.value = email
      const press = document.querySelector<HTMLButtonElement>("[data-e2e=subscribe-submit]")!
      // Even a slow CI browser presses immediately after the response starts.
      const now = performance.now.bind(performance)
      const navigation = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming
      performance.now = () => navigation.responseStart
      const submits: Event[] = []
      addEventListener("submit", (event) => submits.push(event), true)
      press.click()
      performance.now = now
      return submits[0]?.defaultPrevented
    }, email)
    expect(held).toBe(true)
    await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem("events")))
      .toBe('["newsletter-subscribe"]')
    await mailedLink(request, email, "Confirm your subscription")
  })

  test("without analytics or timing, the footer holds only the last unchanged valid press", async ({ page }) => {
    await page.clock.install({ time: 0 })
    await page.clock.pauseAt(60_000)
    await page.addInitScript(() => {
      performance.getEntriesByType = () => []
      document.addEventListener("submit", (event) => {
        event.preventDefault()
        sessionStorage.setItem("sent", (sessionStorage.getItem("sent") ?? "") + "!")
      })
    })
    await page.goto(Deno.env.get("NO_ANALYTICS_MPA_BASE_URL")!)
    const field = page.locator("[data-e2e=footer-subscribe-email]")
    const press = () => field.evaluate((input: HTMLInputElement) => input.form!.requestSubmit())
    const sent = () => page.evaluate(() => sessionStorage.getItem("sent"))
    await field.fill("before@example.com")
    await press()
    await field.fill("after@example.com")
    await page.clock.fastForward(2_000)
    expect(await sent()).toBeNull()
    await press()
    expect(await sent()).toBe("!")

    await page.reload()
    await field.fill("after@example.com")
    await field.evaluate((input: HTMLInputElement) => {
      input.form!.requestSubmit()
      input.setCustomValidity("Invalid")
    })
    await page.clock.fastForward(2_000)
    expect(await sent()).toBe("!")

    await page.reload()
    await field.fill("after@example.com")
    await press()
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")))
    await page.clock.fastForward(2_000)
    expect(await sent()).toBe("!")

    await page.reload()
    await field.fill("after@example.com")
    await press()
    await press()
    await page.clock.fastForward(1_999)
    expect(await sent()).toBe("!")
    await page.clock.fastForward(1)
    expect(await sent()).toBe("!!")
  })
})

test("a refused form shows its whole message on phones of any height", async ({ page }) => {
  test.slow()
  for (const [width, height] of [[375, 667], [390, 750], [412, 732], [390, 800]]) {
    await page.setViewportSize({ width, height })
    for (const path of ["/subscribe", "/de/subscribe", "/fr/subscribe"]) {
      await page.goto(path)
      const field = page.locator("[data-e2e=subscribe-email]")
      await field.fill("refused@example.com")
      await submitRefused(page)
      await expect(field).toHaveAttribute("aria-invalid", "true")
      const message = await field.getAttribute("aria-describedby")
      await expect(page.locator(`[id="${message}"]`), `${path} at ${width}x${height}`)
        .toBeInViewport({ ratio: 1 })
    }
  }
})

test("a visitor without JavaScript subscribes, confirms and unsubscribes through the mailed links, which open the website and not the app", async ({ page, request, baseURL }) => {
  const site = new URL(baseURL!).origin
  expect(site).not.toBe(SPA)
  // A fresh address each run: the per-address limit allows three confirm mails an hour.
  const email = `mpa-subscribe-${uuidV7().slice(-8)}@example.com`

  await page.goto("/subscribe")
  await page.locator("[data-e2e=subscribe-email]").fill(email)
  // A refused ticket: the page says nothing was sent, keeps the address and offers the form again.
  await submitRefused(page)
  await expect(page.getByText("This form wasn't ready, so nothing was sent.")).toBeVisible()
  await expect(page.locator("[data-e2e=subscribe-email]")).toBeFocused()
  await expect(page.locator("[data-e2e=subscribe-email]")).toHaveValue(email)
  // The API mails only for a form opened at least two seconds before its post.
  await page.waitForTimeout(2_000)
  await page.locator("[data-e2e=subscribe-submit]").click()
  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()

  // The link is followed as mailed, host included: on the app's host a visitor without JavaScript
  // gets an empty page.
  const confirmLink = await mailedLink(request, email, "Confirm your subscription")
  expect(confirmLink.origin).toBe(site)
  const confirmPage = await page.goto(confirmLink.href)
  expect(confirmPage?.headers()["cache-control"]).toBe("no-store")
  expect(confirmPage?.headers()["referrer-policy"]).toBe("no-referrer")
  await expect(page.getByText(email)).toBeVisible()
  await page.locator("[data-e2e=subscription-confirm-submit]").click()
  await expect(page.locator("[data-e2e=subscription-confirm-done]")).toBeVisible()
  // The confirm answered 303 to the page without its token.
  await expect(page).toHaveURL(`${site}/subscribe/confirm?state=done`)

  // The unsubscribe link names the API, which a mail client's one-click unsubscribe posts to; a
  // person who opens it is sent on to the website's page.
  const unsubscribeLink = await mailedLink(request, email, "You're subscribed")
  expect(unsubscribeLink.origin).toBe(SPA)
  expect(unsubscribeLink.pathname).toBe("/api/subscribers/unsubscribe")
  await page.goto(unsubscribeLink.href)
  expect(page.url().startsWith(`${site}/unsubscribe?list=news&token=`)).toBe(true)
  await page.locator("[data-e2e=unsubscribe-submit]").click()
  await expect(page.locator("[data-e2e=unsubscribe-done]")).toBeVisible()
  await expect(page).toHaveURL(`${site}/unsubscribe?state=done`)

  // The same link now finds nobody to remove.
  await page.goto(unsubscribeLink.href)
  await expect(page.locator("[data-e2e=unsubscribe-not-recognised]")).toBeVisible()

  // The two hosts are really apart: the same address on the app's host is not the website's page.
  await page.goto(`${SPA}/unsubscribe${unsubscribeLink.search}`)
  await expect(page.locator("[data-e2e=spa-shell]")).toBeVisible()
  await expect(page.locator("[data-e2e=unsubscribe-not-recognised]")).toHaveCount(0)
})
