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

      // Only spaces: an empty field is stopped by the browser's own `required` check.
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
