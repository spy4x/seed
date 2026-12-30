import type { APIRequestContext, BrowserContext, Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The admin app's audit log: an operator finds a person's sign-up by their address, opens
 * the person from the log, switches to the timeline and downloads the CSV, which the log then
 * records as the operator's own action.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const userAgent = `AuditBrowser/${"1234567890".repeat(10)}`
const password = "Passw0rd!"
const OPERATOR = 2

function address(name: string): string {
  return `e2e-audit-${name}-${uuidV7().slice(-8)}@example.com`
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
    headers: { ...headers, "user-agent": userAgent },
    data: { email, password },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const signedOut = await request.post(`${appBase}/api/auth/sign-out`, { headers })
  expect(signedOut.ok(), await signedOut.text()).toBe(true)
}

/** Today's UTC day, as the date filter and the address spell it. */
function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Picks an event by keyboard: types in its menu, steps past "Every event" to the match. */
async function chooseEvent(page: Page, words: string) {
  await page.locator("[data-e2e=filter-event]").click()
  const search = page.locator("[data-e2e=filter-menu-search]")
  await search.fill(words)
  await search.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
}

async function chooseDays(page: Page, from: string, to: string) {
  await page.locator("[data-e2e=filter-dates]").click()
  await page.locator("[data-e2e=date-range-from]").fill(from)
  await page.locator("[data-e2e=date-range-to]").fill(to)
  await page.locator("[data-e2e=date-range-apply]").click()
}

/** Whether every line of a detail cell shows whole, none of it cut off. */
function fits(box: Element): boolean {
  return [...box.children].every((line) =>
    line.scrollHeight <= line.clientHeight && line.scrollWidth <= line.clientWidth
  )
}

test.describe("the admin audit log", () => {
  test("an operator filters the log by a person, opens them and exports the CSV", async ({ browser, request }) => {
    const operatorEmail = address("ops")
    const targetEmail = address("ada")
    let admin: BrowserContext | null = null
    // Read before the sign-ups, so the range holds them even when the run crosses midnight.
    const firstDay = utcDay()
    try {
      await signUp(request, operatorEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase, acceptDownloads: true })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/`)
      await expect(ops).toHaveURL(`${adminBase}/sign-in`)
      await expect(ops.locator("[data-e2e=auth-form-login]")).toBeVisible()
      await ops.locator("[data-e2e=auth-form-login]").fill(operatorEmail)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()

      await ops.getByRole("navigation", { name: "Admin sections" })
        .getByRole("link", { name: "Audit log" }).click()
      await expect(ops).toHaveURL(`${adminBase}/audit`)
      await expect(ops.locator("[data-e2e=admin-audit-title]")).toBeVisible()

      // Each filter goes into the address as it is chosen.
      await ops.locator("[data-e2e=filter-search]").fill(targetEmail)
      await expect(ops).toHaveURL(new RegExp(`person=${encodeURIComponent(targetEmail)}`))
      await chooseEvent(ops, "signed up")
      await expect(ops).toHaveURL(/[?&]event=account%3A1(&|$)/)
      const lastDay = utcDay()
      await chooseDays(ops, firstDay, lastDay)
      await expect(ops).toHaveURL(new RegExp(`[?&]from=${firstDay}&to=${lastDay}(&|$)`))
      const rows = ops.locator("[data-e2e=admin-audit-table] tbody tr")
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText("Signed up")

      // The full address and browser fit in the visible cell without hovering or scrolling.
      for (const width of [390, 1440]) {
        await ops.setViewportSize({ width, height: 800 })
        const cells = rows.first().getByRole("cell")
        await expect(cells).toHaveCount(width === 390 ? 2 : 6)
        const detail = cells.nth(width === 390 ? 1 : 4).locator("[data-e2e=admin-audit-detail]")
        await expect(detail).toBeVisible()
        await expect(detail).toContainText(targetEmail)
        await expect(detail).toContainText(userAgent)
        expect(await detail.evaluate(fits)).toBe(true)
      }

      // The longest address wraps inside its column: all of it shows, and the detail beside it
      // keeps the wider share. The sign-up came from this machine, so the log's answer is
      // rewritten to carry the address.
      const auditList = /\/api\/admin\/audit\?/
      // Only the browser reliably resolves admin.localhost on the CI stack.
      const log = await ops.evaluate(async () => {
        const response = await fetch(`/api/admin/audit${location.search}`)
        if (!response.ok) throw new Error(`Audit log returned ${response.status}`)
        return response.json()
      })
      expect(log.entries).toHaveLength(1)
      const showAddress = async (ip: string) => {
        await ops.unroute(auditList)
        const json = { ...log, entries: [{ ...log.entries[0], ip }] }
        await ops.route(auditList, (route) => route.fulfill({ json }))
        await ops.reload()
      }
      /** How the address cell's text is drawn: its lines, whether any is cut, and the room. */
      const measureAddress = () =>
        rows.first().evaluate((row) => {
          const [detail, cell] = [...row.querySelectorAll("td")].slice(-2)
          const text = cell.querySelector("span")!
          const range = document.createRange()
          range.selectNodeContents(text)
          const scroller = row.closest("table")!.parentElement!
          return {
            lines: range.getClientRects().length,
            cut: text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight,
            width: text.getBoundingClientRect().width,
            detailWidth: detail.getBoundingClientRect().width,
            scrollsSideways: scroller.scrollWidth > scroller.clientWidth,
          }
        })
      const ipv6 = "2001:0db8:85a3:1234:5678:8a2e:0370:7334"
      const addressCell = rows.first().getByRole("cell").nth(5)
      await showAddress(ipv6)
      await expect(addressCell).toHaveText(ipv6)
      const long = await measureAddress()
      expect(long.width).toBeLessThan(long.detailWidth)
      expect(long.lines).toBeGreaterThan(1)
      expect(long.cut).toBe(false)
      expect(long.scrollsSideways).toBe(false)
      expect(
        await rows.first().getByRole("cell").nth(4).locator("[data-e2e=admin-audit-detail]")
          .evaluate(fits),
      ).toBe(true)

      // A full IPv4 address stays on one line, on the narrowest screen that shows its column.
      await ops.setViewportSize({ width: 768, height: 800 })
      await showAddress("192.0.2.123")
      await expect(addressCell).toHaveText("192.0.2.123")
      expect((await measureAddress()).lines).toBe(1)
      await ops.setViewportSize({ width: 1440, height: 800 })
      await ops.unroute(auditList)
      await ops.reload()
      await expect(rows).toHaveCount(1)

      // The timeline shows the same entry; the view is part of the address too.
      await ops.locator("[data-e2e=admin-audit-view]").getByRole("button", { name: "Timeline" })
        .click()
      await expect(ops).toHaveURL(/view=timeline/)
      await expect(ops.locator("[data-e2e=admin-audit-timeline] li")).toHaveCount(1)

      // The CSV holds what the filter shows.
      const [download] = await Promise.all([
        ops.waitForEvent("download"),
        ops.locator("[data-e2e=admin-audit-export]").click(),
      ])
      expect(download.suggestedFilename()).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/)
      const csv = await readFile(await download.path(), "utf8")
      const lines = csv.trim().split(/\r?\n/)
      expect(lines[0]).toContain("Time (UTC)")
      expect(lines).toHaveLength(2)
      expect(lines[1]).toContain(targetEmail)
      expect(lines[1]).toContain("signed_up")

      // Clear takes the choices away and leaves the person, whom the search then lets go.
      await ops.locator("[data-e2e=filter-clear]").click()
      await expect(ops).toHaveURL(
        `${adminBase}/audit?person=${encodeURIComponent(targetEmail)}&view=timeline`,
      )
      await ops.locator("[data-e2e=filter-search]").fill("")
      await expect(ops).toHaveURL(`${adminBase}/audit?view=timeline`)

      // The export is itself in the log, under the operator's name.
      await chooseEvent(ops, "audit log exported")
      await ops.locator("[data-e2e=filter-search]").fill(operatorEmail)
      await expect(ops.locator("[data-e2e=admin-audit-timeline] li")).toHaveCount(1)

      // An address no one has leaves nothing, and the field keeps focus while it applies.
      await chooseDays(ops, firstDay, utcDay())
      const ip = ops.locator("[data-e2e=admin-audit-ip]")
      await ip.pressSequentially("192.0.2.")
      await expect(ops).toHaveURL(/[?&]ip=192\.0\.2\.(&|$)/)
      await expect(ops.locator("[data-e2e=admin-audit-clear]")).toBeVisible()
      await expect(ip).toBeFocused()
      await ops.locator("[data-e2e=admin-audit-clear]").press("Enter")
      await expect(ops).toHaveURL(
        `${adminBase}/audit?person=${encodeURIComponent(operatorEmail)}&view=timeline`,
      )
      await expect(ip).toHaveValue("")
      await expect(ops.locator("[data-e2e=admin-audit-timeline] li").first()).toBeVisible()
      await expect(ops.locator("[data-e2e=filter-search]")).toBeFocused()

      // The person's name opens their page.
      await ops.locator("[data-e2e=admin-audit-view]").getByRole("button", { name: "Table" })
        .click()
      await ops.locator("[data-e2e=filter-search]").fill(targetEmail)
      await expect(ops).toHaveURL(new RegExp(`person=${encodeURIComponent(targetEmail)}`))
      await rows.first().getByRole("link", { name: targetEmail }).first().click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toContainText(targetEmail)

      // On a phone the page and the row fit without scrolling sideways.
      await ops.goBack()
      await expect(rows.first()).toBeVisible()
      await ops.setViewportSize({ width: 390, height: 800 })
      expect(await ops.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      // The Event cell names the person, who set no name, by their address; it fits the screen
      // and keeps its domain on one line.
      const phoneLine = rows.first().locator("[data-e2e=admin-audit-people-phone]")
      await expect(phoneLine).toContainText(targetEmail)
      const domain = await phoneLine.evaluate((line) => {
        // The address ends the name, so its domain is the last characters of the name's last
        // text node, however the name is split into nodes.
        const name = [...line.querySelectorAll("bdi")].find((bdi) => bdi.textContent?.includes("@"))
        const text = name?.lastChild
        if (
          !text || text.nodeType !== Node.TEXT_NODE || !text.textContent?.endsWith("example.com")
        ) {
          return null
        }
        const range = document.createRange()
        range.setStart(text, text.textContent.length - "example.com".length)
        range.setEnd(text, text.textContent.length)
        return {
          lines: range.getClientRects().length,
          right: Math.ceil(line.closest("tr")!.getBoundingClientRect().right),
        }
      })
      expect(domain).toEqual({ lines: 1, right: expect.any(Number) })
      expect(domain!.right).toBeLessThanOrEqual(390)
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, operatorEmail)
    }
  })
})
