import { expect, test } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

// The public website is plain links and forms: a visitor needs no script to get through it.
test.use({ javaScriptEnabled: false })

test("a visitor without JavaScript goes from the home page to pricing, to the demo's plans, to the demo and subscribes", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Everything your app needs before its first feature",
  )

  await page.getByRole("navigation", { name: "Main navigation" }).first()
    .getByRole("link", { name: "Pricing" }).click()
  await expect(page).toHaveURL("/pricing")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Seed is free. Here is what it costs to run.",
  )
  // Seed is free, so its pricing page sells no plan: the demo's plans are an example on /features.
  await expect(page.getByRole("button", { name: /^Try in the demo/ })).toHaveCount(0)

  await page.goto("/features#billing")
  // Choosing a plan posts to the website, which sends the visitor to the app's /try.
  await page.locator("[data-e2e=demo-plans]").getByRole("button", { name: "Try in the demo: Pro" })
    .click()
  await expect(page).toHaveURL(/\/try$/)

  // A fresh address each run: the per-address limit allows three confirm mails an hour.
  const email = `mpa-site-${uuidV7().slice(-8)}@example.com`
  await page.goto("/pricing")
  await page.locator("[data-e2e=footer-subscribe-email]").fill(email)
  // The API mails only for a form opened at least two seconds before its post.
  await page.waitForTimeout(2_000)
  await page.locator("[data-e2e=footer-subscribe-submit]").click()
  // The website answered the post with a redirect, so a reload asks for no second mail.
  await expect(page).toHaveURL("/subscribe?state=sent")
  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()
})

test("robots.txt points crawlers at a sitemap that lists the pricing page", async ({ request, baseURL }) => {
  const robots = await request.get("/robots.txt")
  expect(robots.ok()).toBe(true)
  expect(await robots.text()).toContain(`Sitemap: ${new URL(baseURL!).origin}/sitemap.xml`)

  const sitemap = await request.get("/sitemap.xml")
  expect(sitemap.ok()).toBe(true)
  expect(await sitemap.text()).toContain(`<loc>${new URL(baseURL!).origin}/pricing</loc>`)
})

test("the built home page shows a positive test file count in Quick start", async ({ page }) => {
  await page.goto("/")
  expect(await page.locator("#quick-start").innerText()).toMatch(/\b[1-9]\d* test files?\b/)
})

test("the home page fits a 375 px phone: a long quick-start command wraps inside its box", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/")

  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(pageWidth).toBeLessThanOrEqual(375)
  const quickStart = page.locator("#quick-start").getByRole("group", { name: "Terminal" })
  const box = await quickStart.evaluate((terminal) => ({
    client: terminal.clientWidth,
    scroll: terminal.scrollWidth,
  }))
  expect(box.scroll).toBeLessThanOrEqual(box.client)
  const command = quickStart.getByText("gh repo create", { exact: false })
  const lines = await command.evaluate((line) =>
    Math.round(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight))
  )
  expect(lines).toBeGreaterThan(1)
})

test("at 1440 px the home page is under 6,000 px tall and What already works under a quarter of it (#1367)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const { total, features } = await page.evaluate(() => ({
    total: document.documentElement.scrollHeight,
    features: document.querySelector(`#features`)!.getBoundingClientRect().height,
  }))
  expect(total).toBeLessThan(6000)
  expect(features / total).toBeLessThan(0.25)
})

test("the two paths' buttons sit on one line at 1024, 1280 and 1440 px (#1367)", async ({ page }) => {
  await page.goto("/")
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const [guide, hire] = await Promise.all(
      [`home-get-started`, `home-founders`].map((id) =>
        page.locator(`[data-e2e="${id}"]`).evaluate((node) => node.getBoundingClientRect().top)
      ),
    )
    expect(Math.abs(guide - hire), `${width}`).toBeLessThanOrEqual(1)
  }
})

test("a keyboard user skips the header: the first Tab shows the skip link and Enter lands on the content", async ({ page }) => {
  await page.goto("/privacy")

  await page.keyboard.press("Tab")
  const skip = page.getByRole("link", { name: "Skip to content" })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/#main$/)
  await expect(page.getByRole("main")).toBeFocused()
})

for (const path of ["/privacy", "/terms"]) {
  test(`${path} keeps "On this page" in view below the sticky header at 1440 px, and in the text's flow at 390 px (#832)`, async ({ page }) => {
    const toc = page.locator(`nav[data-e2e="on-this-page"]`)
    const article = page.locator("main article")

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(path)
    await article.evaluate((el) => el.lastElementChild!.scrollIntoView({ block: "end" }))
    await expect(toc).toBeInViewport({ ratio: 1 })
    const header = (await page.getByRole("banner").boundingBox())!
    expect((await toc.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    expect(await toc.evaluate((el) => getComputedStyle(el.parentElement!).position)).toBe("static")
    const tocBox = (await toc.boundingBox())!
    expect(tocBox.y + tocBox.height).toBeLessThanOrEqual((await article.boundingBox())!.y)
  })
}

test("a legal page underlines links in its text but not a heading's anchor or a link inside a heading (#832)", async ({ page }) => {
  await page.goto("/privacy")
  // Prose with `anchors` puts `<a data-prose-anchor>` right after each heading, outside it.
  await page.evaluate(() => {
    const heading = document.querySelector("main article h2")!
    heading.insertAdjacentHTML(
      "afterend",
      `<a data-prose-anchor="" href="#x" data-e2e="anchor">#</a>`,
    )
    heading.insertAdjacentHTML("beforeend", ` <a href="#x" data-e2e="heading-link">link</a>`)
  })
  const line = (selector: string) =>
    page.locator(selector).first().evaluate((el) => getComputedStyle(el).textDecorationLine)

  expect(await line(`main article p a[href*="antonshubin.com"]`)).toBe("underline")
  expect(await line(`[data-e2e="anchor"]`)).not.toBe("underline")
  expect(await line(`[data-e2e="heading-link"]`)).not.toBe("underline")
})

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true })

  for (
    const { menu, width, button } of [
      { menu: "language", width: 1280, button: "[data-e2e=site-header-languages] summary" },
      { menu: "phone", width: 390, button: "summary[data-e2e=site-header-menu-button]" },
    ]
  ) {
    test(`Escape closes the header's ${menu} menu and focuses its button`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto("/")
      const summary = page.locator(button)
      const details = summary.locator("..")
      // The island's script loads after the page, and nothing on the page says it is awake: press
      // again until it is. Focus starts on a link, so only the island can put it on the button.
      await expect(async () => {
        if (!await details.evaluate((node: HTMLDetailsElement) => node.open)) await summary.click()
        const link = details.getByRole("link").first()
        await link.focus()
        await expect(link).toBeFocused()
        await page.keyboard.press("Escape")
        await expect(details).toHaveJSProperty("open", false, { timeout: 500 })
      }).toPass({ timeout: 10_000 })
      await expect(summary).toBeFocused()

      // Escape from the button itself closes the menu too.
      await summary.click()
      await expect(details).toHaveJSProperty("open", true)
      await page.keyboard.press("Escape")
      await expect(details).toHaveJSProperty("open", false)
    })
  }
})
