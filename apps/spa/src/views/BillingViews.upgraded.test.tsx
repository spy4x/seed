/**
 * The Billing tab back from the provider's checkout, in a browser DOM (happy-dom): the upgraded
 * event is sent where the "You're on Pro" toast is shown, once, and not on a plain visit.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { BillingStatus, type GroupBilling, PRO_PLAN_ID } from "@domain/billing"
import { FREE_PLAN_ID } from "@domain/billing"
import { configureAnalytics } from "../analytics.ts"
import { billingStore } from "../state/billing.ts"
import { GroupBillingView } from "./BillingViews.tsx"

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
  canManage: true,
  subscribed: true,
  hasCustomer: true,
  seatPrice: null,
  period: null,
  gift: null,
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

async function mount(path: string, search: string): Promise<void> {
  const { hook } = memoryLocation({ path })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => {
    render(
      <Router hook={hook} searchHook={() => search}>
        <GroupBillingView groupId={GROUP} groupName="Home" memberCount={1} ownerName={null} />
      </Router>,
      root!,
    )
  })
  await settle()
}

describe("the Billing tab after the provider's checkout", () => {
  it("sends upgraded once, when the plan turns paid and the toast is shown", async () => {
    await mount(`/groups/${GROUP}/billing`, `checkout=done`)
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
    await mount(`/groups/${GROUP}/billing`, ``)

    expect(sentEvents).toEqual([])
  })
})
