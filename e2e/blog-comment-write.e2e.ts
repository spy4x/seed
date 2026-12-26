import process from "node:process"
import type { Browser, BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { liveWithWaitingComments } from "./fixtures/blog-comments.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * A reader's way to a comment: signed out at the comment's address, or at the website's "Write a
 * comment" link, they sign in, land on that same page, write, and read that it waits. An operator
 * approves it in the admin app, and only then does a reader see it. The tests that open the website
 * need `E2E_SITE=1`. CI runs them with `deno task e2e:switched`: nightly (`e2e-switched.yml`), and
 * in `e2e-smoke` of a pull request that changes this file.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const siteBase = "http://site.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2
const COMMENT = `Thank you, <b>this</b> helped.`

/** Opens the comment page of `slug` the reader's way; the app then asks them to sign in. */
type Arrive = (reader: Page, slug: string) => Promise<void>

/** The journey up to the approval. `published` then looks for the comment as a reader. */
async function commentIsApproved(
  browser: Browser,
  arrive: Arrive,
  published: (reader: Page, slug: string) => Promise<void>,
): Promise<void> {
  const contexts: BrowserContext[] = []
  const open = async (baseURL: string) => {
    const context = await browser.newContext({ baseURL, locale: `en-US` })
    contexts.push(context)
    return await context.newPage()
  }
  try {
    const accounts = await open(appBase)
    const signUp = async (who: string) => {
      const email = `e2e-write-comment-${who}-${uuidV7().slice(-8)}@example.com`
      const response = await signUpWithCode(
        accounts.request,
        `${appBase}/api/auth/password/sign-up`,
        { headers, data: { email, password } },
      )
      expect(response.ok(), await response.text()).toBe(true)
      expect((await accounts.request.post(`${appBase}/api/auth/sign-out`, { headers })).ok())
        .toBe(true)
      return email
    }
    const author = await signUp(`reader`)
    const operator = await signUp(`operator`)
    const promoted = await accounts.request.post(`${appBase}/api/test/set-role`, {
      data: { login: operator, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    const ops = await open(adminBase)
    await ops.goto(`${adminBase}/sign-in`)
    await ops.locator("[data-e2e=auth-form-login]").fill(operator)
    await ops.locator("[data-e2e=auth-form-password]").fill(password)
    await ops.locator("[data-e2e=auth-form-submit]").click()
    await expect(ops).toHaveURL(`${adminBase}/`)
    const title = `A post to answer ${uuidV7().slice(-6)}`
    const slug = await liveWithWaitingComments(ops, accounts.request, appBase, { title }, [])

    // The reader is signed out, so the app asks them to sign in, then brings them back here.
    const reader = await open(appBase)
    await arrive(reader, slug)
    await expect(reader).toHaveURL(/\/sign-in\?/)
    await reader.locator("[data-e2e=auth-form-login]").fill(author)
    await reader.locator("[data-e2e=auth-form-password]").fill(password)
    await reader.locator("[data-e2e=auth-form-submit]").click()
    await expect(reader).toHaveURL(`${appBase}/blog/${slug}/comment`)
    await expect(reader.locator("[data-e2e=blog-comment-post]")).toHaveText(title)

    await reader.locator("[data-e2e=blog-comment-body]").fill(COMMENT)
    await reader.locator("[data-e2e=blog-comment-send]").click()
    await expect(reader.locator("[data-e2e=blog-comment-sent]")).toContainText(
      "Your comment is waiting for approval",
    )
    await expect(reader.locator("[data-e2e=blog-comment-sent]")).toBeFocused()

    // Nobody reads it before an operator does.
    const comments = async () => {
      const answer = await reader.request.get(`${appBase}/api/blog/posts/${slug}/comments`)
      expect(answer.ok(), await answer.text()).toBe(true)
      return ((await answer.json()).comments as { body: string }[]).map(({ body }) => body)
    }
    expect(await comments()).toEqual([])
    await ops.goto(`${adminBase}/blog/comments`)
    const waiting = ops.locator("[data-e2e=admin-blog-comment]").filter({ hasText: title })
    await expect(waiting.locator("[data-e2e=admin-blog-comment-body]")).toHaveText(COMMENT)
    await waiting.locator("[data-e2e=admin-blog-comment-approve]").click()
    await expect(waiting).toHaveCount(0)

    expect(await comments()).toEqual([COMMENT])
    await published(reader, slug)
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
}

test("a signed-out reader comes back from sign-in to the comment they meant to write, and it is public once approved", async ({ browser }) => {
  await commentIsApproved(
    browser,
    (reader, slug) =>
      gotoApp(
        reader,
        `${appBase}/blog/${slug}/comment`,
        reader.locator("[data-e2e=auth-form-login]"),
      ),
    async () => {},
  )
})

test.describe("from the website", () => {
  test.skip(
    process.env.E2E_SITE !== `1`,
    `needs the public website: E2E_SITE=1 deno task e2e:local e2e/blog-comment-write.e2e.ts`,
  )

  test('a reader starts at the post\'s "Write a comment" link, and the approved comment shows under that post', async ({ browser }) => {
    await commentIsApproved(
      browser,
      async (reader, slug) => {
        await reader.goto(`${siteBase}/blog/${slug}`)
        await expect(reader.locator("[data-e2e=blog-comment]")).toHaveCount(0)
        await reader.locator("[data-e2e=blog-write-comment]").click()
      },
      async (reader, slug) => {
        await reader.goto(`${siteBase}/blog/${slug}`)
        await expect(reader.locator("[data-e2e=blog-comment]")).toHaveCount(1)
        await expect(reader.locator("[data-e2e=blog-comment]")).toContainText(COMMENT)
      },
    )
  })
})
