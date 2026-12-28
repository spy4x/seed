/** Product events after returning from checkout or keeping a guest account. */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { BillingStatus, type GroupBilling, PRO_PLAN_ID } from "@domain/billing"
import { FREE_PLAN_ID } from "@domain/billing"
import { configureAnalytics } from "../analytics.ts"
import { billingStore } from "../state/billing.ts"
import { GroupBillingView } from "./BillingViews.tsx"
import { KeepView } from "./GuestViews.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = ["document", "location", "history", "HTMLElement", "Element"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const realFetch = globalThis.fetch

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(
      NAMES.map((name) => [name, (window as unknown as Record<string, unknown>)[name]]),
    ),
  )
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const GROUP = "0199f1a2-0000-7000-8000-00000000e2e0"
const PRO: GroupBilling = {
  enabled: true,
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
  cancelAtPeriodEnd: false,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: true,
  hasCustomer: true,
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
}
const FREE: GroupBilling = { ...PRO, planId: FREE_PLAN_ID, status: null, subscribed: false }

let root: HTMLElement | null = null
const sentEvents: string[] = []
/** What the API answers for the group's billing; `trial` and anything else answers 404. */
let served: GroupBilling = FREE

beforeAll(() => {
  globalThis.fetch = (input) =>
    Promise.resolve(
      String(input).endsWith(`/billing`) || String(input).includes(`/billing?`)
        ? Response.json({ billing: served })
        : Response.json({ error: { code: `not_found`, message: `No.` } }, { status: 404 }),
    )
  configureAnalytics(
    { origin: "https://stats.example.com", websiteId: GROUP },
    ((_url: string, init?: RequestInit) => {
      sentEvents.push(JSON.parse(String(init?.body)).payload.name)
      return Promise.resolve(new Response("{}"))
    }) as unknown as typeof fetch,
  )
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  sentEvents.length = 0
  served = FREE
  billingStore.reset()
})

afterAll(() => {
  globalThis.fetch = realFetch
  configureAnalytics({})
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

/** Mount the view and record where it navigates after reading the query string. */
async function mount(path: string, view: VNode) {
  const { hook, history } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<Router hook={hook}>{view}</Router>, root!))
  await settle()
  return history
}

describe("the Billing tab after the provider's checkout", () => {
  const billing = () => (
    <GroupBillingView groupId={GROUP} groupName="Home" memberCount={1} ownerName={null} />
  )

  it("sends upgraded once, when the plan turns paid and the toast is shown", async () => {
    await mount(`/groups/${GROUP}/billing?checkout=done`, billing())
    expect(sentEvents).toEqual([])

    served = PRO
    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["upgraded"])

    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["upgraded"])
  })

  it("sends nothing on a plain visit to a paid group's tab", async () => {
    served = PRO
    await mount(`/groups/${GROUP}/billing`, billing())

    expect(sentEvents).toEqual([])
  })
})

describe("the keep page, back from a provider", () => {
  it("sends signed-up once when the provider kept the guest's account, and clears the notice", async () => {
    const history = await mount("/keep?oauth=kept", <KeepView />)

    expect(sentEvents).toEqual(["signed-up"])
    expect(history.at(-1)).toBe("/keep")
  })

  it("sends nothing when the provider refused", async () => {
    await mount("/keep?oauth=failed", <KeepView />)

    expect(sentEvents).toEqual([])
  })

  it("sends nothing when the e-mail path comes back, which sent signed-up with its code", async () => {
    await mount("/keep?kept=email", <KeepView />)

    expect(sentEvents).toEqual([])
  })
})
