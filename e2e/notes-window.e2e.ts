import { AxeBuilder } from "@axe-core/playwright"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import type { APIRequestContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { signIn } from "./fixtures/app.ts"
import { openNotes } from "./fixtures/groups.ts"
import { pay, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The notes list draws only the rows in view, scrolled by the page itself: the last note, Tab
 * past the first window, and a move of two ticked notes that are never on screen together.
 */

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const COUNT = 60

async function cleanup(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/** A paid group of the person's, made through the normal API: 60 notes pass the free limit. */
async function group(page: Page, name: string): Promise<string> {
  const id = uuidV7()
  const created = await page.request.post(`${apiBase}/api/groups`, { headers, data: { id, name } })
  expect(created.status(), await created.text()).toBe(201)
  await pay(page.request, apiBase, id)
  return id
}

test("draws only the rows in view, reaches the last note by scroll and by Tab, and moves two notes ticked at both ends", async ({ page, request }) => {
  // 60 notes are written one by one, then 30 rows are tabbed through.
  test.slow()
  const email = `notes-window-${uuidV7()}@example.com`
  try {
    const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    })
    expect(signedUp.ok(), await signedUp.text()).toBe(true)
    await signIn(page, email, password)
    await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
    const source = await group(page, "Window source")
    await group(page, "Window target")
    // Every fifth title takes two lines on a phone, so the rows' heights differ.
    for (let index = 1; index <= COUNT; index++) {
      const long = index % 5 === 0 ? ", with every open question of the quarter in one place" : ""
      const note = await page.request.post(`${apiBase}/api/groups/${source}/notes`, {
        headers,
        data: { id: uuidV7(), title: `Window note ${index}${long}`, body: "" },
      })
      expect(note.status(), await note.text()).toBe(201)
    }

    await openNotes(page, "Window source")
    await page.setViewportSize({ width: 390, height: 844 })
    const rows = page.locator("[data-e2e=note-list] [role=listitem]")
    const at = (position: number) => rows.and(page.locator(`[aria-posinset="${position}"]`))
    await expect(at(1)).toHaveAttribute("aria-setsize", String(COUNT))
    expect(await rows.count()).toBeLessThan(COUNT / 2)
    const { violations } = await new AxeBuilder({ page }).include("[data-e2e=note-list]")
      .analyze()
    expect(violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([])

    // Tab reads the list in its own order, a row's link and then its menu, past the first window.
    await at(1).getByRole("link").focus()
    for (let position = 2; position <= 30; position++) {
      await page.keyboard.press("Tab")
      await page.keyboard.press("Tab")
      await expect(at(position).getByRole("link")).toBeFocused()
    }
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())

    // The page grows as rows are measured, so one jump to the bottom can land short of it.
    const toEnd = () =>
      expect(async () => {
        await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
        await expect(at(COUNT)).toBeInViewport({ timeout: 500 })
      }).toPass()
    await toEnd()
    expect(await rows.count()).toBeLessThan(COUNT / 2)
    // A trial click fails when anything lies over the last row's menu button.
    await at(COUNT).locator("[data-e2e=note-menu]").click({ trial: true })

    await page.locator("[data-e2e=notes-menu]").click()
    await page.locator("[data-e2e=notes-select]").click()
    await page.evaluate(() => scrollTo(0, 0))
    await at(1).getByRole("checkbox").check()
    // The list keeps the focused row drawn, so let go of it before scrolling away.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await toEnd()
    await expect(at(1)).toHaveCount(0)
    await at(COUNT).getByRole("checkbox").check()
    await expect(page.getByText("2 selected")).toBeVisible()
    await page.locator("[data-e2e=notes-move-to]").selectOption({ label: "Window target" })
    await page.locator("[data-e2e=notes-move-submit]").click()
    await expect(at(1)).toHaveAttribute("aria-setsize", String(COUNT - 2))

    await page.setViewportSize({ width: 1440, height: 900 })
    await openNotes(page, "Window target")
    // The newest note and the oldest, in whichever order the move left them.
    const titles = page.locator("[data-e2e=note-item-title]")
    await expect(titles).toHaveCount(2)
    await expect(titles.filter({ hasText: /^Window note 60,/ })).toHaveCount(1)
    await expect(titles.filter({ hasText: /^Window note 1$/ })).toHaveCount(1)
  } finally {
    await cleanup(request, email)
  }
})
