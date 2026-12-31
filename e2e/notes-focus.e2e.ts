import { type Locator, type Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp } from "./fixtures/app.ts"
import { callNote, seedNote } from "./fixtures/notes.ts"
import { signUpInPage } from "./fixtures/sign-up.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/** The heading holds focus and draws no outline, in the light and in the dark theme. */
async function expectFocusedWithoutOutline(page: Page, heading: Locator): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    // The app repaints when its theme store hears of the change, a moment later.
    await expect(page.locator("html.dark")).toHaveCount(colorScheme === "dark" ? 1 : 0)
    await expect(heading).toBeFocused()
    await expect(heading).toHaveCSS("outline-style", "none")
  }
}

/** Waits until the effects of the page's last render have run: two frames and a task. */
async function afterEffects(page: Page): Promise<void> {
  await page.evaluate(() =>
    new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))
    )
  )
}

test("keyboard focus lands on a new note's headings without an outline and stays where the person moved it", async ({ page, baseURL }) => {
  // Sign-up and three loads of the app share the limit, and a busy host is slow at each.
  test.setTimeout(120_000)
  const email = `e2e-notes-focus-${uuidV7()}@example.com`
  const ready = page.locator("[data-e2e=shell-ws-status]")
  // The note pages read their notes with the `group.changes` query over the socket. Each answer
  // passes through `onRead` first, which can hold it.
  let onRead: () => Promise<void> | void = () => {}
  await page.routeWebSocket(/\/api\/ws$/, (socket) => {
    const server = socket.connectToServer()
    const reads = new Set<string>()
    socket.onMessage((message) => {
      const frame = JSON.parse(String(message))
      if (frame.name === "group.changes") reads.add(frame.id)
      server.send(message)
    })
    server.onMessage(async (message) => {
      if (reads.has(JSON.parse(String(message)).requestId)) await onRead()
      socket.send(message)
    })
  })
  try {
    await signUpInPage(page, email, "Passw0rd!", ready)
    await expect(ready).toHaveText("Online")
    const { groupId } = await (await page.request.get("/api/groups/selected")).json()
    await page.getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Notes" }).click()

    // The create page.
    const heading = page.getByRole("heading", { level: 1 })
    const title = page.locator("[data-e2e=note-title]")
    await page.locator("[data-e2e=note-new]").press("Enter")
    await expect(page).toHaveURL("/notes/new")
    await expectFocusedWithoutOutline(page, heading)

    // Saving lands on the note's own heading.
    await page.keyboard.press("Tab")
    await expect(title).toBeFocused()
    await page.keyboard.type("Groceries")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/)
    const notePath = new URL(page.url()).pathname
    await expect(heading).toHaveAccessibleName("Groceries")
    await expectFocusedWithoutOutline(page, heading)

    // A field the person moved to keeps focus through the re-read another change causes.
    await page.keyboard.press("Tab")
    await page.keyboard.press("End")
    await page.keyboard.type(" and eggs")
    const headers = { origin: baseURL!, "sec-fetch-site": "same-origin" }
    await seedNote(page.request, headers, {
      groupId,
      id: uuidV7(),
      title: "Another note",
      body: "",
    })
    // The heading shows the saved title. Its change proves the editor applied the refresh,
    // even when one pull carries both changes.
    const update = await callNote(page.request, headers, "note.update", {
      groupId,
      id: notePath.split("/").at(-1),
      title: "Shopping",
      body: "",
      version: 1,
    })
    expect(update.status(), await update.text()).toBe(200)
    await expect(heading).toHaveAttribute("title", "Shopping")
    await afterEffects(page)
    await expect(title).toBeFocused()
    await expect(title).toHaveValue("Groceries and eggs")

    // A title reached by keyboard keeps its outline: only a programmatic focus hides it.
    await heading.evaluate((element) => element.setAttribute("tabindex", "0"))
    await page.keyboard.press("Shift+Tab")
    await expect(heading).toBeFocused()
    await expect(heading).not.toHaveCSS("outline-style", "none")

    /** Loads the note with its read held, so the page stays loading until released. */
    const openHeld = async (): Promise<() => void> => {
      const held = Promise.withResolvers<void>()
      const asked = Promise.withResolvers<void>()
      onRead = () => {
        asked.resolve()
        return held.promise
      }
      await gotoApp(page, notePath, ready)
      await asked.promise
      await expect(title).toHaveCount(0)
      return held.resolve
    }

    // Focus left on the page body goes to the note's heading once the note shows.
    let release = await openHeld()
    release()
    await expect(title).toBeVisible()
    await expect(heading).toBeFocused()

    // Focus the person moved while the note loaded stays there.
    release = await openHeld()
    const picker = page.locator("[data-e2e=group-picker]:visible")
    await picker.focus()
    await expect(picker).toBeFocused()
    release()
    await expect(title).toBeVisible()
    await afterEffects(page)
    await expect(picker).toBeFocused()
  } finally {
    const cleanup = await page.request.post("/api/test/cleanup-user", { data: { login: email } })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
