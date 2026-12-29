import type { APIRequestContext, BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { enrolTotp } from "./fixtures/totp.ts"

/**
 * The people actions of the admin app: an administrator finds their own row marked "You",
 * exports the filtered list as CSV, ends one of a person's two sessions, changes their role and
 * mails them the way to "Forgot password", and each shows on the person's Activity tab.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const ADMINISTRATOR = 4

function address(name: string): string {
  return `e2e-admin-users-${name}-${uuidV7().slice(-8)}@example.com`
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

/**
 * Picks an action of the person's "More actions" menu with the keyboard: the message of the action
 * before covers the button until it fades, and a click would wait for that. An opening menu focuses
 * its first item a moment after it shows, so a key pressed before that would pick the first item.
 */
async function openAction(ops: Page, action: string): Promise<void> {
  await ops.locator("[data-e2e=admin-user-menu]").press("Enter")
  await expect(ops.locator("[role=menuitem]:focus")).toBeVisible()
  await ops.locator(`[data-e2e=${action}]`).press("Enter")
}

/** Signs `email` in on the admin host and opens the people. */
async function openAdmin(admin: BrowserContext, email: string): Promise<Page> {
  const ops = await admin.newPage()
  await ops.goto(`${adminBase}/sign-in`)
  await ops.locator("[data-e2e=auth-form-login]").fill(email)
  await ops.locator("[data-e2e=auth-form-password]").fill(password)
  await ops.locator("[data-e2e=auth-form-submit]").click()
  await expect(ops).toHaveURL(`${adminBase}/`)
  await ops.locator("[data-e2e=rail-shell-rail] a[href='/users']").click()
  await expect(ops.locator("[data-e2e=admin-users-title]")).toBeVisible()
  return ops
}

async function search(ops: Page, query: string): Promise<void> {
  await ops.locator("[data-e2e=admin-users-filters] [data-e2e=filter-search]").fill(query)
  await expect(ops).toHaveURL(new RegExp(`\\?q=${encodeURIComponent(query)}`))
  await expect(ops.locator("[data-e2e=admin-users-list] tbody tr")).toHaveCount(1)
}

test.describe("the people actions of the admin app", () => {
  test("an administrator exports, ends one session, changes a role and sends a reset email", async ({ browser, playwright, request }) => {
    const adminEmail = address("admin")
    const targetEmail = address("ada")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, adminEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: adminEmail, role: ADMINISTRATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      // The person is signed in on two devices. Only their sessions matter here, so no page opens.
      for (let count = 0; count < 2; count++) {
        const device = await playwright.request.newContext()
        const signedIn = await device.post(`${appBase}/api/auth/password/check`, {
          headers,
          data: { login: targetEmail, password },
        })
        const answer = await signedIn.text()
        await device.dispose()
        expect(signedIn.ok(), answer).toBe(true)
      }

      admin = await browser.newContext({ baseURL: adminBase, acceptDownloads: true })
      const ops = await openAdmin(admin, adminEmail)

      // The administrator's own row says "You"; the person, who set no name, shows their address
      // once.
      await search(ops, adminEmail)
      await expect(ops.locator("[data-e2e=admin-user-you]")).toHaveCount(1)
      await search(ops, targetEmail)
      await expect(ops.locator("[data-e2e=admin-user-you]")).toHaveCount(0)
      const row = ops.locator("[data-e2e=admin-users-list] tbody tr")
      expect((await row.textContent())?.split(targetEmail).length).toBe(2)

      // The export holds exactly the filtered list.
      const downloaded = ops.waitForEvent("download")
      await ops.locator("[data-e2e=admin-users-export]").click()
      const download = await downloaded
      expect(download.suggestedFilename()).toMatch(/^users-\d{4}-\d{2}-\d{2}\.csv$/)
      const csv = (await Deno.readTextFile(await download.path())).replace(/^\uFEFF/, "")
      const lines = csv.trim().split("\r\n")
      expect(lines[0]).toBe(
        "ID,First name,Last name,Address,Role,Status,Created,Last seen,Blocked at",
      )
      expect(lines.length).toBe(2)
      expect(lines[1]).toContain(`,${targetEmail},viewer,active,`)

      // Ends the session of one device; the other stays.
      await row.locator("a").first().click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toHaveText(targetEmail)
      await ops.getByRole("tab", { name: /Sessions/ }).click()
      const sessions = ops.locator("[data-e2e=admin-user-sessions] li")
      await expect(sessions).toHaveCount(2)
      await sessions.first().locator("[data-e2e=admin-session-end-open]").click()
      await expect(ops.locator("[data-e2e=admin-action-session]")).toBeVisible()
      await ops.locator("[data-e2e=admin-action-submit]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText("Ended one of")
      await expect(sessions).toHaveCount(1)

      // Changes the role in the dialog's picker.
      await openAction(ops, "admin-change-role-open")
      const dialog = ops.locator("[data-e2e=admin-action-dialog]")
      await expect(dialog.getByRole("radio")).toHaveCount(3)
      // A choice chip hides its radio, so the chip's label takes the click. The inner locator of
      // `has` is matched inside each label, so it starts from the page, not from the dialog.
      const supervisor = dialog.getByRole("radio", { name: "Supervisor" })
      await dialog.locator("label", { has: ops.getByRole("radio", { name: "Supervisor" }) }).click()
      await expect(supervisor).toBeChecked()
      await ops.locator("[data-e2e=admin-action-submit]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText("is now a supervisor")
      await expect(ops.locator("[data-e2e=admin-user-card]")).toContainText("Supervisor")

      // Mails the way to "Forgot password".
      await openAction(ops, "admin-password-reset-open")
      await expect(dialog).toContainText(targetEmail)
      await ops.locator("[data-e2e=admin-action-submit]").click()
      await expect(ops.locator("[data-e2e=toasts]")).toContainText("password-reset email")
      await expect.poll(async () => {
        const response = await request.post(`${appBase}/api/test/last-mail`, {
          data: { email: targetEmail },
        })
        return response.ok() ? ((await response.json()) as { subject: string }).subject : null
      }, { timeout: 20_000, message: "the worker mails the reset email" }).toBe(
        "Reset your password",
      )

      // Each action is on the person's trail.
      await ops.getByRole("tab", { name: "Activity" }).click()
      const trail = ops.locator("[data-e2e=admin-user-audits]")
      await expect(trail).toContainText("Role changed")
      await expect(trail).toContainText("from viewer to supervisor")
      await expect(trail).toContainText("Password-reset email sent by an operator")
      await expect(trail).toContainText("Sessions ended")

      // On a phone the list page fits the screen, and the Role menu offers every role.
      await ops.setViewportSize({ width: 390, height: 800 })
      await ops.goto(`${adminBase}/users?q=${encodeURIComponent(targetEmail)}`)
      await expect(ops.locator("[data-e2e=admin-users-list] tbody tr")).toHaveCount(1)
      await ops.locator("[data-e2e=filter-role]").click()
      const administrator = ops.getByRole("menuitemradio", { name: "Administrator" })
      await expect(administrator).toBeInViewport({ ratio: 1 })
      await ops.keyboard.press("Escape")
      await ops.locator("[data-e2e=filter-role]").click()
      await administrator.click()
      await ops.locator("[data-e2e=admin-users-clear]").press("Enter")
      await expect(ops.locator("[data-e2e=admin-users-list] tbody tr")).toHaveCount(1)
      await expect(ops.locator("[data-e2e=filter-search]")).toBeFocused()
      const overflow = await ops.evaluate(() => {
        const width = document.documentElement.clientWidth
        const rows = document.querySelectorAll(
          "[data-e2e^=admin-users-] , [data-e2e=admin-users-list] tr",
        )
        return {
          page: document.documentElement.scrollWidth - width,
          rows: [...rows].filter((row) => row.getBoundingClientRect().right > width)
            .map((row) => row.getAttribute("data-e2e") ?? row.tagName),
        }
      })
      expect(overflow).toEqual({ page: 0, rows: [] })
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, adminEmail)
    }
  })

  test("an administrator turns off a person's two-factor on a phone", async ({ browser, playwright, request }) => {
    const adminEmail = address("totp-admin")
    const targetEmail = address("totp-ada")
    let admin: BrowserContext | null = null
    try {
      await signUp(request, adminEmail)
      await signUp(request, targetEmail)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: adminEmail, role: ADMINISTRATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      // The person signs in on one device and connects an authenticator app there.
      const device = await playwright.request.newContext()
      const signedIn = await device.post(`${appBase}/api/auth/password/check`, {
        headers,
        data: { login: targetEmail, password },
      })
      expect(signedIn.ok(), await signedIn.text()).toBe(true)
      await enrolTotp(device, appBase, password)
      await device.dispose()

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await openAdmin(admin, adminEmail)
      await search(ops, targetEmail)
      await ops.locator("[data-e2e=admin-users-list] tbody tr a").first().click()
      await expect(ops.locator("[data-e2e=admin-user-title]")).toHaveText(targetEmail)
      await ops.setViewportSize({ width: 390, height: 800 })

      const status = ops.locator("[data-e2e=admin-user-two-factor]")
      const sessions = ops.locator("[data-e2e=admin-user-sessions] li")
      const menu = ops.locator("[data-e2e=admin-user-menu]")
      const entry = ops.locator("[data-e2e=admin-reset-totp-open]")
      const dialog = ops.locator("[data-e2e=admin-action-dialog]")
      const openDialog = async () => {
        await menu.press("Enter")
        await expect(ops.locator("[role=menuitem]:focus")).toBeVisible()
        await expect(entry).toBeVisible()
        await entry.press("Enter")
        await expect(dialog).toBeVisible()
      }

      await ops.getByRole("tab", { name: /Sessions/ }).click()
      await expect(sessions).toHaveCount(1)
      await ops.getByRole("tab", { name: "Overview" }).click()
      await expect(status).toContainText("On")

      // Escape changes nothing.
      await openDialog()
      await ops.keyboard.press("Escape")
      await expect(dialog).toHaveCount(0)
      await expect(menu).toBeFocused()
      await expect(status).toContainText("On")
      await ops.getByRole("tab", { name: /Sessions/ }).click()
      await expect(sessions).toHaveCount(1)
      await ops.getByRole("tab", { name: "Overview" }).click()

      await openDialog()
      await ops.locator("[data-e2e=admin-action-submit]").press("Enter")
      await expect(dialog).toHaveCount(0)
      await expect(menu).toBeFocused()
      await expect(status).toContainText("Off")
      await ops.getByRole("tab", { name: /Sessions/ }).click()
      await expect(sessions).toHaveCount(0)
      await menu.press("Enter")
      await expect(ops.locator("[role=menuitem]:focus")).toBeVisible()
      await expect(entry).toHaveCount(0)
    } finally {
      await admin?.close()
      await cleanup(request, targetEmail)
      await cleanup(request, adminEmail)
    }
  })
})
