import { expect, test } from "./fixtures/stack.ts"
import { signUpInPage } from "./fixtures/sign-up.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

for (const [language, placeholder] of [["en", "Title"], ["ar", "العنوان"]] as const) {
  test(`the new note title wraps only long text in ${language}`, async ({ page }) => {
    const email = `e2e-title-${uuidV7()}@example.com`
    await page.addInitScript((lang) => localStorage.setItem("language", lang), language)
    try {
      await signUpInPage(page, email, "Passw0rd!", page.locator("[data-e2e=shell-ws-status]"))
      await page.locator("[data-e2e=note-new]").click()
      const title = page.locator("[data-e2e=note-title]")
      await expect(title).toHaveAttribute("placeholder", placeholder)
      await page.evaluate(() => document.fonts.ready)

      const short = language === "ar" ? "ملاحظات اليوم" : "One too many"
      const long = `${short} `.repeat(20).slice(0, 200)
      for (const width of [360, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        for (const text of new Set(["", "One too many", short, long])) {
          await title.fill(text)
          const size = await title.evaluate((field) => {
            const style = getComputedStyle(field)
            const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
            return {
              height: field.clientHeight,
              lines: (field.clientHeight - padding) / parseFloat(style.lineHeight),
              clipped: field.scrollHeight > field.clientHeight ||
                field.scrollWidth > field.clientWidth,
              overflow: document.documentElement.scrollWidth > innerWidth,
            }
          })
          const label = `${width}px: ${text || placeholder}`
          if (width < 640) expect.soft(size.height, label).toBeGreaterThanOrEqual(44)
          if (text === long) expect.soft(size.lines, label).toBeGreaterThan(1)
          else expect.soft(size.lines, label).toBe(1)
          expect.soft(size.clipped, label).toBe(false)
          expect.soft(size.overflow, label).toBe(false)
        }
      }

      // Only spaces count as a blank title.
      await title.fill(" ")
      await title.press("Enter")
      const error = page.locator("#note-title-error")
      await expect(error).toBeVisible()
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        const { gap, aboveGroup } = await title.evaluate((field) => {
          const error = document.querySelector("#note-title-error")!.getBoundingClientRect()
          const group = document.querySelector("[data-e2e=notes-group]")!
          const name = group.querySelector("span:last-child") ?? group
          return {
            gap: error.top - field.getBoundingClientRect().bottom,
            aboveGroup: error.top < name.getBoundingClientRect().top,
          }
        })
        expect.soft(gap, `${width}px: title to its error`).toBeGreaterThanOrEqual(0)
        expect.soft(gap, `${width}px: title to its error`).toBeLessThanOrEqual(8)
        expect.soft(aboveGroup, `${width}px: error above the group name`).toBe(true)
      }
    } finally {
      const cleanup = await page.request.post("/api/test/cleanup-user", {
        data: { login: email },
      })
      expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
    }
  })
}

test("an empty note title shows the app's error on the title, and a typed one saves", async ({ page }) => {
  const email = `e2e-title-${uuidV7()}@example.com`
  try {
    await signUpInPage(page, email, "Passw0rd!", page.locator("[data-e2e=shell-ws-status]"))
    await page.locator("[data-e2e=note-new]").click()
    const title = page.locator("[data-e2e=note-title]")
    const save = page.locator("[data-e2e=note-save]")
    // A submit the browser blocks with its own bubble never reaches the app, so this text in the
    // page proves there was no bubble.
    const error = page.getByText("Enter a title.")
    const expectRefused = async () => {
      await expect(error).toBeVisible()
      await expect(title).toBeFocused()
      await expect(title).toHaveAttribute("aria-required", "true")
      await expect(title).toHaveAttribute("aria-invalid", "true")
      await expect(title).toHaveAccessibleDescription("Enter a title.")
    }

    await save.click()
    await expectRefused()
    await expect(page).toHaveURL("/notes/new")
    await save.focus()
    await save.click()
    await expectRefused()
    await title.fill("Groceries")
    await expect(error).toHaveCount(0)
    await title.press("Enter")
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/)
    await expect(page.getByRole("heading", { level: 1, name: "Groceries" })).toBeFocused()

    await title.fill("")
    await save.click()
    await expectRefused()
    await title.fill("Groceries for Friday")
    await expect(error).toHaveCount(0)
    await save.click()
    await expect(page).toHaveURL("/notes")
    await expect(page.getByRole("link", { name: "Groceries for Friday" })).toBeVisible()
  } finally {
    const cleanup = await page.request.post("/api/test/cleanup-user", {
      data: { login: email },
    })
    expect.soft(cleanup.status(), await cleanup.text()).toBe(200)
  }
})
