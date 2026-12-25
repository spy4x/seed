import type { APIRequestContext, BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import {
  fillRoute,
  LANGUAGES,
  shotPath,
  siteRoute,
  THEMES,
  type Walk,
  WALK_ENV,
  WIDTHS,
} from "./fixtures/screen-walk.ts"
import { WALK_STATES } from "./fixtures/walk-states.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/**
 * Not a test: the browser half of `deno task screens` (`infra/scripts/screen-walk.ts`). It declares
 * its one test only when that task set {@link WALK_ENV}, so a normal e2e run finds nothing here,
 * and the task's own run fails with Playwright's "No tests found" if the variable went missing.
 *
 * Each language gets a new account, signed in on a device that chose that language: a new
 * account saves the device's language on its first sign-in, and a saved one wins over the device's.
 * A walk with a state runs that state's setup (`fixtures/walk-states.ts`) on the new account before
 * the browser signs in, fills the route's placeholders from it and deletes the logins it made.
 * The website (`--site`) has no sign-in: each language is its own address (`siteRoute`).
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const siteBase = "http://site.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

const raw = process.env[WALK_ENV]
const walk: Walk | undefined = raw ? JSON.parse(raw) : undefined

/** A new account, left signed in on `request` for {@link signOff}. */
async function account(request: APIRequestContext): Promise<string> {
  const email = `e2e-walk-${uuidV7().slice(-8)}@example.com`
  const response = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return email
}

/** Signs the new account out of `request`, and promotes it to operator when `operator` is set. */
async function signOff(request: APIRequestContext, email: string, operator: boolean) {
  const signedOut = await request.post(`${appBase}/api/auth/sign-out`, { headers })
  expect(signedOut.ok(), await signedOut.text()).toBe(true)
  if (operator) {
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: email, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)
  }
}

/** Signs `email` in on the walk's app, through its form. */
async function signInTo(page: Page, walk: Walk, email: string): Promise<void> {
  if (walk.app === `spa`) return await signIn(page, email, password)
  await page.goto(`${adminBase}/sign-in`)
  await page.locator("[data-e2e=auth-form-login]").fill(email)
  await page.locator("[data-e2e=auth-form-password]").fill(password)
  await page.locator("[data-e2e=auth-form-submit]").click()
  await expect(page.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
}

/**
 * Saves the page at `width` as tall as its content, by making the window that tall: a full-page
 * screenshot of a short window would draw the phone tab bar, which is fixed, in the middle.
 */
async function shoot(page: Page, width: number, path: string): Promise<void> {
  const height = width > 1000 ? 900 : 844
  await page.setViewportSize({ width, height })
  await page.evaluate(() => document.fonts.ready)
  const content = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.setViewportSize({ width, height: Math.max(height, content) })
  await page.screenshot({ path, animations: `disabled` })
}

if (walk) {
  test(`screen walk of ${walk.app} ${walk.route} as ${walk.role} ${walk.state ?? ``}`, async ({ browser, request }) => {
    // Twelve screenshots and two sign-ins take longer than one spec's 60 s on a loaded machine.
    test.setTimeout(600_000)
    const base = walk.app === `spa` ? appBase : adminBase
    for (const language of LANGUAGES) {
      const email = walk.role === `guest` ? null : await account(request)
      const logins = email ? [email] : []
      let device: BrowserContext | undefined
      try {
        const prepared = email && walk.state
          ? await WALK_STATES[walk.state].setup({
            request,
            browser,
            email,
            password,
            appBase,
            adminBase,
          })
          : {}
        logins.push(...prepared.cleanup ?? [])
        if (email) await signOff(request, email, walk.role === `operator`)
        const route = fillRoute(walk.route, prepared.params ?? {})
        device = await browser.newContext({
          locale: language === `ar` ? `ar-EG` : `en-US`,
          timezoneId: `Etc/UTC`,
        })
        await device.addInitScript((lang) => localStorage.setItem("language", lang), language)
        const page = await device.newPage()
        if (email) await signInTo(page, walk, email)
        // The website renders on the server and has no `#app`; its language is in the path.
        if (walk.app === `site`) await page.goto(`${siteBase}${siteRoute(route, language)}`)
        else await gotoApp(page, `${base}${route}`, page.locator("#app > *").first())
        // The language's words load after the page: a cold dev server can take a while.
        await expect(page.locator("html")).toHaveAttribute("lang", language, { timeout: 60_000 })
        await page.waitForLoadState("networkidle")
        for (const theme of THEMES) {
          await page.emulateMedia({ colorScheme: theme })
          for (const width of WIDTHS) {
            await shoot(page, width, shotPath(walk.out, language, theme, width))
          }
        }
      } finally {
        await device?.close()
        for (const login of logins) {
          const response = await request.post(`${appBase}/api/test/cleanup-user`, {
            data: { login },
          })
          expect.soft(response.status(), await response.text()).toBe(200)
        }
      }
    }
  })
}
// Temporary: CI measurement, reverted by the next commit.
