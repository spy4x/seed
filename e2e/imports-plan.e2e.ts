import { callNote, seedNote } from "./fixtures/notes.ts"
import { Buffer } from "node:buffer"
import { AxeBuilder } from "@axe-core/playwright"
import { type Page } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { signIn } from "./fixtures/app.ts"
import { pay, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * An import and the group's plan: a full group is refused before a file is chosen, a save the plan
 * refuses keeps the file and every choice through a reload, and once the group pays, Billing leads
 * back to the import and one press saves it once.
 */

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

test.describe.configure({ timeout: 180_000 })

const notice = (page: Page) => page.locator("[data-e2e=plan-refusal]")
const step = (page: Page) => page.locator("[data-e2e=import-step]")

/** Fills the group to its plan's note cap, whatever the catalog says it is. */
async function fillToNoteCap(page: Page, groupId: string): Promise<void> {
  for (let index = 1; index <= 1000; index++) {
    const added = await callNote(page.request, headers, `note.create`, {
      groupId,
      id: uuidV7(),
      title: `Note ${index}`,
      body: "",
    })
    if (added.status() === 403) {
      expect((await added.json()).error.details).toMatchObject({
        code: `PLAN_LIMIT_REACHED`,
        entitlement: `maxNotes`,
      })
      return
    }
    expect(added.status(), await added.text()).toBe(200)
  }
  throw new Error("the free plan took 1000 notes without a cap")
}

test("an import the plan refuses keeps the file and the choices until the group pays", async ({ page, request }) => {
  const email = `e2e-import-plan-${uuidV7().slice(-8)}@example.com`
  try {
    const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    }, { keepFree: true })
    expect(signedUp.ok(), await signedUp.text()).toBe(true)
    await signIn(page, email, password)
    const { groupId } = await (await page.request.get(`${apiBase}/api/groups/selected`)).json()
    await fillToNoteCap(page, groupId)

    // Before the upload: the notice stands in the picker's place, and the API refuses a file too.
    await page.goto("/imports/new?kind=notes")
    await expect(notice(page)).toBeVisible()
    await expect(page.locator("input[type=file]")).toHaveCount(0)
    const direct = await page.request.post(
      `${apiBase}/api/groups/${groupId}/imports?kind=notes&name=notes.csv`,
      { headers: { ...headers, "content-type": "text/csv" }, data: "Title\nOne\n" },
    )
    expect(direct.status(), await direct.text()).toBe(402)

    // The group pays while the page is open: the picker comes by itself.
    await pay(request, apiBase, groupId)
    await expect(page.locator("input[type=file]")).toHaveCount(1)
    await expect(notice(page)).toHaveCount(0)
    await seedNote(page.request, headers, { groupId, id: uuidV7(), title: "Groceries", body: "" })
    await page.locator("input[type=file]").setInputFiles({
      name: "plan.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`Title,Details\nGroceries,milk and eggs\nHoliday plan,beach\n`),
    })
    await expect(step(page)).toHaveAttribute("data-status", "ready")
    const importUrl = page.url()
    // Two choices of the person's own: a column matched by hand and a skipped row kept.
    const body = page.locator("#import-mapper-body")
    await body.selectOption("1")
    const keep = page.getByRole("checkbox", { name: "Import anyway, line 2" })
    await keep.check()

    // The plan ends before the save.
    await pay(request, apiBase, groupId, "canceled")
    await page.locator("[data-e2e=import-submit]").click()
    await expect(notice(page)).toBeFocused()
    await expect(page.locator("[data-e2e=plan-refusal-kept]")).toBeVisible()
    await expect(step(page)).toHaveAttribute("data-status", "ready")
    const axe = await new AxeBuilder({ page }).analyze()
    expect(axe.violations.map((found) => found.id)).toEqual([])

    await page.reload()
    await expect(notice(page)).toBeVisible()
    await expect(body).toHaveValue("1")
    await expect(keep).toBeChecked()

    // Billing leads back once the group pays, and not before.
    await page.goto(`/groups/${groupId}/billing`)
    const waiting = page.locator("[data-e2e=waiting-import]")
    await expect(page.locator("[data-e2e=billing-plan]")).toBeVisible()
    await expect(waiting).toHaveCount(0)
    await pay(request, apiBase, groupId)
    await waiting.locator("[data-e2e=waiting-import-open]").click()
    await expect(page).toHaveURL(importUrl)
    await expect(body).toHaveValue("1")
    await expect(keep).toBeChecked()
    await expect(notice(page)).toHaveCount(0)

    await page.locator("[data-e2e=import-submit]").click()
    await expect(page.locator("[data-e2e=import-heading]")).toHaveText("2 notes imported")
  } finally {
    const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
      data: { login: email },
    })
    expect.soft(response.status(), await response.text()).toBe(200)
  }
})
