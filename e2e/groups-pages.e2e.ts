import { AxeBuilder } from "@axe-core/playwright"
import { expectNotCovered } from "@jsr/spy4x__preact-playwright"
import { callCommand, seedGroup } from "./fixtures/commands.ts"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { createGroup, groupLink, openGroup, openGroupTab } from "./fixtures/groups.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }

test.describe("group list and settings pages", () => {
  test("creates a group on its own page, and each row of the list opens that group's page", async ({ page, request }) => {
    const email = "e2e_groups_pages_user@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Groups" }).click()
      await expect(page.getByRole("heading", { level: 1, name: "Groups" })).toBeVisible()
      await expect(page.locator("[data-e2e=group-item-name]")).toHaveCount(1)

      await createGroup(page, "Trip")
      await expect(page.locator("[data-e2e=group-general-role]")).toHaveText("Owner")
      // The create page gave its place in the history to the group's page.
      await page.goBack()
      await expect(page).toHaveURL("/groups")

      // Each row is one link to the group's page; the new group is the current one.
      await expect(page.locator("[data-e2e=group-item-name]").filter({ hasText: "Trip" }))
        .toHaveCount(1)
      await expect(groupLink(page, "Trip")).toHaveAccessibleName("Trip, current group")
      await expect(page.getByRole("button", { name: /Open notes/ })).toHaveCount(0)
      await openGroup(page, "Personal")
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Personal")
      await page.getByRole("link", { name: "Back to groups" }).click()
      await expect(page).toHaveURL("/groups")
    } finally {
      await cleanup({ soft: true })
    }
  })

  test("the create page says creating a group needs a connection while the browser is offline", async ({ page, request }) => {
    const email = "e2e_groups_pages_offline@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
      await gotoApp(page, "/groups/new", page.locator("[data-e2e=group-name]"))
      await expect(page.locator("[data-e2e=group-offline]")).toHaveCount(0)

      await page.context().setOffline(true)
      await expect(page.locator("[data-e2e=group-offline]")).toContainText(
        "You can fill this in now, but you need a connection to create the group.",
      )
      await page.locator("[data-e2e=group-name]").fill("Trip")

      await page.context().setOffline(false)
      await expect(page.locator("[data-e2e=group-offline]")).toHaveCount(0)
      await expect(page.locator("[data-e2e=group-name]")).toHaveValue("Trip")
    } finally {
      await page.context().setOffline(false)
      await cleanup({ soft: true })
    }
  })

  test("the groups list and a group's General and Members tabs do not scroll sideways at 375 px", async ({ page, request }) => {
    const email = "e2e_groups_pages_narrow@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)
      // Signed in at the default width: below 640 px the connection status that `signIn` waits for
      // is hidden.
      await signIn(page, email, password)
      await page.setViewportSize({ width: 375, height: 812 })
      const longName = "A group with a very long name that must wrap and never push the page wider"
      await seedGroup(page.request, headers, { id: uuidV7(), name: longName })

      const overflow = () =>
        page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      const heading = page.getByRole("heading", { level: 1, name: "Groups" })
      await gotoApp(page, "/groups", heading)
      await expect(heading).toBeVisible()
      await expect(page.locator("[data-e2e=group-item-name]").filter({ hasText: "A group" }))
        .toBeVisible()
      expect(await overflow()).toBeLessThanOrEqual(0)

      await groupLink(page, longName).click()
      await expect(page.getByRole("tab", { name: "General", exact: true }))
        .toHaveAttribute("aria-selected", "true")
      expect(await overflow()).toBeLessThanOrEqual(0)
      await openGroupTab(page, "Members")
      await expect(page.getByRole("heading", { level: 2, name: /^Members/ })).toBeVisible()
      expect(await overflow()).toBeLessThanOrEqual(0)
    } finally {
      await cleanup({ soft: true })
    }
  })

  test("renames a group, deletes it with its confirmation and restores it from the Groups page", async ({ page, request }) => {
    const email = "e2e_groups_lifecycle@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      await gotoApp(page, "/groups", page.getByRole("heading", { level: 1, name: "Groups" }))
      // It stays unpaid: a group someone pays for cannot be deleted.
      await createGroup(page, "Trip", { keepFree: true })

      // The footer shows once the name differs from the saved one.
      await expect(page.locator("[data-e2e=group-save]")).toHaveCount(0)
      // https://github.com/spy4x/seed/issues/3338 — native validation used to hide the field error.
      const name = page.locator("[data-e2e=group-name]")
      const error = page.getByText("Enter a name.", { exact: true })
      await name.fill("")
      await page.locator("[data-e2e=group-save]").click()
      await expect(error).toBeVisible()
      await expect(name).toHaveAttribute("aria-required", "true")
      await expect(name).toHaveAttribute("aria-invalid", "true")
      await expect(name).toHaveAccessibleDescription("Enter a name.")
      await expect(name).toBeFocused()
      await name.fill("Trip 2027")
      await name.press("Enter")
      await expect(page.locator("[data-e2e=group-general-name]")).toHaveText("Trip 2027")
      await expect(error).toBeHidden()
      await expect(name).not.toHaveAttribute("aria-invalid", "true")
      await expect(page.locator("[data-e2e=group-saved]")).toContainText("Trip 2027")
      await expect(page.locator("[data-e2e=group-save]")).toHaveCount(0)

      await page.getByRole("button", { name: "More actions" }).click()
      await page.getByRole("menuitem", { name: "Delete group" }).click()
      const dialog = page.locator("[data-e2e=group-delete-dialog]")
      await expect(dialog.locator("[data-e2e=group-delete-confirmation]"))
        .toContainText("You can restore it from the Groups page for 30 days")
      await dialog.getByRole("button", { name: "Delete group" }).click()
      await expect(page).toHaveURL("/groups")
      await expect(page.locator("[data-e2e=group-item-name]")).toHaveText(["Personal"])
      // The deleted groups wait under a closed disclosure.
      const deletedGroups = page.locator("[data-e2e=deleted-groups]")
      await expect(deletedGroups).not.toHaveAttribute("open")
      await deletedGroups.getByText("Deleted groups (1)").click()
      await expect(page.locator("[data-e2e=deleted-group-name]")).toHaveText(["Trip 2027"])

      await page.getByRole("button", { name: "Restore Trip 2027" }).click()
      await expect(page.locator("[data-e2e=group-item-name]").filter({ hasText: "Trip 2027" }))
        .toHaveCount(1)
      await expect(page.locator("[data-e2e=deleted-group-list]")).toHaveCount(0)
      // No deleted group is left, so focus moves to the restored group's own link.
      await expect(page.locator("[data-e2e=group-open]").filter({ hasText: "Trip 2027" }))
        .toBeFocused()
    } finally {
      await cleanup({ soft: true })
    }
  })

  test("the last group cannot be deleted: the menu item is disabled and says why", async ({ page, request }) => {
    const email = "e2e_groups_last@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      await gotoApp(page, "/groups", page.getByRole("heading", { level: 1, name: "Groups" }))
      await openGroup(page, "Personal")
      await page.getByRole("button", { name: "More actions" }).click()
      await expect(page.locator("[data-e2e=group-delete-open]")).toBeDisabled()
      await expect(page.locator("[data-e2e=group-delete-why]")).toHaveText("It's your only group")

      const groups = await page.request.get(`${apiBase}/api/groups`)
      const [only] = (await groups.json()).groups
      const refused = await callCommand(page.request, headers, `group.delete`, { groupId: only.id })
      expect(refused.status()).toBe(409)
      expect((await refused.json()).error.reason).toBe(`LAST_GROUP`)
    } finally {
      await cleanup({ soft: true })
    }
  })

  test("previews group details on hover or i, switches via keyboard, and keeps touch menu usable", async ({ browser, request }) => {
    const owner = `e2e-groups-preview-${uuidV7().slice(-8)}@example.com`
    const member = `e2e-groups-preview-m-${uuidV7().slice(-8)}@example.com`
    const password = "Passw0rd!"
    const cleanup = async (email: string) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      expect.soft(response.status(), await response.text()).toBe(200)
    }

    const context = await browser.newContext({ baseURL: apiBase, hasTouch: true })
    try {
      for (const email of [owner, member]) {
        const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
          headers,
          data: { email, password },
        })
        expect(signUp.ok()).toBe(true)
      }
      const page = await context.newPage()
      await signIn(page, owner, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      const longName = "عائلة الرحلة " + "FamilyTrip2026".repeat(3)
      const secondId = uuidV7()
      await seedGroup(page.request, headers, { id: secondId, name: longName })
      const added = await request.post(`${apiBase}/api/test/add-member`, {
        data: { login: member, groupId: secondId, role: 1 },
      })
      expect(added.status(), await added.text()).toBe(200)

      await gotoApp(page, "/groups", page.getByRole("heading", { level: 1, name: "Groups" }))
      const row = page.locator(`[data-e2e="group-${secondId}"]`)
      const link = row.locator("[data-e2e=group-open]")
      const card = page.locator("[data-hover-card]:popover-open")

      await page.setViewportSize({ width: 1440, height: 900 })
      await link.hover()
      await expect(card.locator("bdi").first()).toHaveText(longName)
      await expect(card).toContainText("2 members")
      await expect(card.locator("[data-e2e=group-preview-switch]"))
        .toHaveText("Switch to this group")
      await expect(card.locator("[data-e2e=group-preview-settings]")).toHaveText("Settings")
      await page.mouse.move(0, 0)
      await expect(card).toHaveCount(0)

      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme })
        await link.focus()
        await link.press("i")
        await expect(card.locator("[data-e2e=group-preview-switch]")).toBeFocused()
        // Wait for color-scheme transitions to settle before axe samples contrast.
        await page.evaluate(() =>
          Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})))
        )
        const axe = await new AxeBuilder({ page }).include("[data-hover-card]")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
        expect(axe.violations, colorScheme).toEqual([])
        await page.keyboard.press("Escape")
        await expect(card).toHaveCount(0)
        await expect(link).toBeFocused()
      }

      // Keyboard switch closes the card, marks the group current, and returns focus to its link.
      await link.focus()
      await link.press("i")
      await expect(card.locator("[data-e2e=group-preview-switch]")).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(card).toHaveCount(0)
      await expect(row.locator("[data-e2e=group-current]")).toHaveText("Current")
      await expect(link).toBeFocused()

      // Touch phone: row menu has Settings (and Switch on the now non-current group),
      // tapping the group name opens settings directly, and nothing overflows sideways.
      await page.setViewportSize({ width: 390, height: 844 })
      const overflow = () =>
        page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      expect(await overflow()).toBeLessThanOrEqual(0)

      const personalRow = page.locator("[data-e2e=group-list] li").filter({
        hasText: "Personal",
      })
      const menu = personalRow.locator("[data-e2e=group-item-menu]")
      await expectNotCovered(menu)
      await menu.tap()
      const menuSwitch = page.locator("[data-e2e=group-item-switch]:visible")
      const menuSettings = page.locator("[data-e2e=group-item-settings]:visible")
      await expect(menuSwitch).toHaveText("Switch to this group")
      await expect(menuSettings).toHaveText("Settings")
      await expectNotCovered(menuSwitch)
      await expectNotCovered(menuSettings)
      await page.keyboard.press("Escape")

      await page.setViewportSize({ width: 360, height: 740 })
      expect(await overflow()).toBeLessThanOrEqual(0)

      await page.setViewportSize({ width: 390, height: 844 })
      await link.tap()
      await expect(page).toHaveURL(`/groups/${secondId}`)
      await expect(card).toHaveCount(0)
    } finally {
      await context.close()
      await cleanup(owner)
      await cleanup(member)
    }
  })
})
