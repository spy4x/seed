import type { BrowserContext } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { liveWithWaitingComments } from "./fixtures/blog-comments.ts"

/**
 * The blog's comments queue: a reader's comments wait for an operator, who opens the queue from
 * the blog list's menu, approves one and removes another after a confirmation. Only the approved
 * one reaches the public list.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

test("an operator approves one waiting comment and removes another, and readers see only the approved one", async ({ browser, request }) => {
  let admin: BrowserContext | null = null
  try {
    const signUp = async (who: string) => {
      const email = `e2e-comments-${who}-${uuidV7().slice(-8)}@example.com`
      const response = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(response.ok(), await response.text()).toBe(true)
      return email
    }

    // The operator signs in on the admin host; the reader stays signed in on `request`.
    const operator = await signUp(`operator`)
    expect((await request.post(`${appBase}/api/auth/sign-out`, { headers })).ok()).toBe(true)
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: operator, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)
    admin = await browser.newContext({ baseURL: adminBase })
    const ops = await admin.newPage()
    await ops.goto(`${adminBase}/sign-in`)
    await ops.locator("[data-e2e=auth-form-login]").fill(operator)
    await ops.locator("[data-e2e=auth-form-password]").fill(password)
    await ops.locator("[data-e2e=auth-form-submit]").click()
    await expect(ops).toHaveURL(`${adminBase}/`)
    await signUp(`reader`)

    const kept = `First comment, <b>kept</b>`
    const gone = `Second comment, to remove`
    const slug = await liveWithWaitingComments(
      ops,
      request,
      appBase,
      { title: `Comments post ${uuidV7().slice(-6)}` },
      [kept, gone],
    )

    // The blog list's "More actions" menu opens the queue.
    await ops.goto(`${adminBase}/blog`)
    await ops.locator("[data-e2e=admin-blog-list-menu]").click()
    await ops.locator("[data-e2e=admin-blog-comments]").click()
    await expect(ops).toHaveURL(`${adminBase}/blog/comments`)
    await expect(ops.locator("[data-e2e=admin-blog-comments-title]")).toHaveText("Comments")

    // Both wait, the longer-waiting one first, and the text shows as typed, not as markup.
    const rows = ops.locator("[data-e2e=admin-blog-comment]")
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0).locator("[data-e2e=admin-blog-comment-body]")).toHaveText(kept)
    await expect(rows.nth(0).locator("b")).toHaveCount(0)
    await expect(rows.nth(1).locator("[data-e2e=admin-blog-comment-body]")).toHaveText(gone)

    // Enter on Approve moves the first comment out of the waiting list.
    await rows.nth(0).locator("[data-e2e=admin-blog-comment-approve]").focus()
    await ops.keyboard.press("Enter")
    await expect(rows).toHaveCount(1)
    await expect(rows.nth(0)).toContainText(gone)

    // Escape closes the removal's dialog and gives focus back to Remove; the comment stays.
    const remove = rows.nth(0).locator("[data-e2e=admin-blog-comment-remove]")
    await remove.click()
    await expect(ops.locator("[data-e2e=admin-blog-comment-remove-dialog]")).toBeVisible()
    await ops.keyboard.press("Escape")
    await expect(ops.locator("[data-e2e=admin-blog-comment-remove-dialog]")).toHaveCount(0)
    await expect(remove).toBeFocused()
    await expect(rows).toHaveCount(1)

    // Confirming removes it, and nothing waits any more.
    await remove.click()
    await ops.locator("[data-e2e=admin-blog-comment-remove-confirm]").click()
    await expect(rows).toHaveCount(0)
    await expect(ops.locator("[data-e2e=admin-blog-comments-empty]")).toContainText(
      "No comments waiting",
    )

    // The approved one is under Approved, with Remove only; the removed one under Removed.
    const filter = ops.locator("[data-e2e=admin-blog-comments-filter]")
    await filter.getByRole("radio", { name: "Approved" }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows.nth(0)).toContainText(kept)
    await expect(rows.nth(0).locator("[data-e2e=admin-blog-comment-approve]")).toHaveCount(0)
    await filter.getByRole("radio", { name: "Removed" }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows.nth(0)).toContainText(gone)
    await expect(rows.nth(0).locator("[data-e2e=admin-blog-comment-remove]")).toHaveCount(0)

    // Readers see only the approved comment.
    const published = await request.get(`${appBase}/api/blog/posts/${slug}/comments`)
    expect(published.ok(), await published.text()).toBe(true)
    const listed = (await published.json()).comments as { body: string }[]
    expect(listed.map((comment) => comment.body)).toEqual([kept])
  } finally {
    await admin?.close()
  }
})
// Temporary: CI measurement, reverted by the next commit.
