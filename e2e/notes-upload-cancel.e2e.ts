import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { pay, signUpWithCode } from "./fixtures/sign-up.ts"
import { expect, test } from "./fixtures/stack.ts"

// Playwright cannot intercept the PUT when the service worker handles it.
test.use({ serviceWorkers: "block" })

test("cancelling an upload removes the file and leaves the reopened note empty", async ({ page }) => {
  const origin = "http://app.localhost"
  const headers = { origin, "sec-fetch-site": "same-origin" }
  const email = `e2e-cancel-${uuidV7()}@example.com`
  const api = page.request
  try {
    const signup = await signUpWithCode(api, `${origin}/api/auth/password/sign-up`, {
      headers,
      data: { email, password: "Passw0rd!" },
    }, { keepFree: true })
    expect(signup.ok(), await signup.text()).toBe(true)
    const selected = await api.get("/api/groups/selected")
    const { groupId } = await selected.json()
    await pay(api, origin, groupId)
    const id = uuidV7()
    const note = await api.post(`/api/groups/${groupId}/notes`, {
      headers,
      data: { id, title: "Scan", body: "" },
    })
    expect(note.status(), await note.text()).toBe(201)

    const quota = page.locator("[data-e2e=note-attachments-quota]")
    await gotoApp(page, `/notes/${id}`, quota)
    // Leave the PUT pending until the person cancels it.
    const started = Promise.withResolvers<void>()
    await page.route("**/e2e-files/**", (route) => {
      if (route.request().method() !== "PUT") return route.continue()
      started.resolve()
    })
    await page.locator("input[type=file]").setInputFiles({
      name: "scan.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    })
    await started.promise
    const row = page.getByRole("listitem").filter({ hasText: "scan.pdf" })
    await row.getByRole("button", { name: "Stop uploading scan.pdf" }).click()
    expect(await row.count()).toBe(0)

    await gotoApp(page, `/notes/${id}`, quota)
    await expect(page.locator("[data-e2e=note-title]")).toHaveValue("Scan")
    await expect(page.locator("[data-e2e=note-attachments-empty]")).toBeVisible()
  } finally {
    const cleanup = await api.post("/api/test/cleanup-user", { data: { login: email } })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
