import type { APIRequestContext, BrowserContext } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The admin app on its own host: an operator signs in there, lands on the dashboard,
 * finds a person and blocks them. The person's open page signs out, their session is gone and their password no longer
 * signs in.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

function address(name: string): string {
  return `e2e-admin-${name}-${uuidV7().slice(-8)}@example.com`
}

async function cleanup(request: APIRequestContext, email: string) {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/** Creates `email`'s account over the API and signs that request out again. */
async function signUp(request: APIRequestContext, email: string) {
  const response = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const signedOut = await request.post(`${appBase}/api/auth/sign-out`, { headers })
  expect(signedOut.ok(), await signedOut.text()).toBe(true)
}

test.describe("the admin app", () => {
  test("strategy history stays keyboard accessible when the report request needs a retry", async ({ browser, request }) => {
    const email = address("reports")
    const admin = await browser.newContext({ baseURL: adminBase })
    try {
      await signUp(request, email)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: email, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)
      const ops = await admin.newPage()
      const card = ops.locator("[data-e2e=strategy-report]")
      const latest = {
        cadence: "daily",
        start: "2026-12-27",
        end: "2026-12-27",
        signUps: 4,
        started: 0,
        ended: 0,
        action: "none",
        previous: null,
        issues: [],
      }
      let failed = true
      await ops.route("**/api/admin/strategy-reports", (route) => {
        if (failed) {
          failed = false
          return route.fulfill({ status: 503, json: {} })
        }
        return route.fulfill({
          json: [latest, { ...latest, start: "2026-12-25", end: "2026-12-25", issues: [42] }, {
            ...latest,
            cadence: "weekly",
            start: "2026-12-21",
          }],
        })
      })
      await gotoApp(ops, `${adminBase}/sign-in`, ops.locator("[data-e2e=auth-form-login]"))
      await ops.locator("[data-e2e=auth-form-login]").fill(email)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(card.getByRole("alert")).toBeVisible()
      await expect(ops.locator("[data-e2e=admin-dashboard-stats]")).toBeVisible()
      await card.getByRole("button", { name: "Try again" }).press("Enter")
      await expect(card.getByRole("radio", { name: "Daily" })).toBeFocused()
      for (const width of [390, 1440]) {
        await ops.setViewportSize({ width, height: 900 })
        const picker = card.getByRole("combobox", { name: "Report date" })
        await expect(picker).toHaveValue(latest.start)
        await picker.press("ArrowDown")
        await expect(picker).toBeFocused()
        await expect(card.getByRole("link", { name: "#42" })).toHaveAttribute(
          "href",
          /\/issues\/42$/,
        )
        await card.getByRole("button", { name: "Latest report" }).press("Enter")
        await expect(picker).toBeFocused()
        await expect(picker).toHaveValue(latest.start)
        await card.locator("summary").press("Enter")
        await expect(card.getByRole("table")).toContainText("Unavailable")
        await card.locator("summary").press("Enter")
        await card.getByRole("radio", { name: "Daily" }).press("ArrowRight")
        const weekly = card.getByRole("radio", { name: "Weekly" })
        await expect(weekly).toBeFocused()
        await expect(picker).toHaveValue("2026-12-21")
        await weekly.press("ArrowLeft")
      }
    } finally {
      await admin.close()
      await cleanup(request, email)
    }
  })

  test("an operator finds and blocks a person, whose session ends and whose sign-in is refused", async ({ browser, page, request }) => {
    const operatorEmail = address("ops")
    const targetEmail = address("ada")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, operatorEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      // The person is signed in to the product, with the page open.
      await signIn(page, targetEmail, password)

      // The operator signs in on the admin host, which has a cookie of its own.
      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/`)
      await expect(ops).toHaveURL(`${adminBase}/sign-in`)
      await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops).toHaveURL(`${adminBase}/`)
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
      await expect(ops.locator("[data-e2e=admin-dashboard-stats]")).toContainText("People")
      await expect(ops.locator("[data-e2e=admin-chart-sign-ups] svg").first()).toBeVisible()

      // The sidebar opens the people.
      await ops.getByRole("navigation", { name: "Admin sections" })
        .getByRole("link", { name: "Users" }).click()
      await expect(ops).toHaveURL(`${adminBase}/users`)
      await expect(ops.locator("[data-e2e=admin-users-title]")).toBeVisible()

      // Finds the person by address and opens their page.
      await ops.locator("[data-e2e=admin-users-filters] [data-e2e=filter-search]").fill(targetEmail)
      await expect(ops).toHaveURL(new RegExp(`\\?q=${encodeURIComponent(targetEmail)}`))
      const row = ops.locator("[data-e2e=admin-users-list] a")
      await expect(row).toHaveCount(1)
      // Opened from a list scrolled down on a short screen, the person's page starts at its top.
      await ops.setViewportSize({ width: 390, height: 200 })
      // On a phone the person's column keeps its width, so the name does not wrap letter by letter.
      const cell = await row.locator("xpath=ancestor::td").boundingBox()
      expect(cell?.width ?? 0).toBeGreaterThanOrEqual(192)
      // On a phone the table shows that column alone, with the role and status under the name, so
      // nothing is cut at its edge.
      const table = ops.locator("[data-e2e=admin-users-list] table")
      expect(await table.evaluate((t) => t.scrollWidth - (t.parentElement?.clientWidth ?? 0)))
        .toBeLessThanOrEqual(0)
      const badges = ops.locator("[data-e2e=admin-user-phone-badges]")
      await expect(badges).toBeVisible()
      await expect(badges).toContainText("Viewer")
      await ops.evaluate(() => globalThis.scrollTo(0, document.body.scrollHeight))
      await expect.poll(() => ops.evaluate(() => globalThis.scrollY)).toBeGreaterThan(0)
      await row.click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toContainText(targetEmail)
      await expect.poll(() => ops.evaluate(() => globalThis.scrollY)).toBe(0)
      // On a phone the person's tabs stay in one row that scrolls sideways inside the page, and the
      // keyboard still reaches the last one and scrolls it into view.
      const tabs = ops.getByRole("tab")
      const tops = await tabs.evaluateAll((all) =>
        all.map((tab) => Math.round(tab.getBoundingClientRect().top))
      )
      expect(tops.length).toBeGreaterThan(5)
      expect(new Set(tops).size).toBe(1)
      await tabs.first().focus()
      await ops.keyboard.press("End")
      await expect(tabs.last()).toBeFocused()
      await expect(tabs.last()).toBeInViewport({ ratio: 0.9 })
      // The row scrolled, not the page.
      expect(await ops.getByRole("tablist").evaluate((list) => list.scrollLeft)).toBeGreaterThan(0)
      expect(await ops.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      await ops.setViewportSize({ width: 1280, height: 720 })
      await ops.getByRole("tab", { name: /Sessions/ }).click()
      await expect(ops).toHaveURL(/\?tab=sessions$/)
      await expect(ops.locator("[data-e2e=admin-user-sessions] li")).toHaveCount(1)

      // Blocks them: the dialog only confirms, it asks for no password.
      await ops.locator("[data-e2e=admin-user-menu]").click()
      await ops.locator("[data-e2e=admin-block-open]").click()
      await ops.locator("[data-e2e=admin-action-submit]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText("is blocked")
      await expect(ops.locator("[data-e2e=admin-user-blocked-notice]")).toBeVisible()
      await expect(ops.locator("[data-e2e=admin-user-sessions] li")).toHaveCount(0)
      await ops.getByRole("tab", { name: "Activity" }).click()
      await expect(ops.locator("[data-e2e=admin-user-audits]")).toContainText(
        "Blocked by an operator",
      )

      // The person's open page signs out, and their session is gone. The API closes their sockets
      // at once; its 15-second recheck of every socket would too, so this does not tell the two apart.
      await expect(page.locator("[data-e2e=auth-form-login]")).toBeVisible({ timeout: 8_000 })
      expect((await page.request.get(`${appBase}/api/auth/me`)).status()).toBe(401)
      await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))

      // Their password no longer signs in, through the form or the API.
      await page.locator("[data-e2e=auth-form-login]").fill(targetEmail)
      await page.locator("[data-e2e=auth-form-password]").fill(password)
      const refused = page.waitForResponse((response) =>
        response.url().endsWith("/api/auth/password/check")
      )
      await page.locator("[data-e2e=auth-form-submit]").click()
      expect((await refused).status()).toBe(401)
      await expect(page.locator("[data-e2e=auth-form-login]")).toBeVisible()
      const again = await request.post(`${appBase}/api/auth/password/check`, {
        headers,
        data: { login: targetEmail, password },
      })
      expect(again.status()).toBe(401)
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, operatorEmail)
    }
  })

  test("an operator finds a person from the Ctrl K palette, then opens Block's confirmation from This page", async ({ browser, request }) => {
    const operatorEmail = address("ops")
    const targetEmail = address("eve")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, operatorEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()

      // The rail's Search entry opens the palette with focus in its field; Escape closes it and
      // gives focus back to the entry.
      const palette = ops.locator("dialog[data-e2e=search]")
      const entry = ops.locator("[data-e2e=shell-search-rail] button")
      await expect(entry).toHaveAttribute("aria-keyshortcuts", "Control+K")
      await entry.click()
      await expect(palette).toBeVisible()
      await expect(palette.getByRole("combobox")).toBeFocused()
      await ops.keyboard.press("Escape")
      await expect(palette).toBeHidden()
      await expect(entry).toBeFocused()

      // Ctrl K opens it from the page; part of the address offers Find user, which opens the
      // users list filtered by it.
      await ops.keyboard.press("ControlOrMeta+k")
      await expect(palette).toBeVisible()
      const part = targetEmail.slice(0, targetEmail.indexOf("@") + 4)
      await palette.getByRole("combobox").fill(part)
      await palette.getByRole("option", { name: /Find user/ }).click()
      await expect(palette).toBeHidden()
      await expect(ops).toHaveURL(`${adminBase}/users?q=${encodeURIComponent(part)}`)
      const row = ops.locator("[data-e2e=admin-users-list] a")
      await expect(row).toHaveCount(1)
      await expect(row).toContainText(targetEmail)

      // On the person's page, This page offers Block, which opens the same confirmation as the
      // menu's Block and blocks no one until it is confirmed.
      await row.click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toBeVisible()
      await ops.keyboard.press("ControlOrMeta+k")
      await expect(palette).toBeVisible()
      await expect(palette.getByText("This page", { exact: true })).toBeVisible()
      await palette.getByRole("combobox").fill("block")
      await palette.getByRole("option", { name: "Block", exact: true }).click()
      await expect(palette).toBeHidden()
      const confirm = ops.locator("[data-e2e=admin-action-dialog]")
      await expect(confirm).toBeVisible()
      await expect(confirm.locator(":focus")).toHaveCount(1)
      await ops.keyboard.press("Escape")
      await expect(confirm).toBeHidden()
      // Escape hands focus to the "More actions" button, as when Block is picked from that menu.
      await expect(ops.locator("[data-e2e=admin-user-menu]")).toBeFocused()
      await expect(ops.locator("[data-e2e=admin-user-status]")).toContainText("Active")
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, operatorEmail)
    }
  })

  test("an operator reopens a person they opened from the palette's Recent, which sign-out forgets", async ({ browser, request }) => {
    const operatorEmail = address("ops")
    const targetEmail = address("max")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, operatorEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      const signInAsOperator = async () => {
        await ops.goto(`${adminBase}/sign-in`)
        await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
        await ops.locator("[data-e2e=auth-form-password]").fill(password)
        await ops.locator("[data-e2e=auth-form-submit]").click()
        await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
      }
      await signInAsOperator()

      // Open the person's page from the list, then leave it with a full reload.
      await ops.goto(`${adminBase}/users?q=${encodeURIComponent(targetEmail)}`)
      await ops.locator("[data-e2e=admin-users-list] a", { hasText: targetEmail }).click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toBeVisible()
      const personUrl = ops.url()
      expect(personUrl).toMatch(/\/users\/\d+$/)
      await ops.goto(`${adminBase}/`)
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()

      // With nothing typed, the person is first under Recent; Enter opens their page.
      const palette = ops.locator("dialog[data-e2e=search]")
      await ops.keyboard.press("ControlOrMeta+k")
      await expect(palette).toBeVisible()
      await expect(palette.getByText("Recent", { exact: true })).toBeVisible()
      await expect(palette.getByRole("option").first()).toContainText(targetEmail)
      await ops.keyboard.press("Enter")
      await expect(palette).toBeHidden()
      await expect(ops).toHaveURL(personUrl)
      await expect(ops.locator("[data-e2e=admin-user-title]")).toBeVisible()

      // Signing out forgets them: the next operator on this device does not see the person.
      await ops.keyboard.press("ControlOrMeta+k")
      await palette.getByRole("combobox").fill("sign out")
      await palette.getByRole("option", { name: "Sign out", exact: true }).click()
      await expect(ops.locator("[data-e2e=auth-form-login]")).toBeVisible()
      await signInAsOperator()
      await ops.keyboard.press("ControlOrMeta+k")
      await expect(palette).toBeVisible()
      await expect(palette.getByRole("option").first()).toBeVisible()
      await expect(palette.getByRole("option", { name: new RegExp(targetEmail) })).toHaveCount(0)
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, operatorEmail)
    }
  })

  test("the dashboard skips blog, catalog and billing code until a module route opens directly", async ({ browser, request }) => {
    const operatorEmail = address("ops")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, operatorEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      const requested: string[] = []
      ops.on("request", (req) => requested.push(req.url()))

      await ops.goto(`${adminBase}/`)
      await expect(ops).toHaveURL(`${adminBase}/sign-in`)
      await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops).toHaveURL(`${adminBase}/`)
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
      await expect(ops.locator("[data-e2e=admin-dashboard-stats]")).toContainText("People")

      expect(requested.filter((url) => /\/modules\/(blog|catalog|billing)\//.test(url))).toEqual(
        [],
      )

      await ops.goto(`${adminBase}/blog`)
      await expect(ops.locator("[data-e2e=admin-blog-title]")).toBeVisible()

      await ops.goto(`${adminBase}/billing`)
      await expect(ops.locator("[data-e2e=admin-billing-title]")).toBeVisible()
    } finally {
      await admin?.close()
      await cleanup(request, operatorEmail)
    }
  })
})
