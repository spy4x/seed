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

test("the home page's realtime and groups cards end on one line with no empty band, the realtime loop whole, at 1024, 1280 and 1440 px (#675)", async ({ page }) => {
  await page.goto("/")
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const cards = await page.evaluate(() =>
      [`feature-realtime`, `feature-teams`].map((id) => {
        const card = document.querySelector(`[aria-labelledby="${id}"]`)!
        const box = (selector: string) => card.querySelector(selector)!.getBoundingClientRect()
        const loop = card.querySelector(`[data-e2e="loop-realtime"]`)?.getBoundingClientRect()
        return {
          bottom: card.getBoundingClientRect().bottom,
          // The text column's gap is 16 px; a wider one is an empty band above the link.
          gap: box(`a`).top - box(`p`).bottom,
          loop: loop && { bottom: loop.bottom, width: loop.width, height: loop.height },
        }
      })
    )
    const [realtime, groups] = cards
    expect(Math.abs(realtime.bottom - groups.bottom), `${width}`).toBeLessThanOrEqual(1)
    for (const card of cards) expect(card.gap, `${width}`).toBeLessThanOrEqual(17)
    // The loop fills its card to the bottom border at its own 16:10 (give or take its frame's
    // border), so neither app window in it is cut.
    expect(realtime.bottom - realtime.loop!.bottom, `${width}`).toBeLessThanOrEqual(2)
    expect(Math.abs(realtime.loop!.height - realtime.loop!.width * 10 / 16), `${width}`)
      .toBeLessThanOrEqual(4)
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

test("the home page's billing card offers its plan picture at every width, each under 30 KB", async ({ page }) => {
  await page.goto("/")
  const image = page.getByRole("article", { name: "Payments" }).locator("picture")
  const srcsets = await image.locator("source, img").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("srcset")!)
  )
  const files = srcsets.flatMap((srcset) =>
    srcset.split(",").map((part) => part.trim().split(" ")[0])
  )
  expect(files).toHaveLength(4)
  for (const file of files) {
    const response = await page.request.get(file)
    expect(response.status(), file).toBe(200)
    expect((await response.body()).byteLength, file).toBeLessThan(30 * 1024)
  }
})
