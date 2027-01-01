import { callCommand, seedGroup } from "./fixtures/commands.ts"
import { callNote, seedNote } from "./fixtures/notes.ts"
import { type APIRequestContext, type Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { NotesTags, serverNotes, serverTags, TagsPage } from "./fixtures/tags.ts"

/**
 * The search with no network. The app starts from the service worker's cache, so this spec runs
 * against the built SPA (`OFFLINE_SPECS` in `infra/scripts/e2e-local-plan.ts`).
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

async function signUp(request: APIRequestContext, email: string): Promise<void> {
  const response = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(response.ok(), await response.text()).toBe(true)
}

/**
 * Selects a new group with one note, opens its notes, and makes sure the device holds what an
 * offline start needs: the app in the service worker's cache, and the group's notes.
 */
async function groupOnDevice(page: Page, name: string, title: string, body: string) {
  const groupId = uuidV7()
  await seedGroup(page.request, headers, { id: groupId, name })
  await payForGroup(page.request, apiBase, groupId)
  await seedNote(page.request, headers, { groupId, id: uuidV7(), title, body })
  const selected = await callCommand(page.request, headers, `group.select`, { groupId })
  expect(selected.ok(), await selected.text()).toBe(true)
  await gotoApp(page, "/notes", page.locator("[data-e2e=shell-ws-status]"))
  await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  // One more load under the worker's control, so everything the page needs is cached.
  await gotoApp(page, page.url(), page.locator("[data-e2e=note-list]"))
  await expect(page.locator("[data-e2e=note-item-title]").filter({ hasText: title })).toHaveCount(1)
  return groupId
}

test.describe("search with no network", () => {
  test("reads five online and searches only the three saved notes offline", async ({ browser, request }) => {
    const user = `e2e_window_${uuidV7()}@example.com`
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      serviceWorkers: "block",
    })
    try {
      // Seed before the first app load, or the changes feed could save all five incrementally.
      await signUp(request, user)
      const groupId = uuidV7()
      const group = await request.post(`${apiBase}/api/groups`, {
        headers,
        data: { id: groupId, name: "Field trip" },
      })
      expect(group.status(), await group.text()).toBe(201)
      await payForGroup(request, apiBase, groupId)
      const tagId = uuidV7()
      const createdTag = await callCommand(request, headers, `tag.create`, {
        groupId,
        id: tagId,
        name: "Camping",
        color: "#1d4ed8",
      })
      expect(createdTag.ok(), await createdTag.text()).toBe(true)
      for (const title of ["Snorkel", "Map", "Shoes", "Tent", "Jacket"]) {
        const createdNote = await callNote(request, headers, `note.create`, {
          groupId,
          id: uuidV7(),
          title,
          body: "",
          tagIds: [tagId],
        })
        expect(createdNote.status(), await createdNote.text()).toBe(200)
      }
      const selected = await request.put(`${apiBase}/api/groups/selected`, {
        headers,
        data: { groupId },
      })
      expect(selected.ok(), await selected.text()).toBe(true)
      const page = await context.newPage()
      await page.route("**/config.json", async (route) => {
        const config = await (await route.fetch()).json()
        await route.fulfill({ json: { ...config, offlineWindow: 3 } })
      })
      await signIn(page, user, password)
      // The virtual list only mounts the rows near the viewport.
      const count = page.locator("[data-e2e=notes-count]")
      await gotoApp(page, "/notes", page.locator("[data-e2e=note-list]"))
      await expect(page.locator("[data-e2e=group-picker]")).toHaveAccessibleName(/Field trip/)
      await expect(count).toHaveText("5 notes")
      const filter = page.getByRole("searchbox", { name: "Search notes" })
      await filter.fill("snorkel")
      await expect(page.locator("[data-e2e=note-item-title]")).toHaveText(["Snorkel"])
      await filter.clear()
      await expect(count).toHaveText("5 notes")
      await context.setOffline(true)
      const hint = page.getByText("Connect to see older notes.")
      await expect(hint).toBeVisible()
      await expect(count).toHaveText("3 notes")
      const palette = page.locator("[data-e2e=search]")
      const field = palette.getByRole("combobox")
      await page.locator("[data-e2e=shell-search-rail] button").click()
      await field.fill("jacket")
      await expect(palette.getByRole("group").first()).toContainText("Notes on this device")
      const matches = palette.getByRole("group").first().getByRole("option")
      await expect(matches.filter({ hasText: "Jacket" })).toBeVisible()
      await field.fill("snorkel")
      await expect(palette.getByText(/Nothing on this device matches/)).toBeVisible()
      await field.press("Escape")
      await context.setOffline(false)
      await expect(count).toHaveText("5 notes")
      await expect(hint).toBeHidden()
      // Check whole-group vs device-saved tag counts on /tags online, offline (390 px), and back online.
      await page.setViewportSize({ width: 390, height: 844 })
      await gotoApp(page, "/tags", page.locator("[data-e2e=tag-list]"))
      const tagCount = page.locator("[data-e2e=tag-list]")
      const tagHint = page.locator("[data-e2e=tags-offline-counts]")
      await expect(tagCount).toContainText("5 notes")
      await expect(tagHint).toBeHidden()
      await context.setOffline(true)
      await expect(tagCount).toContainText("3 notes")
      await expect(tagHint).toHaveText("Counts include only notes saved on this device.")
      await expect(tagHint).toBeVisible()
      const hintBox = await tagHint.boundingBox()
      expect(hintBox).not.toBeNull()
      expect(hintBox!.x + hintBox!.width).toBeLessThanOrEqual(390)
      await context.setOffline(false)
      await expect(tagCount).toContainText("5 notes")
      await expect(tagHint).toBeHidden()
    } finally {
      await context.close()
      await cleanup(request, user)
    }
  })

  test("searches the notes on this device and says so, and offers to create what nothing matches", async ({ browser, request }) => {
    const user = "e2e_search_offline@example.com"
    await cleanup(request, user)
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
    try {
      await signUp(request, user)
      const page = await context.newPage()
      await signIn(page, user, password)
      await groupOnDevice(page, "Field trip", "Packing list", "Rain jacket")

      await context.setOffline(true)
      await page.reload()
      await expect(page.locator("[data-e2e=shell-ws-status]")).not.toHaveText("Online")

      const palette = page.locator("[data-e2e=search]")
      const field = palette.getByRole("combobox")
      await page.locator("[data-e2e=shell-search-rail] button").click()
      await field.fill("jacket")
      await expect(palette.getByRole("group").first()).toContainText("Notes on this device")
      await expect(palette.getByRole("option").filter({ hasText: "Packing list" })).toBeVisible()

      // Nothing matches: the Create rows offer it, a note on the device, a group not offline.
      await field.fill("snorkel")
      const options = palette.getByRole("option")
      await expect(options.first()).toHaveAccessibleName(/^New note: “\u2068?snorkel\u2069?”/)
      await expect(palette.getByRole("group").first()).toContainText("Create")
      const group = options.filter({ hasText: "New group" })
      await expect(group).toHaveAttribute("aria-disabled", "true")
      await expect(group).toContainText("Needs a connection")
      // Only the device was searched: a dimmed row says so, so the person does not make a twin.
      const hint = options.filter({
        hasText: "Nothing on this device matches “snorkel”. Search again when you're back online.",
      })
      await expect(hint).toBeVisible()
      await expect(hint).toHaveAttribute("aria-disabled", "true")
      await expect(hint).toHaveAttribute("aria-selected", "false")
    } finally {
      await context.close()
      await cleanup(request, user)
    }
  })

  test("filters the notes list by a tag and by text on this device", async ({ browser, request }) => {
    test.slow()
    const user = "e2e_filter_offline@example.com"
    await cleanup(request, user)
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
    try {
      await signUp(request, user)
      const page = await context.newPage()
      await signIn(page, user, password)
      const groupId = await groupOnDevice(page, "Field trip", "Packing list", "Rain jacket")
      // A second note that carries a tag, made as a person makes one.
      await new TagsPage(page).openFromNotes()
      await new TagsPage(page).create("Camping")
      await new TagsPage(page).toNotes()
      const notes = new NotesTags(page)
      await notes.create("Tent pitch", ["Camping"])
      await expect.poll(async () => (await serverTags(page, groupId)).length).toBe(1)
      await expect.poll(async () =>
        (await serverNotes(page, groupId)).map((n) => n.tagIds.length)
          .sort()
      ).toEqual([0, 1])
      // Load again online so the device holds both notes and the tag, then start it offline.
      await gotoApp(page, "/notes", page.locator("[data-e2e=note-list]"))
      await expect(page.locator("[data-e2e=filter-tags]")).toBeVisible()
      await expect(notes.titles).toHaveCount(2)

      await context.setOffline(true)
      await page.reload()
      await expect(page.locator("[data-e2e=shell-ws-status]")).not.toHaveText("Online")
      const bar = page.locator("[data-e2e=notes-filter-bar]")
      const count = page.locator("[data-e2e=notes-count]")
      await expect(notes.titles).toHaveCount(2)
      await expect(count).toHaveText("2 notes")

      await notes.toggleTagFilter("Camping")
      await expect(notes.titles).toHaveText(["Tent pitch"])
      await expect(count).toHaveText("1 note")
      await notes.toggleTagFilter("Camping")
      await expect(notes.titles).toHaveCount(2)

      await bar.getByRole("searchbox", { name: "Search notes" }).fill("packing")
      await expect(notes.titles).toHaveText(["Packing list"])
      await expect(count).toHaveText("1 note")
    } finally {
      await context.close()
      await cleanup(request, user)
    }
  })
})
