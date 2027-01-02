import { Buffer } from "node:buffer"
import type { BrowserContext, Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The blog's admin pages: an operator writes a post from the keyboard, previews it as the
 * public page renders it, schedules it, publishes it now, finds it on the list, changes its URL and
 * deletes it. A post that went live gets a sharing checklist, and the list counts what is left.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

/**
 * Signs up an operator and signs them in on the admin host; answers the admin page. `context`
 * sets the browser context, such as a phone's viewport and a locale.
 */
async function operatorPage(
  browser: import("@playwright/test").Browser,
  request: import("@playwright/test").APIRequestContext,
  context: import("@playwright/test").BrowserContextOptions = {},
): Promise<{ admin: BrowserContext; ops: Page }> {
  const email = `e2e-admin-blog-${uuidV7().slice(-8)}@example.com`
  const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(signUp.ok(), await signUp.text()).toBe(true)
  expect((await request.post(`${appBase}/api/auth/sign-out`, { headers })).ok()).toBe(true)
  const promoted = await request.post(`${appBase}/api/test/set-role`, {
    data: { login: email, role: OPERATOR },
  })
  expect(promoted.ok(), await promoted.text()).toBe(true)
  const admin = await browser.newContext({ ...context, baseURL: adminBase })
  const ops = await admin.newPage()
  await ops.goto(`${adminBase}/sign-in`)
  await ops.locator("[data-e2e=auth-form-login]").fill(email)
  await ops.locator("[data-e2e=auth-form-password]").fill(password)
  await ops.locator("[data-e2e=auth-form-submit]").click()
  await expect(ops).toHaveURL(`${adminBase}/`)
  return { admin, ops }
}

test("an operator writes, previews, schedules, publishes, moves and deletes a post from the keyboard", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request)
    admin = signedIn.admin
    const ops = signedIn.ops
    const title = `Keyboard post ${uuidV7().slice(-6)}`
    const slug = title.toLowerCase().replaceAll(" ", "-")

    // g p opens the blog, c the create page.
    await ops.keyboard.press("g")
    await ops.keyboard.press("p")
    await expect(ops).toHaveURL(`${adminBase}/blog`)
    await expect(ops.locator("[data-e2e=admin-blog-title]")).toHaveText("Blog")
    await ops.keyboard.press("c")
    await expect(ops).toHaveURL(`${adminBase}/blog/new`)

    // An empty post shows no reading time; it appears with the first word.
    const words = ops.locator("[data-e2e=admin-blog-words]")
    await expect(words).toHaveCount(0)

    // The title gives the slug; Ctrl S saves, and the page moves to the post's own address.
    await ops.locator("[data-e2e=admin-blog-title-field]").fill(title)
    await expect(ops.locator("[data-e2e=admin-blog-slug]")).toHaveValue(slug)
    await ops.locator("[data-e2e=admin-blog-body]").fill(
      "## Why\n\nIt is **fast**.\n\n<script>window.hacked = true</script>",
    )
    await expect(words).toContainText("min read")
    await ops.locator("[data-e2e=admin-blog-description]").fill("A post written from the keys.")
    await ops.getByRole("button", { name: "Add point" }).click()
    await ops.getByLabel("Key point 1", { exact: true }).fill("Written from the keys")

    // A `g` shortcut with unsaved text asks first; "Keep editing" keeps the page and the text.
    await ops.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await ops.keyboard.press("g")
    await ops.keyboard.press("u")
    const leave = ops.getByRole("alertdialog", { name: "Leave without saving?" })
    await expect(leave).toBeVisible()
    await leave.getByRole("button", { name: "Keep editing" }).click()
    await expect(leave).toBeHidden()
    await expect(ops).toHaveURL(`${adminBase}/blog/new`)
    await expect(ops.locator("[data-e2e=admin-blog-title-field]")).toHaveValue(title)

    // Ctrl S from the end of the body; the words typed after it land in the body, after the
    // page moved to the post's own address.
    const body = ops.locator("[data-e2e=admin-blog-body]")
    await body.click()
    await ops.keyboard.press("ControlOrMeta+End")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops.locator("[data-e2e=admin-blog-saved]")).toHaveText("Saved")
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}$/)
    await expect(body).toBeFocused()
    await ops.keyboard.type("\n\nMore after the save.")
    await expect(body).toHaveValue(/<\/script>\n\nMore after the save\.$/)

    // The preview is the API's render: the Markdown is HTML, the raw script stays text.
    await ops.getByRole("tab", { name: "Preview" }).click()
    const preview = ops.locator("[data-e2e=admin-blog-preview]")
    await expect(preview.locator("strong")).toHaveText("fast")
    await expect(preview.getByRole("heading", { level: 2, name: "Why" })).toBeVisible()
    await expect(preview.getByRole("heading", { level: 2, name: title })).toBeVisible()
    await expect(preview.getByRole("heading", { level: 3, name: "In short" })).toBeVisible()
    // The page's outline and the rest of axe-core's checks hold on the Preview tab.
    const axe = await new AxeBuilder({ page: ops })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
      .analyze()
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`))
      .toEqual([])
    await expect(preview.locator("script")).toHaveCount(0)
    expect(await ops.evaluate(() => (globalThis as { hacked?: boolean }).hacked)).toBeUndefined()

    // Scheduled for a time ahead.
    await ops.locator("[data-e2e=admin-blog-publish]").click()
    // A choice chip hides its radio, so the chip's label takes the click.
    const schedule = ops.getByRole("radio", { name: "Schedule" })
    await ops.locator("label", { has: schedule }).click()
    await expect(schedule).toBeChecked()
    await ops.getByLabel("Date and time").fill("2031-03-04T10:00")
    await ops.getByRole("button", { name: "Schedule" }).click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Scheduled for")
    await expect(ops.locator("[data-e2e=admin-blog-publishing]")).toContainText("Goes live")
    // "Publish…" is gone with the draft, so focus goes to the page's title, not to the page.
    await expect(ops.locator("[data-e2e=admin-blog-editor-title]")).toBeFocused()

    // Published now from More actions; the slug is locked from then on.
    await ops.locator("[data-e2e=admin-blog-menu]").click()
    await ops.locator("[data-e2e=admin-blog-publish-now]").click()
    await ops.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Published.")
    await expect(ops.locator("[data-e2e=admin-blog-slug]")).toHaveAttribute("readonly", "")
    const live = await request.get(`${appBase}/api/blog/posts/${slug}`)
    expect(live.status()).toBe(200)

    // The list shows it as published; the search finds it by its slug.
    await ops.locator(`a[href="/blog"]`).first().click()
    await ops.locator("[data-e2e=admin-blog-filters] [data-e2e=filter-search]").fill(slug)
    await ops.keyboard.press("Enter")
    const rows = ops.locator("[data-e2e=admin-blog-list] tbody tr")
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText("Published")

    // Change URL moves it; the old address now leads to the new one.
    const moved = `${slug}-moved`
    await ops.locator("[data-e2e=admin-blog-row]").click()
    await ops.locator("[data-e2e=admin-blog-menu]").click()
    await ops.locator("[data-e2e=admin-blog-change-url]").click()
    await expect(ops.getByRole("alertdialog")).toContainText(
      `Links to /blog/${slug} keep working: they redirect to the new URL.`,
    )
    // Focus starts in the field, and Enter submits.
    await expect(ops.locator("[data-e2e=admin-blog-new-slug]")).toBeFocused()
    await ops.locator("[data-e2e=admin-blog-new-slug]").fill(moved)
    await ops.keyboard.press("Enter")
    await expect(ops.locator("[data-e2e=admin-blog-slug]")).toHaveValue(moved)
    const old = await request.get(`${appBase}/api/blog/posts/${slug}`)
    expect(await old.json()).toEqual({ moved: { language: "en", slug: moved } })

    // Deleted after a confirmation that names it; the website no longer has it.
    await ops.locator("[data-e2e=admin-blog-menu]").click()
    await ops.locator("[data-e2e=admin-blog-delete]").click()
    await expect(ops.getByRole("alertdialog")).toContainText(`Delete "${title}"?`)
    await ops.getByRole("button", { name: "Delete post" }).click()
    await expect(ops).toHaveURL(`${adminBase}/blog`)
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Post deleted.")
    for (const gone of [slug, moved]) {
      expect((await request.get(`${appBase}/api/blog/posts/${gone}`)).status()).toBe(404)
    }
  } finally {
    await admin?.close()
  }
})

test("an operator brings an earlier version of a post back from History, by the keyboard (#418)", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request)
    admin = signedIn.admin
    const ops = signedIn.ops
    const title = `History post ${uuidV7().slice(-6)}`

    // Two saves: the first text, then a worse one over it.
    await ops.goto(`${adminBase}/blog/new`)
    const body = ops.locator("[data-e2e=admin-blog-body]")
    await ops.locator("[data-e2e=admin-blog-title-field]").fill(title)
    await ops.locator("[data-e2e=admin-blog-description]").fill("A post with a past.")
    await body.fill("The good paragraph.")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}$/)
    await expect(ops.locator("[data-e2e=admin-blog-saved]")).toHaveText("Saved")
    await body.fill("Worse.")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops.locator("[data-e2e=admin-blog-saved]")).toHaveText("Saved")

    // History lists both saves, newest first, and shows the newest.
    const menu = ops.locator("[data-e2e=admin-blog-menu]")
    await menu.click()
    await ops.locator("[data-e2e=admin-blog-history-open]").click()
    const history = ops.getByRole("dialog", { name: "History" })
    const versions = history.getByRole("radio")
    await expect(versions).toHaveCount(2)
    await expect(history.locator("[data-e2e=admin-blog-history-body]")).toHaveText("Worse.")
    // Focus is on the checked version, and the header has a ✕.
    await expect(versions.first()).toBeFocused()
    await expect(history.getByRole("button", { name: "Cancel" })).toHaveCount(2)
    const axe = await new AxeBuilder({ page: ops })
      .include("[data-e2e=admin-blog-history]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
      .analyze()
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`))
      .toEqual([])

    // The arrow key picks the older one; Tab reaches its text, then the footer.
    await versions.first().focus()
    await ops.keyboard.press("ArrowDown")
    await expect(versions.nth(1)).toBeChecked()
    await expect(history.locator("[data-e2e=admin-blog-history-body]"))
      .toHaveText("The good paragraph.")
    await ops.keyboard.press("Tab")
    await expect(history.locator("[data-e2e=admin-blog-history-body]")).toBeFocused()

    // Restore puts it in the editor unsaved, and focus on the title.
    await history.getByRole("button", { name: "Restore this version" }).click()
    await expect(history).toBeHidden()
    await expect(body).toHaveValue("The good paragraph.")
    await expect(ops.locator("[data-e2e=admin-blog-title-field]")).toBeFocused()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Earlier version restored.")

    // Escape closes History and gives focus back to More actions.
    await menu.click()
    await ops.locator("[data-e2e=admin-blog-history-open]").click()
    await expect(history).toBeVisible()
    await ops.keyboard.press("Escape")
    await expect(history).toBeHidden()
    await expect(menu).toBeFocused()
  } finally {
    await admin?.close()
  }
})

for (
  const { locale, preview } of [
    { locale: `en-US`, preview: `Preview` },
    { locale: `ar-EG`, preview: `معاينة` },
  ]
) {
  test(`a post's body with a 200-character URL keeps the editor within a phone's screen, in ${locale} (#760)`, async ({ browser, request }) => {
    let admin: BrowserContext | null = null
    try {
      const signedIn = await operatorPage(browser, request, {
        locale,
        viewport: { width: 390, height: 800 },
      })
      admin = signedIn.admin
      const ops = signedIn.ops
      const url = `https://example.com/${`a`.repeat(180)}`
      expect(url.length).toBe(200)
      const width = () => ops.evaluate(() => document.documentElement.scrollWidth)

      await ops.goto(`${adminBase}/blog/new`)
      await ops.locator("[data-e2e=admin-blog-title-field]").fill(`Long link`)
      await ops.locator("[data-e2e=admin-blog-body]").fill(`Read ${url} first.`)
      expect(await width()).toBeLessThanOrEqual(390)
      // A new post is English, so its body reads left to right even in an Arabic admin.
      await expect(ops.locator("[data-e2e=admin-blog-body]")).toHaveAttribute("dir", "ltr")

      await ops.getByRole("tab", { name: preview }).click()
      await expect(ops.locator("[data-e2e=admin-blog-preview]")).toContainText(url)
      await expect(ops.locator("[data-e2e=admin-blog-preview]")).toHaveAttribute("dir", "ltr")
      expect(await width()).toBeLessThanOrEqual(390)
    } finally {
      await admin?.close()
    }
  })
}

test("a key point of the longest allowed length shows in full, at 1440 and 390 px (#1593)", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request, {
      viewport: { width: 1440, height: 900 },
    })
    admin = signedIn.admin
    const ops = signedIn.ops
    const text = "Jobs run in the background and retry on their own. ".repeat(4).slice(0, 199) + "."
    const point = ops.getByRole("textbox", { name: "Key point 1" })
    const hidden = () =>
      point.evaluate((field) => ({
        across: Math.max(0, field.scrollWidth - field.clientWidth),
        down: Math.max(0, field.scrollHeight - field.clientHeight),
      }))

    await ops.goto(`${adminBase}/blog/new`)
    await ops.getByRole("button", { name: "Add point" }).click()
    await point.fill(text)
    await expect(point).toHaveValue(text)
    expect(await hidden()).toEqual({ across: 0, down: 0 })

    await ops.setViewportSize({ width: 390, height: 800 })
    await ops.locator("[data-e2e=admin-blog-settings-toggle]").click()
    await expect(point).toBeVisible()
    expect(await hidden()).toEqual({ across: 0, down: 0 })
    expect(await ops.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  } finally {
    await admin?.close()
  }
})

test("the list's table stays inside its card and shows a scheduled post's whole go-live date, at 1440 and 390 px (#859)", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request, {
      viewport: { width: 1440, height: 900 },
    })
    admin = signedIn.admin
    const ops = signedIn.ops
    // Every column a real list has: an active channel adds Sharing, a long topic fills its
    // column, and a long title gives a long address under it.
    const suffix = uuidV7().slice(-6)
    const title = `How we back up and restore a self-hosted SaaS in minutes ${suffix}`
    const slug = title.toLowerCase().replaceAll(" ", "-")
    await ops.goto(`${adminBase}/blog/channels/new`)
    await ops.locator("[data-e2e=blog-channel-name]").fill(`E2E Mastodon ${suffix}`)
    await ops.locator("[data-e2e=blog-channel-address]").fill("https://mastodon.example/@e2e")
    await ops.locator("[data-e2e=blog-channel-save]").click()
    await expect(ops).toHaveURL(`${adminBase}/blog/channels`)

    await ops.goto(`${adminBase}/blog/new`)
    await ops.locator("[data-e2e=admin-blog-title-field]").fill(title)
    await ops.locator("[data-e2e=admin-blog-topic]").fill("Self-hosting and backups")
    await ops.locator("[data-e2e=admin-blog-description]").fill("A post for later.")
    await ops.locator("[data-e2e=admin-blog-body]").fill("Coming soon.")
    await ops.getByRole("button", { name: "Add point" }).click()
    await ops.getByLabel("Key point 1", { exact: true }).fill("Coming soon")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}$/)
    await ops.locator("[data-e2e=admin-blog-publish]").click()
    const schedule = ops.getByRole("radio", { name: "Schedule" })
    await ops.locator("label", { has: schedule }).click()
    await ops.getByLabel("Date and time").fill("2031-03-04T10:00")
    await ops.getByRole("button", { name: "Schedule" }).click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Scheduled for")

    await ops.goto(`${adminBase}/blog`)
    await ops.locator("[data-e2e=admin-blog-filters] [data-e2e=filter-search]").fill(slug)
    await ops.keyboard.press("Enter")
    await expect(ops.locator("[data-e2e=admin-blog-list] tbody tr")).toHaveCount(1)

    for (const width of [1440, 390]) {
      await ops.setViewportSize({ width, height: 900 })
      const goesLive = ops.locator("[data-e2e=admin-blog-list] tbody span:visible", {
        hasText: /^Goes live /,
      })
      await expect(goesLive).toHaveCount(1)
      // Each value is how many pixels stick out: the table past its scrolling frame, the frame
      // past the card, the date past the frame's visible box, the page past the window.
      const over = await goesLive.evaluate((date) => {
        const frame = date.closest("table")!.parentElement!
        const card = frame.closest("[data-e2e=admin-blog-list]")!
        const box = (node: Element) => node.getBoundingClientRect()
        const px = (...overs: number[]) => Math.max(0, Math.round(Math.max(...overs)))
        return {
          table: px(frame.scrollWidth - frame.clientWidth),
          frame: px(box(frame).right - box(card).right, box(card).left - box(frame).left),
          date: px(box(date).right - box(frame).right, box(frame).left - box(date).left),
          page: px(document.documentElement.scrollWidth - innerWidth),
        }
      })
      expect(over, `at ${width} px`).toEqual({ table: 0, frame: 0, date: 0, page: 0 })
    }
  } finally {
    await admin?.close()
  }
})

test("an operator adds a sharing channel, pastes a live post's link on it, and the list's to-do count drops", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request)
    admin = signedIn.admin
    const ops = signedIn.ops
    const suffix = uuidV7().slice(-6)
    const title = `Shared post ${suffix}`
    const slug = title.toLowerCase().replaceAll(" ", "-")
    const channel = `E2E Reddit ${suffix}`

    // A live English post.
    await ops.goto(`${adminBase}/blog/new`)
    await ops.locator("[data-e2e=admin-blog-title-field]").fill(title)
    await ops.locator("[data-e2e=admin-blog-description]").fill("A post to share.")
    await ops.locator("[data-e2e=admin-blog-body]").fill("Worth sharing.")
    await ops.getByRole("button", { name: "Add point" }).click()
    await ops.getByLabel("Key point 1", { exact: true }).fill("Worth sharing")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}$/)
    await ops.locator("[data-e2e=admin-blog-publish]").click()
    await ops.getByRole("alertdialog").locator("[data-e2e=confirm-dialog-confirm]").click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Published.")

    // A Reddit channel for English posts, old ones included, added from the keyboard.
    await ops.goto(`${adminBase}/blog/channels`)
    await expect(ops.locator("[data-e2e=blog-channels-title]")).toBeVisible()
    await ops.keyboard.press("c")
    await expect(ops).toHaveURL(`${adminBase}/blog/channels/new`)
    await ops.locator("[data-e2e=blog-channel-name]").fill(channel)
    await expect(ops.locator("[data-e2e=blog-channel-source]")).toHaveValue(
      `e2e-reddit-${suffix}`,
    )
    await ops.locator("[data-e2e=blog-channel-address]").fill("https://www.reddit.com/r/e2e/")
    await ops.locator("[data-e2e=blog-channel-save]").click()
    await expect(ops).toHaveURL(`${adminBase}/blog/channels`)
    await expect(ops.locator("[data-e2e=blog-channel-list]")).toContainText(channel)

    // Cancelling Delete returns focus to the channel's menu trigger.
    const channelRow = ops.locator("[data-e2e=blog-channel-row]", { hasText: channel })
    await channelRow.locator("[data-e2e=blog-channel-menu]").click()
    await channelRow.locator("[data-e2e=blog-channel-delete]").click()
    const deleteDialog = ops.locator("[data-e2e=blog-channel-delete-dialog]")
    await expect(deleteDialog).toBeVisible()
    const cancelDelete = deleteDialog.locator("[data-e2e=confirm-dialog-cancel]")
    await expect(cancelDelete).toBeFocused()
    await cancelDelete.click()
    await expect(deleteDialog).toBeHidden()
    await expect(channelRow.locator("[data-e2e=blog-channel-menu]")).toBeFocused()

    // A Dev.to channel validates and saves its copy delay from the keyboard.
    const devtoChannel = `E2E Dev.to ${suffix}`
    await ops.keyboard.press("c")
    await expect(ops).toHaveURL(`${adminBase}/blog/channels/new`)
    await ops.locator("[data-e2e=blog-channel-name]").fill(devtoChannel)
    await ops.locator("[data-e2e=blog-channel-kind]").selectOption("devto")
    await ops.locator("[data-e2e=blog-channel-address]").fill("https://dev.to/e2e")
    const delay = ops.locator("[data-e2e=blog-channel-copy-delay]")
    await expect(delay).toHaveValue("0")
    await delay.fill("366")
    await ops.locator("[data-e2e=blog-channel-save]").click()
    await expect(delay).toBeFocused()
    await expect(ops.getByText("Enter a whole number from 0 to 365.")).toBeVisible()
    await delay.fill("3")
    await ops.locator("[data-e2e=blog-channel-save]").click()
    await expect(ops).toHaveURL(`${adminBase}/blog/channels`)
    await expect(
      ops.locator("[data-e2e=blog-channel-row]", { hasText: devtoChannel }),
    ).toContainText("waits 3 days")

    // The list counts the post's channels to do and links to its checklist.
    const list = async () => {
      await ops.goto(`${adminBase}/blog`)
      await ops.locator("[data-e2e=admin-blog-filters] [data-e2e=filter-search]").fill(slug)
      await ops.keyboard.press("Enter")
      const rows = ops.locator("[data-e2e=admin-blog-list] tbody tr")
      await expect(rows).toHaveCount(1)
      return rows.first()
    }
    const toDo = (await list()).locator("[data-e2e=admin-blog-sharing]:visible")
    await expect(toDo).toHaveText(/^\d+ to do$/)
    const before = Number((await toDo.textContent())!.split(" ")[0])
    // Reddit has no draft and this stack has no public origin to generate one.
    await ops.route("**/api/admin/blog/posts/*/sharing", async (route) => {
      // The page asks: CI's Playwright process cannot resolve the admin host, the browser can.
      const json = await ops.evaluate(
        async (url) => await (await fetch(url)).json(),
        route.request().url(),
      )
      for (const item of json.rows) {
        if (item.channel.name === channel) item.text = `${slug}\n${"Long draft. ".repeat(80)}`
      }
      await route.fulfill({ json })
    }, { times: 1 })
    await toDo.click()
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}\/sharing$/)

    // The row keys work on a fresh load: j reaches the first row, s opens Skip on its reason
    // field, Escape closes it, and p moves to the row's link field.
    const first = ops.locator("[data-e2e=blog-share-row]").first()
    await expect(first).toBeVisible()
    await ops.keyboard.press("j")
    await expect(first).toBeFocused()
    await ops.keyboard.press("s")
    await expect(ops.locator("[data-e2e=blog-share-skip-reason]")).toBeFocused()
    await ops.keyboard.press("Escape")
    await expect(ops.locator("[data-e2e=blog-share-skip-dialog]")).toBeHidden()
    await expect(first).toBeFocused()
    await ops.keyboard.press("p")
    await expect(first.locator("[data-e2e=blog-share-link]")).toBeFocused()

    // The channel's row takes the link and moves to Posted.
    const row = ops.locator("[data-e2e=blog-share-row]", { hasText: channel })
    await expect(row).toHaveAttribute("data-state", "todo")
    const link = row.locator("[data-e2e=blog-share-link]")
    const mark = row.locator("[data-e2e=blog-share-mark-posted]")
    const draft = row.locator("code", { hasText: slug })
    const toggle = row.getByRole("button", { name: `Text for ${channel}` })
    await expect(draft).toBeVisible()
    expect((await mark.boundingBox())!.x).toBeGreaterThan((await link.boundingBox())!.x)
    for (const width of [390, 360]) {
      await ops.setViewportSize({ width, height: 844 })
      await expect(draft).toBeHidden()
      await expect(row.locator("[data-e2e=blog-share-text] button")).toBeVisible()
      await toggle.click()
      await expect(draft).toBeVisible()
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await toggle.click()
      const hint = await row.getByText(`The address of the post on ${channel}`).boundingBox()
      expect(hint!.y).toBeGreaterThan((await link.boundingBox())!.y)
      expect(hint!.y + hint!.height).toBeLessThanOrEqual((await mark.boundingBox())!.y)
    }
    await ops.setViewportSize({ width: 1440, height: 900 })
    await expect(draft).toBeVisible()
    await link.fill(
      "https://www.reddit.com/r/e2e/comments/abc/shared/",
    )
    await mark.click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Marked posted.")
    await expect(row).toHaveAttribute("data-state", "posted")

    // Handling the last to-do row moves focus to the checklist heading.
    if (before > 1) {
      await ops.locator("[data-e2e=blog-sharing-menu]").click()
      await ops.locator("[data-e2e=blog-sharing-skip-rest]").click()
    }
    await expect(ops.locator("[data-e2e=blog-sharing-title]")).toBeFocused()

    // Back on the list, every channel for this post is handled.
    const after = await list()
    await expect(after).toContainText("Done")
  } finally {
    await admin?.close()
  }
})

test("an operator inserts an image at the cursor from the editor, and the preview shows it from the admin host (#418)", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signedIn = await operatorPage(browser, request)
    admin = signedIn.admin
    const ops = signedIn.ops
    await ops.goto(`${adminBase}/blog/new`)
    const body = ops.locator("[data-e2e=admin-blog-body]")
    await body.fill("Before.\n\nAfter.")
    await body.press("ControlOrMeta+Home")

    await ops.locator("[data-e2e=admin-blog-insert-image]").click()
    const dialog = ops.locator("[data-e2e=admin-blog-image]")
    await expect(dialog).toBeVisible()
    await dialog.locator("input[type=file]").setInputFiles({
      name: "chart.png",
      mimeType: "image/png",
      // A 1x1 PNG a browser draws.
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4o6EBAAMQAS0ujiXaAAAAAElFTkSuQmCC",
        "base64",
      ),
    })
    await ops.locator("[data-e2e=admin-blog-image-alt]").fill("A chart")
    await ops.locator("[data-e2e=admin-blog-image-submit]").click()

    // The image lands at the cursor in a paragraph of its own; focus is back just after it.
    await expect(dialog).toBeHidden()
    const value = await body.inputValue()
    const markdown = value.match(/^!\[A chart\]\(\/blog\/images\/([0-9a-f-]{36})\/widest\.webp\)/)
    expect(markdown, value).not.toBeNull()
    expect(value).toBe(`${markdown![0]}\n\nBefore.\n\nAfter.`)
    await expect(body).toBeFocused()
    expect(await body.evaluate((area: HTMLTextAreaElement) => area.selectionStart))
      .toBe(markdown![0].length)

    // The preview points the image at the admin's own copy of it.
    await ops.getByRole("tab", { name: "Preview" }).click()
    await expect(ops.locator("[data-e2e=admin-blog-preview] img")).toHaveAttribute(
      "src",
      `/api/admin/blog/images/${markdown![1]}`,
    )
  } finally {
    await admin?.close()
  }
})
