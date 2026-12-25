/**
 * Sign-up through an invitation link, on both sign-up modes (docs/deploy.md, "Who may sign up").
 *
 * The stack's API runs `SIGN_UP=open` for every spec, and one stack serves them all, so the
 * invite-only screens run against it with the SPA's `/config.json` saying `signUp: "invite"`. The
 * API's own refusal and its join at sign-up are covered by the API's tests; here the page must
 * hide what an invite-only server refuses, and send the invitation with every sign-up.
 */
import { type Browser, type Page, type Request } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signedInLanding } from "./fixtures/app.ts"
import { BILLING_WEBHOOK_PATH, proWebhook } from "./fixtures/billing.ts"
import { lastMail, nextCode, signUpWithCode } from "./fixtures/sign-up.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

/** A browser of its own, whose app reads `config` as its `/config.json`, or the stack's own. */
async function visitor(browser: Browser, config: Record<string, unknown> | null) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    // The service worker would answer `/config.json` from its copy instead of the test's.
    serviceWorkers: "block",
  })
  if (config) {
    await context.route(
      "**/config.json",
      (route) => route.fulfill({ json: { env: "dev", ...config } }),
    )
  }
  return { context, page: await context.newPage() }
}

/** Every JSON body the page posts to a path ending in `suffix`, in order. */
function bodiesTo(page: Page, suffix: string): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = []
  page.on("request", (request: Request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith(suffix)) {
      bodies.push(request.postDataJSON() ?? {})
    }
  })
  return bodies
}

/**
 * Signs `email` up on the open invitation link's sign-up page, up to the code: answers the bodies
 * of the password sign-up and of its code step, which the code's Enter sends.
 */
async function signUpFromLink(page: Page, email: string, finish: () => Promise<unknown>) {
  const requested = bodiesTo(page, "/api/auth/password/sign-up")
  const verified = bodiesTo(page, "/api/auth/password/sign-up/verify")
  await page.locator("[data-e2e=auth-form-login]").fill(email)
  await page.locator("[data-e2e=auth-form-password]").fill(password)
  const lastMailUrl = `${new URL(page.url()).origin}/api/test/last-mail`
  const before = await lastMail(page.request, lastMailUrl, email)
  await page.locator("[data-e2e=auth-form-submit]").click()
  const field = page.locator("[data-e2e=mailed-code-step-code]")
  await expect(field).toBeFocused()
  await field.pressSequentially(await nextCode(page.request, lastMailUrl, email, before))
  await finish()
  return { requested, verified }
}

test.describe("sign-up through an invitation link", () => {
  test("an invite-only server's pages offer sign-up only on the link, which sends the invitation", async ({ browser, request }) => {
    test.setTimeout(60_000)
    const id = uuidV7().slice(-8)
    const owner = `e2e-invite-only-owner-${id}@example.com`
    const invitee = `e2e-invite-only-new-${id}@example.com`
    const cleanup = (email: string) =>
      request.post(`${apiBase}/api/test/cleanup-user`, { data: { login: email } })
    for (const email of [owner, invitee]) await cleanup(email)
    let opened: Awaited<ReturnType<typeof visitor>> | null = null
    try {
      const { token } = await groupWithLink(request, owner)
      const invitePath = `/invite/${token}`
      opened = await visitor(browser, { signUp: "invite", guest: "true" })
      const { page } = opened
      const login = page.locator("[data-e2e=auth-form-login]")

      // Sign-in without an invitation says how accounts are made here, and offers neither a new
      // account nor a guest.
      await gotoApp(page, "/sign-in", login)
      await expect(page.locator("[data-e2e=invite-only]")).toHaveText(
        "Sign-up is by invitation on this server. Ask a member to send you an invitation link.",
      )
      await expect(page.getByRole("link", { name: "Create an account" })).toHaveCount(0)
      await expect(page.locator("[data-e2e=no-account-yet]")).toHaveCount(0)

      // Sign-up without an invitation draws no form, only the way to sign in.
      await gotoApp(page, "/sign-up", page.locator("[data-e2e=invite-only-sign-up]"))
      await expect(login).toHaveCount(0)
      await expect(page.locator("[data-e2e=try-it-now]")).toHaveCount(0)

      // The link opens sign-up with its form, and nothing that competes with it.
      await gotoApp(page, invitePath, login)
      await expect(page).toHaveURL(`/sign-up?${new URLSearchParams({ next: invitePath })}`)
      await expect(page.locator("[data-e2e=invite-only]")).toHaveCount(0)
      await expect(page.locator("[data-e2e=try-it-now]")).toHaveCount(0)

      // The new account opens the app, not the invitation it just used up.
      const { requested, verified } = await signUpFromLink(page, invitee, async () => {
        await page.locator("[data-e2e=mailed-code-step-code]").press("Enter")
        await page.waitForURL(signedInLanding())
      })
      expect(requested).toEqual([expect.objectContaining({ invitation: token })])
      expect(verified).toEqual([expect.objectContaining({ invitation: token })])
    } finally {
      await opened?.context.close()
      for (const email of [owner, invitee]) await cleanup(email)
    }
  })

  test("an invited address signs up through the invitation link and joins the group", async ({ browser, request }) => {
    test.setTimeout(60_000)
    const id = uuidV7().slice(-8)
    const owner = `e2e-invite-link-owner-${id}@example.com`
    const invitee = `e2e-invite-link-new-${id}@example.com`
    const cleanup = (email: string) =>
      request.post(`${apiBase}/api/test/cleanup-user`, { data: { login: email } })
    for (const email of [owner, invitee]) await cleanup(email)
    let opened: Awaited<ReturnType<typeof visitor>> | null = null
    try {
      const { groupId, token } = await groupWithLink(request, owner)
      const invitePath = `/invite/${token}`
      opened = await visitor(browser, null)
      const { page } = opened
      await gotoApp(page, invitePath, page.locator("[data-e2e=auth-form-login]"))

      // An open server ignores the invitation at sign-up, so its page asks to accept.
      const card = page.locator("[data-e2e=invitation-card]")
      const { requested, verified } = await signUpFromLink(
        page,
        invitee,
        () =>
          gotoApp(page, invitePath, card, async () => {
            await page.locator("[data-e2e=mailed-code-step-code]").press("Enter")
            await page.waitForURL(invitePath)
          }),
      )
      expect(requested).toEqual([expect.objectContaining({ invitation: token })])
      expect(verified).toEqual([expect.objectContaining({ invitation: token })])
      await expect(card.locator("[data-e2e=invitation-group]")).toHaveText("Invited team")
      await card.locator("[data-e2e=invitation-accept]").click()
      await page.waitForURL(signedInLanding())

      const groups = await page.request.get(`${apiBase}/api/groups`)
      expect(groups.ok(), await groups.text()).toBe(true)
      expect(JSON.stringify(await groups.json())).toContain(groupId)
    } finally {
      await opened?.context.close()
      for (const email of [owner, invitee]) await cleanup(email)
    }
  })
})

/**
 * Signs `owner` up through the API, makes the group "Invited team" and a one-use link invitation
 * to it, as a viewer: answers the group's id and the link's token.
 */
async function groupWithLink(
  request: Parameters<typeof signUpWithCode>[0],
  owner: string,
): Promise<{ groupId: string; token: string }> {
  const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
    headers,
    data: { email: owner, password },
  })
  expect(signedUp.ok(), await signedUp.text()).toBe(true)
  const groupId = uuidV7()
  const created = await request.post(`${apiBase}/api/groups`, {
    headers,
    data: { id: groupId, name: "Invited team" },
  })
  expect(created.status(), await created.text()).toBe(201)
  const invite = () =>
    request.post(`${apiBase}/api/groups/${groupId}/invitations`, {
      headers,
      data: {
        role: 1,
        expiresInDays: 7,
        maxUses: 1,
        email: null,
        sendEmail: false,
        acceptSeatPrice: true,
      },
    })
  let invited = await invite()
  // A catalog whose free plan holds the owner alone: put the group on the paid plan.
  if (invited.status() === 402) {
    const upgraded = await request.post(
      `${apiBase}${BILLING_WEBHOOK_PATH}`,
      await proWebhook(groupId),
    )
    expect(upgraded.status(), await upgraded.text()).toBe(200)
    invited = await invite()
  }
  expect(invited.status(), await invited.text()).toBe(201)
  return { groupId, token: ((await invited.json()) as { token: string }).token }
}
// Temporary: CI measurement, reverted by the next commit.
