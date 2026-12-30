import { expect, test } from "./fixtures/stack.ts"
import { expectTabStaysIn, gotoApp, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { PRODUCT_NAME } from "../libs/ui/shell/brand.ts"

/**
 * The group overview: the rail's first link opens the selected group's overview, a widget
 * hidden from its card's menu stays hidden after a reload (the layout is kept in the person's
 * preferences on the server), Undo brings back only the last one hidden, and "Reset layout" shows
 * them all. A group the person is not in reads as one that does not exist. The Customise dialog
 * keeps Tab inside and, closed, gives focus back to the More actions button.
 */

const appBase = "http://app.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

test.describe("group overview", () => {
  test("a widget hidden from its menu stays hidden after a reload, and Reset layout shows it again", async ({ page, request }) => {
    test.setTimeout(90_000)
    const email = `e2e-overview-${uuidV7().slice(-8)}@example.com`
    const cleanup = async () => {
      const response = await request.post(`${appBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      expect.soft(response.status(), await response.text()).toBe(200)
    }
    try {
      const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok(), await signUp.text()).toBe(true)
      await signIn(page, email, password)

      // Under load the group and the stored layout arrive well after the page draws: each step
      // waits for the overview to say both are known, not for a card the default layout also has.
      const ready = page.locator(`[data-e2e=overview][data-layout=ready]`)
      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Overview" }).click()
      await ready.waitFor()
      await expect(page).toHaveURL(/\/overview\/[0-9a-f-]{36}$/)
      await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible()
      const added = page.locator(`[data-e2e="overview-widget-notes.added"]`)
      await expect(added).toBeVisible()
      await expect(page.locator(`[data-e2e="overview-widget-notes.total"]`)).toBeVisible()

      await page.getByRole("button", { name: "Actions for Notes added" }).click()
      await page.getByRole("menuitem", { name: "Hide widget" }).click()
      await expect(page.getByText("Notes added hidden.")).toBeVisible()
      await expect(added).toHaveCount(0)

      // A second hide replaces the message, and its Undo leaves the first card hidden.
      const total = page.locator(`[data-e2e="overview-widget-notes.total"]`)
      await page.getByRole("button", { name: "Actions for Notes", exact: true }).click()
      await page.getByRole("menuitem", { name: "Hide widget" }).click()
      await expect(page.getByText("Notes hidden.", { exact: true })).toBeVisible()
      await expect(page.locator("[data-e2e=overview-undo-toast]")).toHaveCount(1)
      await expect(total).toHaveCount(0)
      await page.locator("[data-e2e=overview-undo]").click()
      await expect(total).toBeVisible()
      // Undo shows no message, so ask the server: a reload before the save could lose it.
      const { id } = await (await page.request.get(`${appBase}/api/auth/me`)).json()
      await expect.poll(async () => {
        const answer = await page.request.post(`${appBase}/api/call/preferences.get`, {
          headers: {
            ...headers,
            "content-type": "application/json",
            "idempotency-key": uuidV7(),
            "x-realtime-user": String(id),
          },
          data: "null",
        })
        const { result } = await answer.json()
        return result.value.overview
          .filter((entry: { hidden: boolean }) => entry.hidden)
          .map((entry: { id: string }) => entry.id)
      }).toEqual(["notes.added"])
      await expect(added).toHaveCount(0)

      const overview = page.url()
      await gotoApp(page, overview, ready, () => page.reload())
      await expect(page.locator(`[data-e2e="overview-widget-notes.total"]`)).toBeVisible()
      await expect(added).toHaveCount(0)

      await page.locator("[data-e2e=overview-menu]").click()
      await page.getByRole("menuitem", { name: "Reset layout" }).click()
      await expect(added).toBeVisible()
      // The toast shows once the server saved the layout: a reload before that could lose the save.
      await expect(page.getByText("Default layout restored.")).toBeVisible()
      await gotoApp(page, overview, ready, () => page.reload())
      await expect(added).toBeVisible()

      await page.goto(`/overview/${uuidV7()}`)
      await expect(page.getByText("This group does not exist.")).toBeVisible()
    } finally {
      await cleanup()
    }
  })

  test("Customise keeps Tab inside and gives focus back to More actions on Done, the ✕ and Escape", async ({ page, request }) => {
    test.setTimeout(90_000)
    const email = `e2e-overview-${uuidV7().slice(-8)}@example.com`
    try {
      const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok(), await signUp.text()).toBe(true)
      await signIn(page, email, password)
      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Overview" }).click()
      await expect(page.locator(`[data-e2e="overview-widget-notes.total"]`)).toBeVisible()
      await expect(page).toHaveTitle(`Overview · ${PRODUCT_NAME}`)

      const menu = page.locator("[data-e2e=overview-menu]")
      const dialog = page.locator("dialog[data-e2e=overview-customiser]")
      const open = async () => {
        await menu.click()
        await page.getByRole("menuitem", { name: "Customise overview" }).click()
        await expect(dialog).toBeVisible()
      }

      await open()
      await expectTabStaysIn(page, "dialog[data-e2e=overview-customiser]")
      await dialog.getByRole("button", { name: "Done" }).click()
      await expect(dialog).toBeHidden()
      await expect(menu).toBeFocused()

      await open()
      await dialog.getByRole("button", { name: "Close" }).click()
      await expect(dialog).toBeHidden()
      await expect(menu).toBeFocused()

      await open()
      await page.keyboard.press("Escape")
      await expect(dialog).toBeHidden()
      await expect(menu).toBeFocused()
    } finally {
      const response = await request.post(`${appBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      expect.soft(response.status(), await response.text()).toBe(200)
    }
  })
})
