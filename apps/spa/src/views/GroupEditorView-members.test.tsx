/**
 * The group page's member count against the plan's cap: the real view over the real stores in a
 * browser DOM (happy-dom), with a stubbed `fetch` that counts the billing reads.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { type GroupBilling, type Plan, PRO_PLAN_ID, toGroupBilling } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { GroupTab } from "@ui/groups/group-editor-screen.tsx"
import {
  TEST_FREE_PLAN,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { invitationsStore } from "../state/invitations.ts"
import { membersHttp, membersStore } from "../state/members.ts"
import { GroupEditorView } from "./GroupEditorView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  window: globalThis.window,
  location: globalThis.location,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  fetch: globalThis.fetch,
}
const removeMember = membersHttp.removeMember
const leaveGroup = membersHttp.leave

const groupId = "019a0000-0000-7000-8000-000000000001"
const known = {
  id: groupId,
  name: "Team",
  role: GroupRole.OWNER,
  authorizationRevision: "1",
  changeSequence: "1",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
const pro: GroupBilling = {
  ...toGroupBilling(null, GroupRole.OWNER, true, false, new Date(0), 0, 50),
  planId: PRO_PLAN_ID,
}
const member = (userId: number, role: GroupRole) => ({
  userId,
  name: `Member ${userId}`,
  email: `member${userId}@example.com`,
  role,
  joinedAt: "2026-01-01T00:00:00.000Z",
  isYou: userId === 1,
})

/** What the billing read answers, or `null` for a refusal; and how often it was asked. */
let plan: GroupBilling | null = pro
let billingReads = 0

function answer(input: string | URL | Request): Promise<Response> {
  const path =
    new URL(input instanceof Request ? input.url : input, "http://app.localhost").pathname
  if (path === `/api/groups/${groupId}/billing`) {
    billingReads++
    return Promise.resolve(
      plan ? Response.json({ billing: plan }) : Response.json({ error: "no" }, { status: 500 }),
    )
  }
  if (path === `/api/groups/${groupId}/members`) {
    return Promise.resolve(Response.json({
      members: [member(1, GroupRole.OWNER), member(2, GroupRole.EDITOR)],
      memberCount: 50,
    }))
  }
  return Promise.resolve(Response.json({ invitations: [] }))
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    window,
    location: window.location,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    fetch: answer,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

beforeEach(() => {
  plan = pro
  billingReads = 0
  membersHttp.removeMember = () => Promise.resolve({ removed: true })
  groupsStore.groups.value = [known]
  groupsStore.loading.value = false
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  membersHttp.removeMember = removeMember
  membersHttp.leave = leaveGroup
  groupsStore.reset()
  membersStore.reset()
  billingStore.reset()
  invitationsStore.reset()
})

/** Lets the stubbed reads answer and the page draw them. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

const location = memoryLocation({ path: `/groups/${groupId}/members`, record: true })

/** Draws the group's page on `tab`, over what is drawn already. */
async function show(tab: GroupTab, plans?: readonly Plan[]): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() =>
    render(
      <Router hook={location.hook}>
        <GroupEditorView groupId={groupId} tab={tab} plans={plans} />
      </Router>,
      root!,
    )
  )
  await settle()
}

const find = (selector: string) => {
  const element = root!.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}
const countText = () => find("[data-e2e=group-member-count]").textContent

/** Removes the second member as a person does: the menu's item, then the dialog's button. */
async function removeSecondMember(): Promise<void> {
  await act(() => find(`[data-user-id="2"] [data-e2e=group-member-remove-open]`).click())
  const confirm = [...find("[data-e2e=group-member-remove-dialog]").querySelectorAll("button")]
    .find((button) => button.textContent?.trim() === "Remove member")!
  await act(() => confirm.click())
  await settle()
}

describe("GroupEditorView member limit", () => {
  it("counts a full group against its cap on the Members tab, linked to Billing", async () => {
    await show(GroupTab.MEMBERS)

    expect(countText()).toBe("50 of 50 members")
    const link = find("a[data-e2e=group-member-count]")
    expect(link.getAttribute("href")).toBe(`/groups/${groupId}/billing`)
    expect(link.getAttribute("aria-label")).toBe("50 of 50 members: open the Billing tab")
  })

  it("counts one less after a removal and reads the plan again", async () => {
    await show(GroupTab.MEMBERS)

    await removeSecondMember()

    expect(countText()).toBe("49 of 50 members")
    expect(billingReads).toBe(2)
  })

  it("keeps the count and does not read the plan again after a refused removal", async () => {
    membersHttp.removeMember = () => Promise.reject(new Error("refused"))
    await show(GroupTab.MEMBERS)

    await removeSecondMember()

    expect(countText()).toBe("50 of 50 members")
    expect(billingReads).toBe(1)
  })

  it("leaves another group's plan alone when its removal ends after that group opened", async () => {
    let finish = () => {}
    membersHttp.removeMember = () =>
      new Promise((resolve) => finish = () => resolve({ removed: true }))
    await show(GroupTab.MEMBERS)
    await removeSecondMember()

    await act(() => membersStore.open("019a0000-0000-7000-8000-000000000002"))
    finish()
    await settle()

    expect(billingReads).toBe(1)
  })

  it("reads the plan once on the Billing tab and shows the cap as text", async () => {
    await show(GroupTab.BILLING)

    expect(countText()).toBe("50 of 50 members")
    expect(root!.querySelector("a[data-e2e=group-member-count]")).toBe(null)
    expect(billingReads).toBe(1)
  })

  it("reads the plan again when the group changes, not when only the tab does", async () => {
    await show(GroupTab.MEMBERS)
    await show(GroupTab.GENERAL)
    await show(GroupTab.MEMBERS)
    expect(billingReads).toBe(1)

    await act(() => {
      groupsStore.groups.value = [{ ...known, changeSequence: "2" }]
    })
    await settle()
    expect(billingReads).toBe(2)
  })

  it("blocks Delete for a subscribed group from the Members tab", async () => {
    groupsStore.groups.value = [known, { ...known, id: "g-2" }]
    plan = { ...pro, subscribed: true }
    await show(GroupTab.MEMBERS)
    await act(() => find("[data-e2e=group-menu]").click())

    const item = find("[data-e2e=group-delete-open]")
    expect(item.matches(":disabled, [aria-disabled=true]")).toBe(true)
  })

  it("shows the count alone with billing off", async () => {
    plan = { ...pro, enabled: false }
    await show(GroupTab.MEMBERS)

    expect(countText()).toBe("50 members")
    expect(billingReads).toBe(1)
  })

  it("shows the count alone when the plan cannot be read", async () => {
    plan = null
    await show(GroupTab.MEMBERS)

    expect(countText()).toBe("50 members")
    expect(billingReads).toBe(1)
  })

  it("takes no cap from another group's plan", async () => {
    billingStore.current.value = { groupId: "019a0000-0000-7000-8000-000000000002", billing: pro }
    plan = null
    await show(GroupTab.MEMBERS)

    expect(countText()).toBe("50 members")
  })

  it("uses the owner's lifting personal plan for the member limit header", async () => {
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxMembers: 100 }),
      },
    }
    const catalog = [TEST_FREE_PLAN, TEST_PRO_PLAN, ownerPlan]
    plan = {
      ...toGroupBilling(null, GroupRole.OWNER, true, false, new Date(0), 0, 50),
      ownerPlanId: ownerPlan.id,
    }
    await show(GroupTab.MEMBERS, catalog)

    expect(countText()).toBe("50 of 100 members")
  })

  it("does not navigate away when leaving finishes after switching to another group", async () => {
    groupsStore.groups.value = [
      { ...known, role: GroupRole.EDITOR },
      { ...known, id: "019a0000-0000-7000-8000-000000000002", name: "Other" },
    ]
    let finish = () => {}
    membersHttp.leave = () => new Promise((resolve) => finish = () => resolve({ left: true }))
    await show(GroupTab.GENERAL)
    const before = location.history.length

    await act(() => find("[data-e2e=group-menu]").click())
    await act(() => find("[data-e2e=group-leave-open]").click())
    const confirm = [...find("[data-e2e=group-leave-dialog]").querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "Leave group")!
    await act(() => confirm.click())

    await act(() => membersStore.open("019a0000-0000-7000-8000-000000000002"))
    finish()
    await settle()

    expect(location.history.slice(before)).toEqual([])
  })

  it("does not navigate away when leaving finishes after unmounting the page", async () => {
    groupsStore.groups.value = [
      { ...known, role: GroupRole.EDITOR },
      { ...known, id: "019a0000-0000-7000-8000-000000000002", name: "Other" },
    ]
    let finish = () => {}
    membersHttp.leave = () => new Promise((resolve) => finish = () => resolve({ left: true }))
    await show(GroupTab.GENERAL)
    const before = location.history.length

    await act(() => find("[data-e2e=group-menu]").click())
    await act(() => find("[data-e2e=group-leave-open]").click())
    const confirm = [...find("[data-e2e=group-leave-dialog]").querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "Leave group")!
    await act(() => confirm.click())

    await act(() => render(null, root!))
    expect(membersStore.groupId.value).toBeNull()
    finish()
    await settle()

    expect(location.history.slice(before)).toEqual([])
  })
})
