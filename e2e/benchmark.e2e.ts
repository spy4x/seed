import { seedGroup } from "./fixtures/commands.ts"
import { seedNote } from "./fixtures/notes.ts"
import { type APIRequestContext, type Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The benchmark page on a small group: choose it, run every measure, and read the results
 * line. The page exists on the public demo and in a development build, and CI serves the SPA built
 * for production, so the app gets a demo's runtime config here.
 */

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

async function cleanup(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/** A group of the person's with `count` notes, made through the normal API. */
async function smallGroup(page: Page, name: string, count: number): Promise<string> {
  const id = uuidV7()
  await seedGroup(page.request, headers, { id, name })
  await payForGroup(page.request, apiBase, id)
  for (let index = 1; index <= count; index++) {
    await seedNote(page.request, headers, {
      groupId: id,
      id: uuidV7(),
      title: `Bench note ${index}`,
      body: `Body ${index}`,
    })
  }
  return id
}

/** Presses a key on the page itself, with nothing focused, as a person who clicked the page. */
async function pressOnPage(page: Page, key: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press(key)
}

test.beforeEach(({ page }) =>
  page.route("**/config.json", async (route) => {
    const config = await (await route.fetch()).json()
    await route.fulfill({ json: { ...config, demo: true } })
  })
)

// Keep the service worker from handling the module request before Playwright can abort it.
test.use({ serviceWorkers: "block" })

test("retries a failed benchmark load, runs every measure on a small group with r and gives one results line without the person in it, and r runs nothing with the single keys off", async ({ page, request }) => {
  const email = `bench-${uuidV7()}@example.com`
  try {
    const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    })
    expect(signedUp.ok(), await signedUp.text()).toBe(true)
    await signIn(page, email, password)
    await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
    const groupId = await smallGroup(page, "Bench small", 6)

    await page.route(
      // The module on the dev server, its hashed file in a build.
      (url) => /\/BenchmarkView(\.tsx|-[\w-]+\.js)$/.test(url.pathname),
      (route) => route.abort(),
      { times: 1 },
    )
    const error = page.getByRole("alert").filter({ hasText: "Could not open the benchmark" })
    await gotoApp(page, "/benchmark", error)
    await gotoApp(
      page,
      "/benchmark",
      page.locator("[data-e2e=benchmark-run]"),
      () => page.getByRole("button", { name: "Try again" }).click(),
    )
    // No group here has more than 1,000 notes, so the page offers the generator's command.
    await expect(page.locator("[data-e2e=benchmark-no-large-group]")).toContainText(
      `deno task load:group M --member ${email}`,
    )
    await page.locator("[data-e2e=benchmark-group]").selectOption(groupId)
    // `r` presses Run while the single keys are on, as the button's key hint says.
    const run = page.locator("[data-e2e=benchmark-run]")
    const hint = page.locator("[data-e2e=benchmark-run] + [role=tooltip] [data-hotkey-hint]")
    await expect(run).toHaveAttribute("aria-keyshortcuts", "R")
    await run.hover()
    await expect(hint).toBeVisible()
    expect(await hint.textContent()).toBe("R")
    await pressOnPage(page, "r")
    await expect(page.locator("[data-e2e=benchmark-stop]")).toBeFocused()

    await expect(page.locator("[data-e2e=benchmark-summary]")).toBeFocused({ timeout: 60_000 })
    const line = await page.locator("[data-e2e=benchmark-json]").inputValue()
    const results = JSON.parse(line)
    expect(results.group).toEqual({ name: "Bench small", notes: 6, tier: null })
    const states = Object.values(results.measures).map((measure) =>
      (measure as { state: string }).state
    )
    expect(states).toHaveLength(11)
    // Chromium reports memory and storage; a measure it does not report stays "unavailable".
    expect(states.every((state) => state === "done" || state === "unavailable")).toBe(true)
    expect(results.measures.download.ms).toBeGreaterThan(0)
    expect(results.measures.steadyScroll.droppedPercent).toBeGreaterThanOrEqual(0)
    expect(results.measures.scroll.droppedPercent).toBeGreaterThanOrEqual(0)
    expect(results.errors).toEqual([])
    expect(line).not.toContain(email)
    expect(line).not.toContain(groupId)

    // With the single keys off, `r` runs nothing and Run again shows no key.
    await pressOnPage(page, "?")
    const list = page.getByRole("dialog", { name: "Keyboard shortcuts" })
    await list.getByRole("switch", { name: "Single-key shortcuts" }).click()
    await page.keyboard.press("Escape")
    await expect(list).toBeHidden()
    const again = page.locator("[data-e2e=benchmark-run-again]")
    await again.hover()
    const againHint = page.locator(
      "[data-e2e=benchmark-run-again] + [role=tooltip] [data-hotkey-hint]",
    )
    expect(await againHint.count()).toBe(0)
    expect(await again.getAttribute("aria-keyshortcuts")).toBeNull()
    await pressOnPage(page, "r")
    // A run would draw Stop in the same task as the key press; give it a frame to show.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
    await expect(page.locator("[data-e2e=benchmark-stop]")).toHaveCount(0)
    await expect(again).toBeVisible()
  } finally {
    await cleanup(request, email)
  }
})
