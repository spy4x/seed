/**
 * The invitation page (`/groups/:groupId/invitations/new`) drawn on the server by the real view over
 * the real stores: which group's plan it follows, where a refusal shows, and what a person who may
 * not invite, or is not in the group, sees instead of the form. In a browser DOM (happy-dom): what
 * opening and leaving the page reads and forgets.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render as draw } from "preact"
import { act } from "preact/test-utils"
import { renderToString } from "preact-render-to-string"
import { Router } from "wouter-preact"
import {
  BillingPeriod,
  entitlementsOf,
  FREE_PLAN_ID,
  type GroupBilling,
  type Plan,
  PRO_PLAN_ID,
  toGroupBilling,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import type { User } from "@domain/identity"
import appEn from "@i18n/app/en.ts"
import {
  TEST_FREE_PLAN,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { createInvitationsStore, invitationsStore } from "../state/invitations.ts"
import { demoMode, demoSignUpUrl } from "../state/demo.ts"
import { sessionState } from "../state/session.ts"
import { InvitationNewView } from "./InvitationNewView.tsx"
import { configureSelling } from "../native-app.ts"

const known = {
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001",
  name: "Secret Team",
  role: GroupRole.ADMIN,
  authorizationRevision: "1",
  changeSequence: "1",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
const strangerId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111999"
const memberCap = entitlementsOf(FREE_PLAN_ID, true).limits.maxMembers!

/** The page on the server for `groupId`: the router needs a path, because there is no `location`. */
const render = (groupId: string, plans?: readonly Plan[]) =>
  renderToString(
    <Router ssrPath={`/groups/${groupId}/invitations/new`}>
      <InvitationNewView groupId={groupId} plans={plans} />
    </Router>,
  )

/** The page for the group `known`, held with `role`. */
const renderInvite = (role = GroupRole.ADMIN, plans?: readonly Plan[]) => {
  groupsStore.groups.value = [{ ...known, role }]
  return render(known.id, plans)
}

describe("InvitationNewView", () => {
  afterEach(() => {
    groupsStore.reset()
    billingStore.reset()
    invitationsStore.reset()
    configureSelling()
  })

  it("is a page titled New invitation for the group, with a form that creates the invitation", () => {
    const html = renderInvite()

    expect(html).toContain("New invitation")
    expect(html).toContain("Secret Team")
    expect(html).toContain("Create invitation")
    expect(html).toContain(`href="/groups/${known.id}/members"`)
    expect(html).not.toContain("<dialog")
  })

  it("refuses a guest at once with the reason and Keep your account, and draws no form", () => {
    sessionState.value = {
      ...sessionState.value,
      user: { id: 7, guestSince: new Date("2026-10-21T00:00:00.000Z") } as User,
    }
    try {
      const html = renderInvite()
      expect(html).toContain("Inviting needs a sign-in method")
      expect(html).toContain(`href="/keep"`)
      expect(html).not.toContain("invitation-form")
      demoMode.value = true
      demoSignUpUrl.value = "https://app.example.com/sign-up"
      expect(renderInvite()).toContain(`href="https://app.example.com/sign-up"`)
    } finally {
      demoMode.value = false
      demoSignUpUrl.value = null
      sessionState.value = { ...sessionState.value, user: null }
    }
  })

  it("says the group does not exist, and shows no other group, for a group the person is not in", () => {
    groupsStore.groups.value = [known]
    groupsStore.loading.value = false

    const html = render(strangerId)

    expect(html).toContain("This group does not exist.")
    expect(html).not.toContain("Secret Team")
    expect(html).not.toContain("invitation-form")
  })

  it("tells an editor that only an admin or the owner can invite, and draws no form", () => {
    const html = renderInvite(GroupRole.EDITOR)

    expect(html).toContain("Only admins and the owner can invite people.")
    expect(html).not.toContain("invitation-form")
  })

  it("shows the new link once in place of the form, titled Copy your invitation link", () => {
    invitationsStore.created.value = {
      link: "http://app.localhost/invite/shown-once",
      mailAsked: false,
      mailSent: false,
    }

    const html = renderInvite()

    expect(html).toContain("Copy your invitation link")
    expect(html).toContain("http://app.localhost/invite/shown-once")
    expect(html).not.toContain("invitation-form")
    expect(html).not.toContain("page-back")
  })

  it("warns before typing only for this group's known count at or above its member limit", () => {
    const billing = toGroupBilling(null, GroupRole.OWNER, true, false, new Date(0), 0, memberCap)
    const notice = 'data-e2e="plan-refusal"'
    expect(renderInvite(GroupRole.OWNER)).not.toContain(notice)
    billingStore.current.value = { groupId: known.id, billing }
    const full = renderInvite(GroupRole.OWNER)
    expect(full).toContain(notice)
    expect(full.indexOf(notice)).toBeLessThan(full.indexOf('data-e2e="invitation-role"'))
    expect(full).toContain(`/groups/${known.id}/billing`)
    billingStore.current.value = { groupId: strangerId, billing }
    expect(renderInvite(GroupRole.OWNER)).not.toContain(notice)
    for (
      const change of [
        { membersUsed: memberCap - 1 },
        { membersUsed: null },
        { enabled: false },
        { planId: PRO_PLAN_ID },
      ]
    ) {
      billingStore.current.value = { groupId: known.id, billing: { ...billing, ...change } }
      expect(renderInvite(GroupRole.OWNER)).not.toContain(notice)
    }
    billingStore.current.value = {
      groupId: known.id,
      billing: { ...billing, membersUsed: memberCap + 1 },
    }
    expect(renderInvite(GroupRole.OWNER)).toContain(notice)
  })

  it("offers invitations for viewers only while the group's plan lacks roles, and every role until the plan is read", () => {
    groupsStore.groups.value = [known]
    const plan = (planId: string): GroupBilling => ({
      enabled: true,
      planId,
      ownerPlanId: null,
      status: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      canManage: false,
      subscribed: false,
      hasCustomer: false,
      trialEnd: null,
      notice: null,
      owned: false,
      seatPrice: null,
      founding: false,
      foundingOffer: null,
      period: null,
      gift: null,
      referralCode: null,
      products: [],
      purchases: [],
      notesUsed: null,
      membersUsed: null,
    })
    const hint = appEn["GroupInvitations.viewersOnly"]

    expect(renderInvite()).not.toContain(hint)
    billingStore.current.value = { groupId: known.id, billing: plan(FREE_PLAN_ID) }
    expect(renderInvite()).toContain(hint)
    billingStore.current.value = { groupId: strangerId, billing: plan(FREE_PLAN_ID) }
    expect(renderInvite()).not.toContain(hint)
    billingStore.current.value = { groupId: known.id, billing: plan(PRO_PLAN_ID) }
    expect(renderInvite()).not.toContain(hint)
  })

  it("offers roles and uses member limits from the owner's lifting personal plan", () => {
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxMembers: 10 }),
      },
    }
    const catalog = [TEST_FREE_PLAN, TEST_PRO_PLAN, ownerPlan]
    const hint = appEn["GroupInvitations.viewersOnly"]
    const notice = 'data-e2e="plan-refusal"'
    const base = toGroupBilling(null, GroupRole.OWNER, true, false, new Date(0), 0, 3)

    billingStore.current.value = { groupId: known.id, billing: base }
    const unlifted = renderInvite(GroupRole.OWNER, catalog)
    expect(unlifted).toContain(hint)
    expect(unlifted).toContain(notice)

    billingStore.current.value = {
      groupId: known.id,
      billing: { ...base, ownerPlanId: ownerPlan.id },
    }
    const lifted = renderInvite(GroupRole.OWNER, catalog)
    expect(lifted).not.toContain(hint)
    expect(lifted).not.toContain(notice)
    expect(lifted).toContain(`value="${GroupRole.EDITOR}">Editor</option>`)
    expect(lifted).toContain(`value="${GroupRole.ADMIN}">Admin</option>`)

    billingStore.current.value = {
      groupId: known.id,
      billing: { ...base, ownerPlanId: ownerPlan.id, membersUsed: 10 },
    }
    const liftedFull = renderInvite(GroupRole.OWNER, catalog)
    expect(liftedFull).not.toContain(hint)
    expect(liftedFull).toContain(notice)
    expect(liftedFull).toContain("10 members")
  })

  it("shows a create refused for the price at the price box, and any other refusal under the form", () => {
    groupsStore.groups.value = [{ ...known, role: GroupRole.OWNER }]
    billingStore.current.value = {
      groupId: known.id,
      billing: {
        enabled: true,
        planId: PRO_PLAN_ID,
        ownerPlanId: null,
        status: 2,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelAt: null,
        canManage: true,
        subscribed: true,
        hasCustomer: true,
        trialEnd: null,
        notice: null,
        owned: false,
        seatPrice: { seats: 2, amount: 900, currency: "EUR", period: BillingPeriod.Monthly },
        founding: false,
        foundingOffer: null,
        period: BillingPeriod.Monthly,
        gift: null,
        referralCode: null,
        products: [],
        purchases: [],
        notesUsed: null,
        membersUsed: null,
      },
    }
    const box = (html: string) => html.match(/<input[^>]*name="acceptSeatPrice"[^>]*>/)?.[0] ?? ""

    invitationsStore.createError.value = {
      message: "Confirm the higher price",
      code: "SEAT_PRICE_NOT_ACCEPTED",
      plan: null,
    }
    const refused = renderInvite(GroupRole.OWNER)
    expect(refused).toContain(`id="invitation-seat-price-error"`)
    expect(box(refused)).toContain("invitation-seat-price-error")
    expect(refused.match(/Confirm the higher price/g)).toHaveLength(1)

    invitationsStore.createError.value = {
      message: "That address is not valid",
      code: "INVALID_REQUEST",
      plan: null,
    }
    const other = renderInvite(GroupRole.OWNER)
    expect(other).toContain("That address is not valid")
    expect(other).not.toContain(`id="invitation-seat-price-error"`)
  })

  it("shows an unreachable server, a lost role and a rate limit under the form, not at the address", () => {
    const email = (html: string) => html.match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? ""
    const refusals = [
      { message: { key: "GroupInvitations.unreachable" }, code: null },
      { message: "Your role no longer lets you invite", code: "ROLE_INSUFFICIENT" },
      { message: "Too many requests, wait a minute", code: "RATE_LIMITED" },
    ]
    for (const { message, code } of refusals) {
      invitationsStore.createError.value = { message, code, plan: null, atEmail: false }
      const html = renderInvite(GroupRole.OWNER)
      const under = html.indexOf(`data-e2e="invitation-error"`)
      expect(under).toBeGreaterThan(html.indexOf(`name="email"`))
      expect(html.slice(under, html.indexOf(`data-e2e="invitation-create"`))).toContain(
        typeof message === "string" ? message : appEn["GroupInvitations.unreachable"],
      )
      expect(email(html)).not.toContain("aria-invalid")
    }
  })

  it("shows a refusal the API ties to the email field at the address", () => {
    invitationsStore.createError.value = {
      message: "The e-mail address is invalid",
      code: "INVALID_REQUEST",
      plan: null,
      atEmail: true,
    }
    const html = renderInvite(GroupRole.OWNER)
    expect(html.match(/<input[^>]*name="email"[^>]*>/)?.[0]).toContain("aria-invalid")
    expect(html.match(/The e-mail address is invalid/g)).toHaveLength(1)
    expect(html).not.toContain(`data-e2e="invitation-error"`)
  })

  it("shows a refusal for the creator's unverified address above the buttons with a way to the profile, not at the invitee's address", () => {
    const message = "Verify your e-mail address in your profile before you invite anyone."
    invitationsStore.createError.value = { message, code: "ADDRESS_NOT_PROVEN", plan: null }

    const html = renderInvite(GroupRole.OWNER)
    const email = html.match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? ""
    const start = html.indexOf(`data-e2e="invitation-error"`)
    const notice = start < 0 ? "" : html.slice(start, html.indexOf(`data-e2e="invitation-create"`))

    expect(notice).toContain(message)
    expect(notice).toContain(`href="/profile/account?verify"`)
    expect(html.match(new RegExp(message, "g"))).toHaveLength(1)
    expect(email).not.toBe("")
    expect(email).not.toContain("aria-invalid")
    // The form stays, so the person can still fill it in and send it once the address is verified.
    expect(html).toContain(`data-e2e="invitation-create"`)
  })

  it("shows a refusal for the price under the form while the group's billing is not read", () => {
    groupsStore.groups.value = [{ ...known, role: GroupRole.OWNER }]
    billingStore.reset()
    invitationsStore.createError.value = {
      message: "Confirm the higher price",
      code: "SEAT_PRICE_NOT_ACCEPTED",
      plan: null,
    }

    const html = renderInvite(GroupRole.OWNER)

    expect(html).not.toContain(`name="acceptSeatPrice"`)
    expect(html).toContain("Confirm the higher price")
  })

  describe("inside the native apps, in a group billed per member", () => {
    const notInApp = appEn["SeatPriceConfirm.notInApp"]
    const email = (html: string) => html.match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? ""
    const refuse = () =>
      invitationsStore.createError.value = {
        message: "Confirm the higher price",
        code: "SEAT_PRICE_NOT_ACCEPTED",
        plan: null,
      }
    const perSeat = () => {
      groupsStore.groups.value = [{ ...known, role: GroupRole.OWNER }]
      billingStore.current.value = {
        groupId: known.id,
        billing: {
          enabled: true,
          planId: PRO_PLAN_ID,
          ownerPlanId: null,
          status: 2,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelAt: null,
          canManage: true,
          subscribed: true,
          hasCustomer: true,
          trialEnd: null,
          notice: null,
          owned: false,
          seatPrice: { seats: 2, amount: 900, currency: "EUR", period: BillingPeriod.Monthly },
          founding: false,
          foundingOffer: null,
          period: BillingPeriod.Monthly,
          gift: null,
          referralCode: null,
          products: [],
          purchases: [],
          notesUsed: null,
          membersUsed: null,
        },
      }
    }

    it("says up front, with no price, that the group takes no invitation in the app", () => {
      perSeat()
      configureSelling(false)
      const html = renderInvite(GroupRole.OWNER)

      expect(html).toContain(`data-e2e="invitation-seat-not-in-app"`)
      expect(html).toContain(notInApp)
      expect(html).not.toContain(`name="acceptSeatPrice"`)
      expect(html).not.toContain(`data-e2e="seat-price`)
      expect(html).not.toContain("€")
    })

    it("puts a refusal for the price on no field: the address is not invalid and shows no error", () => {
      perSeat()
      refuse()
      configureSelling(false)
      const html = renderInvite(GroupRole.OWNER)

      expect(email(html)).not.toBe("")
      expect(email(html)).not.toContain("aria-invalid")
      expect(html).not.toContain("Confirm the higher price")
      expect(html).toContain(notInApp)
    })

    it("puts a refusal for the price on no field while the group's billing is not read yet", () => {
      groupsStore.groups.value = [{ ...known, role: GroupRole.OWNER }]
      refuse()
      configureSelling(false)
      const html = renderInvite(GroupRole.OWNER)

      expect(email(html)).not.toContain("aria-invalid")
      expect(html).not.toContain("Confirm the higher price")
      expect(html).toContain(notInApp)
    })

    it("keeps the price confirmation, and no notice, on the website", () => {
      perSeat()
      refuse()
      const html = renderInvite(GroupRole.OWNER)

      expect(html).toContain(`name="acceptSeatPrice"`)
      expect(html).toContain(`id="invitation-seat-price-error"`)
      expect(html).not.toContain(`data-e2e="invitation-seat-not-in-app"`)
    })
  })
})

describe("InvitationNewView in the browser", () => {
  const window = new Window({ url: `http://app.localhost/groups/${known.id}/invitations/new` })
  const NAMES = ["document", "location", "history", "getComputedStyle", "FormData"] as const
  const own = Object.fromEntries(
    NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
  )
  const real = { open: invitationsStore.open, load: billingStore.load }
  /** What the page asked the stores to read: the group's invitations, and its plan. */
  let reads: string[] = []
  let root: HTMLElement | null = null

  beforeAll(() => {
    // Preact draws into `document`, the router reads `location` and `history`, and a dialog reads
    // the page's style.
    Object.assign(globalThis, {
      document: window.document,
      FormData: window.FormData,
      location: window.location,
      history: window.history,
      getComputedStyle: window.getComputedStyle.bind(window),
    })
    // The reads are recorded instead of sent, so the page never reaches a server.
    invitationsStore.open = (groupId: string) => {
      reads.push(`invitations ${groupId}`)
      return Promise.resolve()
    }
    billingStore.load = (groupId: string) => {
      reads.push(`plan ${groupId}`)
      return Promise.resolve()
    }
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    invitationsStore.open = real.open
    billingStore.load = real.load
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => draw(null, root!))
    root?.remove()
    root = null
    reads = []
    groupsStore.reset()
    billingStore.reset()
    invitationsStore.reset()
  })

  async function mount(beforeEffects?: () => Promise<void>): Promise<void> {
    groupsStore.groups.value = [known]
    root = window.document.createElement("div") as unknown as HTMLElement
    window.document.body.appendChild(root as never)
    await act(() => {
      draw(<InvitationNewView groupId={known.id} />, root!)
      return beforeEffects?.()
    })
  }

  it("creates a link for this group on the first click before passive effects run", async () => {
    const own = { ...invitationsStore }
    const posts: string[] = []
    const store = createInvitationsStore({
      fetch: (url, init) => {
        if (init?.method === "POST") {
          posts.push(url)
          return Promise.resolve(Response.json({ token: "first", mailSent: false }))
        }
        return Promise.resolve(Response.json({ invitations: [] }))
      },
    })
    Object.assign(invitationsStore, store)
    try {
      await mount(async () => {
        root!.querySelector<HTMLButtonElement>("[data-e2e=invitation-create]")!.click()
        // EnhancedForm calls onSubmit in a microtask, before the browser runs passive effects.
        await Promise.resolve()
      })
      expect(posts).toEqual([`/api/groups/${known.id}/invitations`])
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
      expect(root!.textContent).toContain("http://app.localhost/invite/first")
    } finally {
      await act(() => draw(null, root!))
      Object.assign(invitationsStore, own)
    }
  })

  it("keeps the draft and focus when the group fills, then focuses only the server refusal", async () => {
    await mount()
    const email = document.querySelector<HTMLInputElement>("[data-e2e=invitation-email]")!
    email.focus()
    await act(() => {
      invitationsStore.draft.value = { ...invitationsStore.draft.value, email: "ann@example.com" }
    })
    await act(() => {
      billingStore.current.value = {
        groupId: known.id,
        billing: toGroupBilling(null, GroupRole.ADMIN, true, false, new Date(0), 0, memberCap),
      }
    })
    const notice = "[data-e2e=plan-refusal]"
    expect(root!.querySelector(`[role=status] ${notice} [data-e2e=plan-refusal-ask-owner]`))
      .not.toBeNull()
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("invitation-email")
    expect(email.value).toBe("ann@example.com")
    const create = invitationsStore.create
    invitationsStore.create = () => {
      invitationsStore.createError.value = {
        code: "PLAN_LIMIT_REACHED",
        message: "Full.",
        plan: {
          code: "PLAN_LIMIT_REACHED",
          entitlement: "maxMembers",
          limit: 2,
          canUpgrade: false,
        },
      }
      return Promise.resolve(false)
    }
    try {
      await act(async () => {
        root!.querySelector<HTMLButtonElement>("[data-e2e=invitation-create]")!.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    } finally {
      invitationsStore.create = create
    }
    expect(root!.querySelectorAll(notice)).toHaveLength(1)
    expect(root!.querySelector(notice)!.textContent).toContain("2 members")
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("plan-refusal")
  })

  it(`asks before a shortcut or the palette leaves an unsaved invitation`, async () => {
    await mount()
    await act(() => {
      invitationsStore.draft.value = { ...invitationsStore.draft.value, email: `ann@example.com` }
    })
    const visits: string[] = []
    const leave = () => act(() => leaveGuard.navigate(() => visits.push(`/profile`)))
    await leave()
    expect(visits).toEqual([])

    await act(() =>
      document.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-cancel]`)!.click()
    )
    expect(visits).toEqual([])
    expect(invitationsStore.draft.value.email).toBe(`ann@example.com`)

    await leave()
    await act(() =>
      document.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-confirm]`)!.click()
    )
    expect(visits).toEqual([`/profile`])
  })

  it("forgets the new link and the form when the page is left, so the link is shown once", async () => {
    await mount()
    await act(() => {
      invitationsStore.draft.value = { ...invitationsStore.draft.value, email: "ann@example.com" }
      invitationsStore.created.value = {
        link: "http://app.localhost/invite/shown-once",
        mailAsked: false,
        mailSent: false,
      }
    })
    expect(root!.textContent).toContain("http://app.localhost/invite/shown-once")

    await act(() => draw(null, root!))

    expect(invitationsStore.created.value).toBe(null)
    expect(invitationsStore.draft.value.email).toBe("")
  })

  it("reads the group's plan when the page opens, and not again when the group's page read it", async () => {
    await mount()
    expect(reads).toEqual([`invitations ${known.id}`, `plan ${known.id}`])
    await act(() => draw(null, root!))
    root?.remove()
    reads = []

    billingStore.current.value = {
      groupId: known.id,
      billing: {
        enabled: true,
        planId: PRO_PLAN_ID,
        ownerPlanId: null,
        status: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelAt: null,
        canManage: true,
        subscribed: false,
        hasCustomer: false,
        trialEnd: null,
        notice: null,
        owned: false,
        seatPrice: null,
        founding: false,
        foundingOffer: null,
        period: null,
        gift: null,
        referralCode: null,
        products: [],
        purchases: [],
        notesUsed: null,
        membersUsed: null,
      },
    }
    await mount()

    expect(reads).toEqual([`invitations ${known.id}`])
  })

  it("moves focus to the app's notice, not the address, when the price refused a create inside the native apps", async () => {
    configureSelling(false)
    try {
      await mount()
      await act(() => {
        invitationsStore.createError.value = {
          message: "Confirm the higher price",
          code: "SEAT_PRICE_NOT_ACCEPTED",
          plan: null,
        }
      })

      const active = window.document.activeElement
      expect(active?.getAttribute("data-e2e")).toBe("invitation-seat-not-in-app")
    } finally {
      configureSelling()
    }
  })
})
