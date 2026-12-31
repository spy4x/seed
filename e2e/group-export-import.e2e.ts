import { seedGroup } from "./fixtures/commands.ts"
import { seedNote } from "./fixtures/notes.ts"
import { type APIRequestContext } from "@playwright/test"
import { writeFile } from "node:fs/promises"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { groupLink, openGroups, openNotes } from "./fixtures/groups.ts"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

async function cleanup(request: APIRequestContext, email: string, { soft = false } = {}) {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

// Tall enough that every row is on screen: the notes list draws only the rows in view.
test.use({ viewport: { width: 1280, height: 1600 } })

test.describe("exporting and importing a group", () => {
  test("the owner exports a group to a file and imports it as a new group with the same notes", async ({ page, request }) => {
    const email = `e2e-group-file-${uuidV7().slice(-8)}@example.com`
    await cleanup(request, email)
    try {
      const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signedUp.ok(), await signedUp.text()).toBe(true)
      await signIn(page, email, password)

      const groupId = uuidV7()
      await seedGroup(page.request, headers, { id: groupId, name: "Family" })
      await payForGroup(page.request, apiBase, groupId)
      const titles = ["Groceries", "Holiday plan", "School run"]
      for (const title of titles) {
        await seedNote(page.request, headers, { groupId, id: uuidV7(), title, body: "" })
      }

      await gotoApp(page, `/groups/${groupId}`, page.locator("[data-e2e=group-general-name]"))
      await page.locator("[data-e2e=group-menu]").click()
      const downloading = page.waitForEvent("download")
      await page.getByRole("menuitem", { name: "Export as JSON" }).click()
      const download = await downloading
      expect(download.suggestedFilename()).toMatch(/^family-\d{4}-\d{2}-\d{2}\.json$/)
      const file = test.info().outputPath("family.json")
      await download.saveAs(file)

      // The same menu downloads the group as spreadsheets, in one ZIP.
      await page.locator("[data-e2e=group-menu]").click()
      const zipping = page.waitForEvent("download")
      await page.getByRole("menuitem", { name: "Export as spreadsheets" }).click()
      expect((await zipping).suggestedFilename()).toMatch(/^family-\d{4}-\d{2}-\d{2}\.zip$/)

      await openGroups(page)
      await page.locator("[data-e2e=groups-menu]").click()
      await page.getByRole("menuitem", { name: "Import a group…" }).click()
      await expect(page).toHaveURL("/groups/import")
      await page.locator("input[type=file]").setInputFiles(file)
      await expect(page.locator("[data-e2e=group-import-heading]")).toHaveText(
        "Contains: 3 notes, settings.",
      )
      await expect(page.locator("[data-e2e=group-import-name]")).toHaveValue("Family")
      await page.locator("[data-e2e=group-import-name]").fill("Family copy")
      await page.route("**/api/groups/import", async (route) => {
        // Playwright forwards provisional headers, before the browser adds fetch metadata.
        const committed = await route.fetch({
          headers: { ...route.request().headers(), ...headers },
        })
        expect(committed.status()).toBe(201)
        await route.abort()
      }, { times: 1 })
      await page.locator("[data-e2e=group-import-submit]").click()
      await expect(page.locator("[data-e2e=group-import-uncertain]")).toContainText(
        "may already be in your groups",
      )
      // A fresh page has no file or retry key. Check the saved group there before retrying here.
      const reopened = await page.context().newPage()
      try {
        await gotoApp(reopened, "/groups/import", reopened.locator("[data-e2e=group-import-title]"))
        await expect(reopened.locator("[data-e2e=group-import-reminder]")).toContainText(
          "Family copy",
        )
        await reopened.getByRole("link", { name: "Check groups" }).click()
        await expect(groupLink(reopened, "Family copy")).toHaveCount(1)
      } finally {
        await reopened.close()
      }
      await page.getByRole("button", { name: "Try again" }).click()

      await expect(page.locator("[data-e2e=group-imported]")).toContainText(
        `Imported 3 notes into "Family copy".`,
      )
      await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/)
      await expect(page.locator("[data-e2e=group-general-name]")).toHaveText("Family copy")
      await openGroups(page)
      await expect(groupLink(page, "Family copy")).toHaveCount(1)

      await openNotes(page, "Family copy")
      await expect(page.locator("[data-e2e=note-item-title]")).toHaveCount(3)
      expect((await page.locator("[data-e2e=note-item-title]").allTextContents()).sort())
        .toEqual(titles)
      // The original is still there, with its notes.
      await openNotes(page, "Family")
      await expect(page.locator("[data-e2e=note-item-title]")).toHaveCount(3)
    } finally {
      await cleanup(request, email, { soft: true })
    }
  })

  test("a file over 5 MB is sent in parts and imported whole", async ({ page, request }) => {
    const email = `e2e-group-big-${uuidV7().slice(-8)}@example.com`
    await cleanup(request, email)
    try {
      const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signedUp.ok(), await signedUp.text()).toBe(true)
      await signIn(page, email, password)

      // Three notes fit the free plan; the white space after them makes the file over 6 MB.
      const at = "2026-10-01T09:00:00.000Z"
      const notes = [0, 1, 2].map((index) => ({
        id: uuidV7(),
        title: `Old note ${index}`,
        body: "",
        tagIds: [],
        createdAt: at,
        updatedAt: at,
      }))
      const exported = JSON.stringify({
        format: "seed.group-export",
        version: 1,
        exportedAt: at,
        group: { name: "Archive", description: "", color: null, emoji: null },
        aggregates: { tags: [], notes },
      }) + " ".repeat(6 * 1024 * 1024)
      const file = test.info().outputPath("archive.json")
      await writeFile(file, exported)

      const parts: string[] = []
      page.on("request", (sent) => {
        if (sent.method() === "PUT" && sent.url().includes("/parts/")) parts.push(sent.url())
      })
      await gotoApp(page, "/groups/import", page.locator("[data-e2e=group-import-title]"))
      await expect(page.getByText("exported from a group, of any size.")).toBeVisible()
      await page.locator("input[type=file]").setInputFiles(file)
      await expect(page.locator("[data-e2e=group-import-heading]")).toHaveText(
        "Contains: 3 notes, settings.",
      )
      expect(parts.length).toBe(Math.ceil(exported.length / (1024 * 1024)))
      await page.locator("[data-e2e=group-import-submit]").click()
      await expect(page.locator("[data-e2e=group-imported]")).toContainText(
        `Imported 3 notes into "Archive".`,
      )
      await openNotes(page, "Archive")
      await expect(page.locator("[data-e2e=note-item-title]")).toHaveCount(3)
    } finally {
      await cleanup(request, email, { soft: true })
    }
  })
})
