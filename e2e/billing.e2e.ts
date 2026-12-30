import { devices, type Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import {
  BILLING_WEBHOOK_PATH,
  purchaseEvent,
  stripeSignature,
  subscriptionEvent,
} from "./fixtures/billing.ts"
import { createGroup, openGroupTab } from "./fixtures/groups.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { ANDROID_APP_MARKER, IOS_APP_MARKER } from "../apps/spa/src/native-app.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }

/**
 * The trial a new person gets, in days: the longest trial of any plan in the catalog the stack
 * runs, 0 when no plan has one. Read from the API, so a product that changes its plans keeps
 * these specs.
 */
async function trialDays(page: Page): Promise<number> {
  const response = await page.request.get(`${apiBase}/api/billing/trial`)
  expect(response.status(), await response.text()).toBe(200)
  const { trial } = await response.json()
  expect(trial.enabled).toBe(true)
  return trial.days
}

// These specs check out from the free plan, so their sign-ups and groups keep it.
test.describe("group billing", () => {
  test("the owner checks out a group's paid plan, with the catalog's trial, and the page shows it once the signed webhook arrives", async ({ page, request }) => {
    const email = "e2e_billing_owner@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      }, { keepFree: true })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Groups" }).click()
      await createGroup(page, "Club", { keepFree: true })
      const groupId = new URL(page.url()).pathname.replace("/groups/", "")
      await openGroupTab(page, "Billing")
      const plan = page.locator("[data-e2e=billing-plan]")
      await expect(plan).toHaveAttribute("data-plan", "free")
      const days = await trialDays(page)

      // The development provider's checkout is no page of its own: it sends the browser straight
      // back to the checkout's success URL, the Billing tab, as Stripe does once paid.
      const checkout = page.locator("[data-e2e=billing-checkout]")
      if (days > 0) {
        await expect(checkout).toHaveAccessibleName(`Start ${days}-day free trial (opens Stripe)`)
      }
      await checkout.click()
      // The tab drops the success URL's query, so a reload does not say it again.
      await expect(page).toHaveURL(`/groups/${groupId}/billing`)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
      await expect(plan).toHaveAttribute("data-plan", "free")
      await expect(page.locator("[data-e2e=billing-confirming]")).toBeVisible()
      // While Stripe confirms, a second checkout could be paid twice: none is offered.
      await expect(page.locator("[data-e2e=billing-checkout]")).toHaveCount(0)

      const body = subscriptionEvent({
        reference: groupId,
        status: days > 0 ? "trialing" : "active",
      })
      const delivered = await request.post(`${apiBase}${BILLING_WEBHOOK_PATH}`, {
        headers: {
          "content-type": "application/json",
          "stripe-signature": await stripeSignature(body),
        },
        data: body,
      })
      expect(delivered.status(), await delivered.text()).toBe(200)

      // No reload: the plan change reaches the open page through the group's change hint.
      await expect(plan).toHaveAttribute("data-plan", "pro")
      await expect(page.locator("[data-e2e=billing-upgraded]"))
        .toContainText(days > 0 ? new RegExp(`Your ${days}-day .+ trial has started`) : "You’re on")
      await expect(page.getByRole("button", { name: "Change card (opens Stripe)" })).toBeVisible()

      const replayed = await request.post(`${apiBase}${BILLING_WEBHOOK_PATH}`, {
        headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=00" },
        data: body,
      })
      expect(replayed.status()).toBe(400)
    } finally {
      await cleanup({ soft: true })
    }
  })

  test("an open Billing tab shows a gift's local cutoff and returns to free when revoked", async ({ request, browser }) => {
    test.setTimeout(120_000)
    const email = "e2e_billing_gifted@example.com"
    const operator = "e2e_billing_gift_operator@example.com"
    const password = "Passw0rd!"
    const cleanup = async () => {
      for (const login of [email, operator]) {
        const response = await request.post(`${apiBase}/api/test/cleanup-user`, { data: { login } })
        expect.soft(response.status(), await response.text()).toBe(200)
      }
    }
    const recipient = await browser.newContext({
      baseURL: apiBase,
      locale: `en-GB`,
      timezoneId: `Asia/Bangkok`,
    })
    const admin = await browser.newContext({ baseURL: "http://admin.localhost" })
    await cleanup()
    try {
      for (const [login, keepFree] of [[email, true], [operator, false]] as const) {
        const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
          headers,
          data: { email: login, password },
        }, { keepFree })
        expect(signUp.ok(), await signUp.text()).toBe(true)
      }
      const promoted = await request.post(`${apiBase}/api/test/set-role`, {
        data: { login: operator, role: 3 }, // A supervisor: the least role that gives a plan.
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      const page = await recipient.newPage()
      await signIn(page, email, password)
      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Groups" }).click()
      await createGroup(page, "Family", { keepFree: true })
      const groupId = new URL(page.url()).pathname.replace("/groups/", "")

      // The operator's request goes from the admin page: the browser resolves `admin.localhost`.
      const ops = await admin.newPage()
      await ops.goto("/sign-in")
      await ops.locator("[data-e2e=auth-form-login]").fill(operator)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
      const post = (path: string, body: Record<string, unknown>) =>
        ops.evaluate(
          async ([url, data]) => {
            const response = await fetch(url, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(data),
            })
            return `${response.status} ${await response.text()}`
          },
          [`/api/admin/billing/${groupId}/${path}`, { idempotencyKey: uuidV7(), ...body }] as const,
        )
      await openGroupTab(page, "Billing")
      const plan = page.locator("[data-e2e=billing-plan]")
      await expect(plan).toHaveAttribute("data-state", "free")
      const year = new Date().getUTCFullYear() + 1
      const endsAt = `${year}-01-14T17:00:00.000Z`
      expect(await post("gift", { planId: "pro", reason: "Family", endsAt })).toMatch(/^200 /)

      await expect(plan).toHaveAttribute("data-state", "gift")
      await expect(page.locator("[data-e2e=billing-plan-name]")).toHaveText(`Pro`)
      await expect(page.locator("[data-e2e=billing-gift]")).toHaveText(
        `This plan is a gift until 15 January ${year} at 00:00.`,
      )
      await expect(page.locator("[data-e2e=billing-checkout]")).toHaveCount(0)

      expect(await post("end-gift", {})).toMatch(/^200 /)
      await expect(plan).toHaveAttribute("data-state", "free")
      await expect(page.locator("[data-e2e=billing-gift]")).toHaveCount(0)
      await expect(page.locator("[data-e2e=billing-checkout]")).toBeVisible()
    } finally {
      await recipient.close()
      await admin.close()
      await cleanup()
    }
  })

  test("the owner buys a product once and sees it once the signed webhook arrives, a member sees it without a way to buy, and the admin app lists it", async ({ page, request, browser }) => {
    test.setTimeout(120_000)
    const email = "e2e_billing_buyer@example.com"
    const memberEmail = "e2e_billing_buyer_member@example.com"
    const operator = "e2e_billing_buyer_operator@example.com"
    const password = "Passw0rd!"
    const cleanup = async () => {
      for (const login of [email, memberEmail, operator]) {
        const response = await request.post(`${apiBase}/api/test/cleanup-user`, { data: { login } })
        expect.soft(response.status(), await response.text()).toBe(200)
      }
    }
    const theirs = await browser.newContext({ baseURL: apiBase })
    const admin = await browser.newContext({ baseURL: "http://admin.localhost" })
    await cleanup()
    try {
      for (
        const [login, keepFree] of [[email, true], [memberEmail, true], [operator, false]] as const
      ) {
        const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
          headers,
          data: { email: login, password },
        }, { keepFree })
        expect(signUp.ok(), await signUp.text()).toBe(true)
      }
      await signIn(page, email, password)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")
      await page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Groups" }).click()
      await createGroup(page, "Beekeepers", { keepFree: true })
      const groupId = new URL(page.url()).pathname.replace("/groups/", "")
      const added = await request.post(`${apiBase}/api/test/add-member`, {
        data: { login: memberEmail, groupId, role: 2 },
      })
      expect(added.ok(), await added.text()).toBe(true)

      await openGroupTab(page, "Billing")
      const rows = page.locator("[data-e2e=purchase]")
      const waiting = page.locator("[data-e2e=purchase-confirming]")
      await page.getByRole("button", { name: /^Buy .?Credit pack.? \(opens Stripe\)$/ }).click()
      // The development provider sends the browser straight back, as if paid. A reload keeps the
      // waiting line: the address says what it waits for.
      await expect(waiting).toBeFocused()
      await gotoApp(page, page.url(), waiting, () => page.reload())
      await expect(waiting).toBeFocused()
      const purchases = "[data-e2e=group-purchases]"
      const scan = () => new AxeBuilder({ page }).include(purchases).analyze()
      expect((await scan()).violations).toEqual([])
      await expect(rows).toHaveCount(0)
      await expect(page.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      // The same return in a second tab, where the owner has moved on.
      const other = await page.context().newPage()
      const guidance = other.locator("[data-e2e=purchase-confirming]")
      await gotoApp(other, page.url(), guidance)
      await expect(guidance).toBeFocused()
      await other.keyboard.press("Tab")
      const buy = other.locator("[data-e2e=purchase-buy]")
      await expect(buy).toBeFocused()
      await expect(other.locator("[data-e2e=shell-ws-status]")).toHaveText("Online")

      const body = purchaseEvent({ reference: groupId, quantity: 3 })
      const delivered = await request.post(`${apiBase}${BILLING_WEBHOOK_PATH}`, {
        headers: {
          "content-type": "application/json",
          "stripe-signature": await stripeSignature(body),
        },
        data: body,
      })
      expect(delivered.status(), await delivered.text()).toBe(200)

      // No reload: the purchase reaches the open page through the group's change hint.
      await expect(rows).toHaveCount(1)
      await expect(rows).toContainText("€15.00")
      const toast = page.locator("[data-e2e=purchase-confirmed]")
      await expect(toast).toContainText("Beekeepers")
      await expect(waiting).toHaveCount(0)
      await expect(page).toHaveURL(`/groups/${groupId}/billing`)
      expect(await page.locator(`${purchases} :focus`).count()).toBe(1)
      expect(await toast.count()).toBe(1)
      await expect(toast).toHaveRole("status")
      expect(await page.locator(purchases).getByRole("status").count()).toBe(0)
      expect((await scan()).violations).toEqual([])
      await expect(other.locator("[data-e2e=purchase]")).toHaveCount(1)
      expect(await buy.evaluate((button) => button === document.activeElement)).toBe(true)
      await other.close()

      const member = await theirs.newPage()
      await signIn(member, memberEmail, password)
      await member.goto(`/groups/${groupId}/billing`)
      await expect(member.locator("[data-e2e=purchase]")).toContainText("€15.00")
      await expect(member.locator("[data-e2e=group-purchases]")).toContainText(
        "Only the group's owner can buy.",
      )
      await expect(member.locator("[data-e2e=purchase-buy]")).toHaveCount(0)

      const promoted = await request.post(`${apiBase}/api/test/set-role`, {
        data: { login: operator, role: 3 },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)
      const ops = await admin.newPage()
      await ops.goto("/sign-in")
      await ops.locator("[data-e2e=auth-form-login]").fill(operator)
      await ops.locator("[data-e2e=auth-form-password]").fill(password)
      await ops.locator("[data-e2e=auth-form-submit]").click()
      await expect(ops.locator("[data-e2e=admin-dashboard-title]")).toBeVisible()
      // The group has no subscription, so its page in Groups lists the purchase.
      await ops.goto(`/groups/${groupId}`)
      await expect(ops.locator("[data-e2e=admin-purchases]")).toContainText("€15.00")

      await page.setViewportSize({ width: 390, height: 844 })
      await page.addInitScript(() => localStorage.setItem("language", "ar"))
      await page.reload()
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
      await expect(rows).toHaveCount(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
    } finally {
      await theirs.close()
      await admin.close()
      await cleanup()
    }
  })

  test("the create-group page offers the person's trial until a group's checkout takes it, and none when no plan has one", async ({ page, request }) => {
    const email = "e2e_billing_trial@example.com"
    const password = "Passw0rd!"
    const cleanup = async ({ soft = false } = {}) => {
      const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
    }

    await cleanup()
    try {
      const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      }, { keepFree: true })
      expect(signUp.ok()).toBe(true)
      await signIn(page, email, password)
      const groups = page.getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Groups" })
      const trial = page.locator("[data-e2e=group-trial]")

      const days = await trialDays(page)
      await groups.click()
      await page.locator("[data-e2e=group-new]").click()
      if (days === 0) {
        await expect(page.locator("[data-e2e=group-name]")).toBeVisible()
        await expect(trial).toHaveCount(0)
        return
      }
      await expect(trial).toContainText(`Your ${days}-day free trial goes to`)
      await page.locator("[data-e2e=group-name]").fill("First")
      await page.locator("[data-e2e=group-create]").click()
      await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/)
      const groupId = new URL(page.url()).pathname.replace("/groups/", "")

      await openGroupTab(page, "Billing")
      await page.getByRole("button", { name: `Start ${days}-day free trial (opens Stripe)` })
        .click()
      // The tab is on this address before the checkout too: wait for the return to land.
      await expect(page.locator("[data-e2e=billing-confirming]")).toBeVisible()
      await expect(page).toHaveURL(`/groups/${groupId}/billing`)

      await groups.click()
      await page.locator("[data-e2e=group-new]").click()
      await expect(trial).toContainText("You've already used your free trial")
    } finally {
      await cleanup({ soft: true })
    }
  })
})

// Each native app's webview appends its marker to its user agent (docs/ios.md, docs/android.md).
for (const [app, marker] of [[`iOS`, IOS_APP_MARKER], [`Android`, ANDROID_APP_MARKER]]) {
  test.describe(`group billing inside the ${app} app`, () => {
    test.use({ userAgent: `${devices["Desktop Chrome"].userAgent} ${marker}` })

    test("the owner's group page has no Billing tab, and its address opens the General tab", async ({ page, request }) => {
      const email = `e2e_billing_${app.toLowerCase()}@example.com`
      const password = "Passw0rd!"
      const cleanup = async ({ soft = false } = {}) => {
        const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
          data: { login: email },
        })
        ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
      }

      await cleanup()
      try {
        const signUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
          headers,
          data: { email, password },
        }, { keepFree: true })
        expect(signUp.ok()).toBe(true)
        await signIn(page, email, password)
        await page.getByRole("navigation", { name: "Main navigation" })
          .getByRole("link", { name: "Groups" }).click()
        await createGroup(page, "Club", { keepFree: true })
        const groupId = new URL(page.url()).pathname.replace("/groups/", "")

        await expect(page.getByRole("tab", { name: "Members", exact: true })).toBeVisible()
        await expect(page.getByRole("tab", { name: "Billing", exact: true })).toHaveCount(0)

        await page.goto(`/groups/${groupId}/billing`)
        await expect(page).toHaveURL(`/groups/${groupId}`)
        await expect(page.getByRole("tab", { name: "General", exact: true }))
          .toHaveAttribute("aria-selected", "true")
        await expect(page.locator("[data-e2e=billing-plan]")).toHaveCount(0)
      } finally {
        await cleanup({ soft: true })
      }
    })
  })
}
