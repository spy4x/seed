import process from "node:process"
import type { Browser, BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp, submitAuthForm } from "./fixtures/app.ts"
import { liveWithWaitingComments } from "./fixtures/blog-comments.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * A reader's way to a comment: signed out at the comment's address, or at the website's "Write a
 * comment" link, they sign in, land on that same page, write, and read that it waits. An operator
 * approves it in the admin app, and only then does a reader see it. The tests that open the website
 * need `E2E_SITE=1`. CI runs them with `deno task e2e:switched`: nightly (`e2e-switched.yml`), and
 * in `e2e-smoke` of a pull request that changes this file. This file also checks that the titles
 * under a post's "Read next" take at most two lines on a wide screen.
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

/**
 * Signs up an operator and signs them in to the admin app, in pages from `open`. `signUp` makes
 * another account through `accounts`, and leaves it signed out.
 */
async function signedInOperator(open: (baseURL: string) => Promise<Page>) {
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
  const operator = await signUp(`operator`)
  const promoted = await accounts.request.post(`${appBase}/api/test/set-role`, {
    data: { login: operator, role: OPERATOR },
  })
  expect(promoted.ok(), await promoted.text()).toBe(true)

  const ops = await open(adminBase)
  const login = ops.locator("[data-e2e=auth-form-login]")
  const signIn = `${adminBase}/sign-in`
  // The warm-up opens only the main app. On a busy host the first load of the admin app's new dev
  // server can take longer than the default 30 s.
  await gotoApp(ops, signIn, login, () => ops.goto(signIn, { timeout: 90_000 }))
  await login.fill(operator)
  await ops.locator("[data-e2e=auth-form-password]").fill(password)
  await ops.locator("[data-e2e=auth-form-submit]").click()
  await expect(ops).toHaveURL(`${adminBase}/`)
  return { accounts, ops, signUp }
}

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
    const { accounts, ops, signUp } = await signedInOperator(open)
    const author = await signUp(`reader`)
    const title = `A post to answer ${uuidV7().slice(-6)}`
    const slug = await liveWithWaitingComments(ops, accounts.request, appBase, { title }, [])

    // The reader is signed out, so the app asks them to sign in, then brings them back here.
    const reader = await open(appBase)
    await arrive(reader, slug)
    await expect(reader).toHaveURL(/\/sign-in\?/)
    await reader.locator("[data-e2e=auth-form-login]").fill(author)
    await reader.locator("[data-e2e=auth-form-password]").fill(password)
    await submitAuthForm(
      reader,
      `${appBase}/blog/${slug}/comment`,
      reader.locator("[data-e2e=blog-comment-post]"),
    )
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
    const waiting = ops.locator("[data-e2e=admin-blog-comment]").filter({ hasText: title })
    await gotoApp(ops, `${adminBase}/blog/comments`, waiting)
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
  // Two apps and two accounts: on a busy host the journey takes most of the default 60 s.
  test.setTimeout(120_000)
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
    test.setTimeout(120_000)
    await commentIsApproved(
      browser,
      async (reader, slug) => {
        await reader.goto(`${siteBase}/blog/${slug}`)
        await expect(reader.locator("[data-e2e=blog-comment]")).toHaveCount(0)
        const link = reader.locator("[data-e2e=blog-write-comment]")
        const comment = `${appBase}/blog/${slug}/comment`
        // `gotoApp` loads `comment` by itself after a network change, so the link is checked here.
        await expect(link).toHaveAttribute("href", comment)
        await gotoApp(
          reader,
          comment,
          reader.locator("[data-e2e=auth-form-login]"),
          () => link.click(),
        )
      },
      async (reader, slug) => {
        await reader.goto(`${siteBase}/blog/${slug}`)
        await expect(reader.locator("[data-e2e=blog-comment]")).toHaveCount(1)
        await expect(reader.locator("[data-e2e=blog-comment]")).toContainText(COMMENT)
      },
    )
  })

  test(`a long title under a post's "Read next" takes at most two lines on a wide screen`, async ({ browser }) => {
    const longTitle = `Backups for a self-hosted SaaS, and how to prove the restore works`
    const contexts: BrowserContext[] = []
    const open = async (baseURL: string) => {
      const context = await browser.newContext({
        baseURL,
        locale: `en-US`,
        viewport: { width: 1440, height: 900 },
      })
      contexts.push(context)
      return await context.newPage()
    }
    try {
      const { accounts, ops } = await signedInOperator(open)
      const publish = (post: Parameters<typeof liveWithWaitingComments>[3]) =>
        liveWithWaitingComments(ops, accounts.request, appBase, post, [])
      const slug = await publish({ title: `A post to read on from ${uuidV7().slice(-6)}` })
      // Published last, as "Read next" lists the newest posts first, and with a cover: a picture
      // beside the text is what narrows a title. `.invalid` never resolves, so nothing is fetched.
      await publish({
        title: longTitle,
        coverUrl: `https://images.invalid/cover.png`,
        coverAlt: `A backup drive`,
      })

      const reader = await open(siteBase)
      await reader.goto(`${siteBase}/blog/${slug}`)
      const headings = reader.locator("[data-e2e=blog-read-next] h3")
      await expect(headings.filter({ hasText: longTitle }).first()).toBeVisible()
      await reader.evaluate(() => document.fonts.ready)
      const titles = await headings.evaluateAll((elements) =>
        elements.map((element) => {
          const range = document.createRange()
          range.selectNodeContents(element)
          const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)))
          return { title: element.textContent, lines: tops.size }
        })
      )
      expect(titles.filter(({ lines }) => lines > 2)).toEqual([])
    } finally {
      await Promise.all(contexts.map((context) => context.close()))
    }
  })
})
