/// <reference lib="deno.ns" />
import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { watchCspViolations } from "../fixtures/csp.ts"
import { trackerRan } from "./tracker.ts"

/**
 * The sign-up that finishes by itself once the bot check passes (docs/bot-check.md), on the second
 * website `e2e/mpa/run.sh` starts with the check on. A stand-in answers for Cloudflare's script, so
 * a run does not depend on Cloudflare; the page's own content security policy still applies.
 */

const SITE = Deno.env.get("BOT_CHECK_MPA_BASE_URL")!
/** The app's origin, where `/api` is served (`e2e/mpa/run.sh`). */
const SPA = Deno.env.get("SPA_BASE_URL")!
const CLOUDFLARE = "https://challenges.cloudflare.com/turnstile/v0/api.js"

/**
 * What Cloudflare's implicit rendering does: it fills each `.cf-turnstile` with the hidden token
 * field, which gets its value when the check passes, and calls the function `data-callback` names.
 * A test that sets `__holdBotCheck` says when the check passes by calling `passBotCheck`.
 */
const STAND_IN = `{
  const render = () => {
    const box = document.querySelector(".cf-turnstile")
    box.innerHTML = '<input type="hidden" name="cf-turnstile-response">'
    globalThis.passBotCheck = () => {
      box.firstChild.value = "stand-in-token"
      window[box.dataset.callback]?.("stand-in-token")
    }
    if (!globalThis.__holdBotCheck) passBotCheck()
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", render)
  else render()
}`

test.use({ baseURL: SITE })

function standIn(page: Page): Promise<void> {
  return page.route(
    CLOUDFLARE,
    (route) => route.fulfill({ contentType: "text/javascript", body: STAND_IN }),
  )
}

function holdBotCheck(context: BrowserContext): Promise<void> {
  return context.addInitScript(() => {
    ;(globalThis as unknown as { __holdBotCheck: boolean }).__holdBotCheck = true
  })
}

/**
 * Keeps the names of the events sent to the stand-in tracker (`spa-shell.ts`) in the tab's storage,
 * so they are still there after the page that sent them is gone.
 */
function keepEvents(context: BrowserContext): Promise<void> {
  return context.addInitScript(() => {
    ;(globalThis as unknown as { __umamiEvents: unknown }).__umamiEvents = {
      push: ({ name }: { name: string }) =>
        sessionStorage.setItem("events", `${sessionStorage.getItem("events") ?? ""}${name} `),
    }
  })
}

async function newsletterEvents(page: Page): Promise<string[]> {
  const all = await page.evaluate(() => sessionStorage.getItem("events") ?? "")
  return all.split(" ").filter((name) => name.startsWith("newsletter-"))
}

/** The posts to the subscribe page, filled as they are sent. */
function subscribePosts(page: Page): string[] {
  const posts: string[] = []
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/subscribe") {
      posts.push(request.url())
    }
  })
  return posts
}

const email = () => `mpa-bot-check-${uuidV7().slice(-8)}@example.com`

/** Types `address` into the footer's form on `path` and presses its button, once. */
async function pressFooter(page: Page, address: string, path = "/"): Promise<void> {
  await page.goto(path)
  await trackerRan(page)
  await page.locator("[data-e2e=footer-subscribe-email]").fill(address)
  await page.locator("[data-e2e=footer-subscribe-submit]").click()
}

/** Reaches the hand-off page with the check still to pass, once the stand-in has drawn. */
async function heldHandOff(context: BrowserContext, page: Page, address: string): Promise<void> {
  await holdBotCheck(context)
  await standIn(page)
  await pressFooter(page, address)
  await expect(page.locator("[data-e2e=subscribe-bot-check-handoff]")).toBeVisible()
  await expect(page.locator("input[name=cf-turnstile-response]")).toBeAttached()
}

/**
 * Lets the check pass `times` over, once the page is old enough to send at once, and returns how
 * often that tried to submit a form.
 * `requestSubmit()` fires `submit`, or `invalid` for a form it cannot send, before it returns, so
 * the count is complete and no wait is needed.
 */
function pass(page: Page, times = 1): Promise<number> {
  return page.evaluate(async (times) => {
    await new Promise((done) => setTimeout(done, Math.max(0, 2_100 - performance.now())))
    let submits = 0
    const count = () => submits++
    addEventListener("submit", count, true)
    addEventListener("invalid", count, true)
    for (let i = 0; i < times; i++) {
      ;(globalThis as unknown as { passBotCheck: () => void }).passBotCheck()
    }
    removeEventListener("submit", count, true)
    removeEventListener("invalid", count, true)
    return submits
  }, times)
}

/**
 * Lets the check pass on a page that takes itself for new, then presses the button when `press` is
 * set. Returns whether the form was sent at once.
 */
function passEarly(page: Page, press = false): Promise<boolean> {
  return page.evaluate((press) => {
    performance.now = () => 0
    let sent = false
    const note = (event: Event) => (sent ||= !event.defaultPrevented)
    addEventListener("submit", note)
    ;(globalThis as unknown as { passBotCheck: () => void }).passBotCheck()
    if (press) document.querySelector<HTMLButtonElement>("[data-e2e=subscribe-submit]")!.click()
    removeEventListener("submit", note)
    return sent
  }, press)
}

/** Waits for the confirm mail to `address`. */
async function expectConfirmMail(request: APIRequestContext, address: string): Promise<void> {
  await expect.poll(async () => {
    const mail = await request.post(`${SPA}/api/test/last-mail`, { data: { email: address } })
    return mail.ok() ? ((await mail.json()) as { subject: string }).subject : String(mail.status())
  }, { timeout: 20_000 }).toContain("Confirm your subscription")
}

async function press(page: Page): Promise<void> {
  await page.locator("[data-e2e=subscribe-submit]").click()
  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
}

test("one press on the home page's form ends at Check your inbox and mails the link, counted once", async ({ context, page, request }) => {
  const violations = await watchCspViolations(context)
  await keepEvents(context)
  await standIn(page)
  const posts = subscribePosts(page)
  const address = email()

  // At once, as with autofill: the API mails only for a form opened two seconds before its post.
  await pressFooter(page, address)

  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
  await expect(page).toHaveURL(`${SITE}/subscribe?state=sent`)
  await expect.poll(() => newsletterEvents(page)).toEqual([
    "newsletter-subscribe",
    "newsletter-sent",
  ])
  // The press, then the page's own send.
  expect(posts.length).toBe(2)
  await expectConfirmMail(request, address)
  expect(violations).toEqual([])
})

test("one press on the footer's form of another page ends at Check your inbox, counted once", async ({ context, page }) => {
  const violations = await watchCspViolations(context)
  await keepEvents(context)
  await standIn(page)
  const posts = subscribePosts(page)

  await pressFooter(page, email(), "/pricing")

  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
  await expect.poll(() => newsletterEvents(page)).toEqual([
    "newsletter-subscribe",
    "newsletter-sent",
  ])
  expect(posts.length).toBe(2)
  expect(violations).toEqual([])
})

test("sends the form once however often the check passes", async ({ context, page }) => {
  const posts = subscribePosts(page)
  await heldHandOff(context, page, email())

  expect(await pass(page, 2)).toBe(1)

  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
  expect(posts.length).toBe(2)
})

test("keeps the address and the button, and sends nothing, when Cloudflare's script does not load", async ({ page }) => {
  await page.route(CLOUDFLARE, (route) => route.abort())
  const posts = subscribePosts(page)
  const address = email()

  await pressFooter(page, address)

  await expect(page.locator("[data-e2e=subscribe-bot-check-handoff]")).toBeVisible()
  // The line shows once the widget's box has stayed empty for a few seconds.
  await expect(page.getByText("The bot check did not load.")).toBeVisible({ timeout: 10_000 })
  await expect(page.locator("[data-e2e=subscribe-email]")).toHaveValue(address)
  await expect(page.locator("[data-e2e=subscribe-submit]")).toBeEnabled()
  expect(posts.length).toBe(1)
})

test("does not send by itself on a direct visit", async ({ context, page }) => {
  await holdBotCheck(context)
  await standIn(page)
  const posts = subscribePosts(page)
  await page.goto("/subscribe")
  await expect(page.locator("input[name=cf-turnstile-response]")).toBeAttached()

  // Before the visitor types: sending the empty form would pop "fill out this field" at them.
  expect(await pass(page)).toBe(0)

  await page.locator("[data-e2e=subscribe-email]").fill(email())
  await press(page)
  expect(posts.length).toBe(1)
})

test("does not send an address the visitor has changed", async ({ context, page }) => {
  const posts = subscribePosts(page)
  await heldHandOff(context, page, email())
  await page.locator("[data-e2e=subscribe-email]").fill(email())

  expect(await pass(page)).toBe(0)

  await press(page)
  expect(posts.length).toBe(2)
})

test("waits until the page is two seconds old, or the API would mail nothing", async ({ context, page }) => {
  await heldHandOff(context, page, email())

  expect(await passEarly(page)).toBe(false)

  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
})

test("does not send an address the visitor changes during that wait", async ({ context, page }) => {
  const posts = subscribePosts(page)
  await page.clock.install()
  await heldHandOff(context, page, email())

  expect(await passEarly(page)).toBe(false)
  await page.locator("[data-e2e=subscribe-email]").fill(email())

  // Past the moment its own send falls due.
  await page.clock.runFor(2_500)
  expect(posts.length).toBe(1)
  await expect(page.locator("[data-e2e=subscribe-submit]")).toBeEnabled()
})

test("holds a press made during that wait, then sends it once and the mail goes out", async ({ context, page, request }) => {
  const posts = subscribePosts(page)
  const address = email()
  await heldHandOff(context, page, email())
  // A changed address too: a press says the visitor is done with it.
  await page.locator("[data-e2e=subscribe-email]").fill(address)

  expect(await passEarly(page, true)).toBe(false)

  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
  expect(posts.length).toBe(2)
  await expectConfirmMail(request, address)
})

test("drops a press held during that wait once the visitor changes the address again", async ({ context, page }) => {
  const posts = subscribePosts(page)
  await page.clock.install()
  await heldHandOff(context, page, email())

  expect(await passEarly(page, true)).toBe(false)
  await page.locator("[data-e2e=subscribe-email]").fill(email())

  // Past the moment the held press falls due.
  await page.clock.runFor(2_500)
  expect(posts.length).toBe(1)
  await press(page)
  expect(posts.length).toBe(2)
})

test("does not send again when Back returns to the hand-off page", async ({ context, page }) => {
  await heldHandOff(context, page, email())
  expect(await pass(page)).toBe(1)
  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()

  await page.goBack()

  await expect(page.locator("[data-e2e=subscribe-bot-check-handoff]")).toBeVisible()
  await expect(page.locator("input[name=cf-turnstile-response]")).toBeAttached()
  expect(
    await page.evaluate(() =>
      (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).type
    ),
  ).toBe("back_forward")
  expect(await pass(page)).toBe(0)
})

test("hides the refusal of a token once the check passes again, and Tab still goes to the button", async ({ context, page }) => {
  await holdBotCheck(context)
  await standIn(page)
  await page.goto("/subscribe")
  await page.locator("[data-e2e=subscribe-email]").fill(email())
  // The token `proxy.ts` refuses.
  await page.locator("input[name=cf-turnstile-response]").evaluate((field) => {
    ;(field as HTMLInputElement).value = "refused-token"
  })
  await page.locator("[data-e2e=subscribe-submit]").click()
  const refusal = page.locator("[data-e2e=subscribe-bot-check-error]")
  await expect(refusal).toHaveText("Confirm you are a person, then try again.")
  await expect(page.locator("input[name=cf-turnstile-response]")).toBeAttached()
  await expect(refusal).toBeVisible()
  await expect(refusal).toBeFocused()

  await pass(page)

  await expect(refusal).toBeHidden()
  await page.keyboard.press("Tab")
  await expect(page.locator("[data-e2e=subscribe-submit]")).toBeFocused()
  await press(page)
})
