/** The Billing tab on first read, on purchase and on return from Stripe. */
import "@preact/signals"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import {
  BillingPeriod,
  findPlan,
  FREE_PLAN_ID,
  type GroupBilling,
  type GroupPurchase,
  PRO_PLAN_ID,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { selectionStore } from "../state/selection.ts"
import { toasts } from "../state/toasts.ts"
import { billingAddress, GroupBillingView } from "./BillingViews.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = ["document", "location", "history", "HTMLElement", "Element"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const realFetch = globalThis.fetch

const GROUP = "0199f1a2-0000-7000-8000-00000000e2e0"
const PAGE = `/groups/${GROUP}/billing`
const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `America/Los_Angeles` })
const purchase = (n: number): GroupPurchase => ({
  id: `019b0000-0000-7000-8000-00000000000${n}`,
  productId: "credits",
  quantity: 1,
  amount: 500,
  currency: "eur",
  purchasedAt: "2026-12-24T10:00:00.000Z",
  refundedAt: null,
})
const OLD = purchase(1)
const NEW = purchase(2)
const PLAN = { ...purchase(3), productId: "plan_launch", grantsPlan: PRO_PLAN_ID }
const RETURN = `${PAGE}?purchase=done&for=plan&plan=pro&after=${OLD.id}`
const OWNER: GroupBilling = {
  enabled: true,
  planId: FREE_PLAN_ID,
  ownerPlanId: null,
  status: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: false,
  hasCustomer: false,
  seatPrice: null,
  founding: false,
  foundingOffer: null,
  period: null,
  gift: null,
  referralCode: null,
  products: [{ id: "credits", amount: 500, currency: "EUR" }],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}

let root: HTMLElement | null = null
let served: GroupBilling = OWNER
let offline = false
/** Set to keep Stripe's page from opening, so the pressed button stays busy. */
let opening: Promise<Response> | null = null

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(
      NAMES.map((name) => [name, (window as unknown as Record<string, unknown>)[name]]),
    ),
  )
  globalThis.fetch = (input) => {
    const url = String(input)
    if (offline && url.endsWith(`/billing`)) return Promise.reject(new TypeError(`Offline`))
    if ((url.endsWith(`/purchase`) || url.endsWith(`/checkout`)) && opening) return opening
    return Promise.resolve(
      url.endsWith(`/billing`)
        ? Response.json({ billing: served })
        : Response.json({ error: { code: `not_found`, message: `No.` } }, { status: 404 }),
    )
  }
})

afterAll(async () => {
  globalThis.fetch = realFetch
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

afterEach(async () => {
  await leave()
  groupsStore.groups.value = []
  served = OWNER
  offline = false
  opening = null
  billingStore.reset()
  selectionStore.groupId.value = null
  sessionStorage.removeItem(`billing-picker`)
  toasts.clear()
})

async function leave() {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

/** Opens the tab at `path`, and returns the addresses it went through, the last one current. */
async function visit(path: string): Promise<string[]> {
  const { hook, history } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        <FormatContext.Provider value={FORMAT}>
          <GroupBillingView groupId={GROUP} groupName="Home" memberCount={1} ownerName={null} />
        </FormatContext.Provider>
      </Router>,
      root!,
    )
  )
  await settle()
  return history
}

/** The provider's webhook reaches the open tab as a new read of the group's billing. */
async function arrives(...purchases: GroupPurchase[]) {
  served = { ...served, purchases }
  await act(() => billingStore.load(GROUP))
  await settle()
}

const waits = () => root!.querySelector("[data-e2e=purchase-confirming]") !== null
const historyToasts = () =>
  toasts.list.value.filter((toast) => toast.dataE2E === "purchase-confirmed").length

describe(`the picker after checkout`, () => {
  const link = () => root!.querySelector(`a[href^="/imports/new"]`)
  const paid = { ...OWNER, planId: PRO_PLAN_ID, subscribed: true }
  function remember(group: string, kind: string) {
    selectionStore.groupId.value = GROUP
    sessionStorage.setItem(
      `billing-picker`,
      new URLSearchParams({
        group,
        flow: `checkout`,
        plan: PRO_PLAN_ID,
        picker: `kind=${kind}&next=evil`,
      }).toString(),
    )
  }

  /** Follow the plan button through the real store, stopping at the provider navigation. */
  async function pay(button: HTMLElement) {
    opening = Promise.resolve(Response.json({ url: `https://checkout.stripe.com/c/pay/example` }))
    Object.assign(globalThis, { location: { assign() {} } })
    try {
      await act(() => button.click())
      await settle()
    } finally {
      Object.assign(globalThis, { location: window.location })
    }
    await leave()
    billingStore.reset()
  }

  it(`offers the picker only once the subscription arrives`, async () => {
    selectionStore.groupId.value = GROUP
    await visit(`${PAGE}?picker=kind%3Dnotes`)
    const checkout = root!.querySelector<HTMLElement>(`[data-e2e=billing-checkout]`)!
    await act(() => checkout.click())
    await settle()
    expect(sessionStorage.getItem(`billing-picker`)).toBeNull()
    await pay(checkout)
    await visit(`${PAGE}?checkout=done`)
    expect(link() === null).toBe(true)
    served = paid
    await arrives()
    expect(link()?.getAttribute(`href`)).toBe(`/imports/new?kind=notes`)
    expect(link()?.textContent).toContain(`Import notes`)
    expect(sessionStorage.getItem(`billing-picker`)).toBeNull()
    selectionStore.groupId.value = `other`
    await settle()
    expect(link() === null).toBe(true)
  })

  it(`offers the picker after a matching one-time plan grant`, async () => {
    selectionStore.groupId.value = GROUP
    served = {
      ...OWNER,
      products: [{ id: PLAN.productId, amount: 500, currency: `EUR`, grantsPlan: PRO_PLAN_ID }],
    }
    await visit(`${PAGE}?picker=kind%3Dnotes`)
    await pay(root!.querySelector<HTMLElement>(`[data-e2e=plan-offer-buy]`)!)
    served = { ...OWNER, planId: PRO_PLAN_ID, owned: true }
    await visit(RETURN)
    await arrives(NEW)
    expect(link() === null).toBe(true)
    await arrives(PLAN)
    expect(link()?.getAttribute(`href`)).toBe(`/imports/new?kind=notes`)
  })

  for (
    const [reason, path, group, kind, manager] of [
      [`ordinary billing`, PAGE, GROUP, `notes`, true],
      [`another group`, `${PAGE}?checkout=done`, `other`, `notes`, true],
      [`unknown kind`, `${PAGE}?checkout=done`, GROUP, `unknown`, true],
      [`lost permission`, `${PAGE}?checkout=done`, GROUP, `notes`, false],
    ] as const
  ) {
    it(`discards the picker for ${reason}`, async () => {
      remember(group, kind)
      served = { ...paid, canManage: manager }
      await visit(path)
      expect(link() === null).toBe(true)
      expect(sessionStorage.getItem(`billing-picker`)).toBeNull()
    })
  }
})

describe(`the Billing tab`, () => {
  it(`shows the offline message when the first billing read fails`, async () => {
    offline = true
    await visit(PAGE)

    expect(root!.textContent).toContain(`Can't reach the server. Try again.`)
  })

  it(`shows the local cutoff on grant and returns to free on revocation without reopening`, async () => {
    const group = {
      id: GROUP,
      name: `Home`,
      role: GroupRole.OWNER,
      authorizationRevision: `1`,
      changeSequence: `1`,
      updatedAt: `2026-10-02T00:00:00.000Z`,
    }
    groupsStore.groups.value = [group]
    await visit(PAGE)
    const state = () => root!.querySelector(`[data-e2e=billing-plan]`)?.getAttribute(`data-state`)
    expect(state()).toBe(`free`)

    served = {
      ...OWNER,
      planId: PRO_PLAN_ID,
      gift: { planId: PRO_PLAN_ID, endsAt: new Date(`2027-01-01T00:01:00Z`) },
    }
    await act(() => {
      groupsStore.groups.value = [{ ...group, changeSequence: `2` }]
    })
    await settle()
    expect(state()).toBe(`gift`)
    expect(root!.querySelector(`[data-e2e=billing-gift]`)!.textContent).toContain(
      `31 December 2026 at 16:01`,
    )

    served = OWNER
    await act(() => {
      groupsStore.groups.value = [{ ...group, changeSequence: `3` }]
    })
    await settle()
    expect(state()).toBe(`free`)
    expect(root!.querySelector(`[data-e2e=billing-gift]`)).toBeNull()
  })
})

describe("the Billing tab after a one-time purchase", () => {
  it("points to history without confirming payment when a forged marker matches an old purchase", async () => {
    served = { ...OWNER, purchases: [OLD] }

    const history = await visit(`${PAGE}?purchase=done&after=0`)

    expect([waits(), history.at(-1)]).toEqual([false, PAGE])
    expect(toasts.list.value.map(({ type, title, body }) => [type, title, body])).toEqual([
      ["info", "Purchase history", "Check the latest purchases for “\u2068Home\u2069”."],
    ])
  })

  it("waits across reloads until a newer purchase arrives, then points to history once", async () => {
    served = { ...OWNER, purchases: [OLD] }
    const address = `${PAGE}?purchase=done&after=${OLD.id}`
    const first = await visit(address)
    expect([waits(), historyToasts(), first.at(-1)]).toEqual([true, 0, address])

    await leave()
    billingStore.reset()
    const history = await visit(first.at(-1)!)
    expect([waits(), historyToasts()]).toEqual([true, 0])

    await arrives(NEW, OLD)
    expect([waits(), historyToasts(), history.at(-1)]).toEqual([false, 1, PAGE])
    await arrives(NEW, OLD)
    expect(historyToasts()).toBe(1)
  })

  it("points to history immediately if a newer purchase arrived before the owner returned", async () => {
    served = { ...OWNER, purchases: [NEW, OLD] }

    const history = await visit(`${PAGE}?purchase=done&after=${OLD.id}`)

    expect([waits(), historyToasts(), history.at(-1)]).toEqual([false, 1, PAGE])
  })

  it("takes any purchase for a group whose first one it is", async () => {
    await visit(`${PAGE}?purchase=done`)
    expect(waits()).toBe(true)

    await arrives(NEW)

    expect([waits(), historyToasts()]).toEqual([false, 1])
  })

  it("keeps waiting on a forged address that no purchase follows, and opens nothing from it", async () => {
    served = { ...OWNER, purchases: [OLD] }

    const history = await visit(`${PAGE}?purchase=done&after=zzz%3Cscript%3E`)

    expect([waits(), historyToasts(), history.length]).toEqual([true, 0, 1])
    expect(root!.innerHTML).not.toContain("script")
  })

  it("shows a member who follows the owner's address no wait and no toast", async () => {
    served = { ...OWNER, canManage: false, products: [], purchases: [OLD] }

    await visit(`${PAGE}?purchase=done`)
    expect([waits(), historyToasts()]).toEqual([false, 0])
  })

  it("says nothing on a plain visit, as after a payment that was not made", async () => {
    served = { ...OWNER, purchases: [NEW, OLD] }

    await visit(PAGE)

    expect([waits(), historyToasts()]).toEqual([false, 0])
  })

  it("waits for a plan bought once on the plan card, not among the other purchases", async () => {
    served = { ...OWNER, products: [] }

    await visit(`${PAGE}?purchase=done&for=plan`)

    expect(root!.querySelector("[data-e2e=billing-purchase-confirming]")).not.toBeNull()
    expect(root!.querySelector("[data-e2e=group-purchases]")).toBeNull()
  })

  it("keeps a Pro subscriber waiting when credits arrive before the plan purchase", async () => {
    served = { ...OWNER, planId: PRO_PLAN_ID, subscribed: true }
    const history = await visit(RETURN)
    await arrives(NEW)
    expect([historyToasts(), history.at(-1)]).toEqual([0, RETURN])
    await leave()
    billingStore.reset()
    const reloaded = await visit(RETURN)
    expect(root!.querySelector("[data-e2e=billing-purchase-confirming]")).not.toBeNull()

    served = { ...served, owned: true }
    await arrives(PLAN, NEW)
    await arrives(PLAN, NEW)

    expect(reloaded.at(-1)).toBe(PAGE)
    expect(toasts.list.value.map(({ type, title, body }) => [type, title, body])).toEqual([
      [
        "success",
        "Payment confirmed",
        `“\u2068Home\u2069” now has the ${findPlan(PRO_PLAN_ID)!.name} plan.`,
      ],
    ])
  })

  it("confirms once when the plan arrived before the return and keeps the yearly period", async () => {
    served = { ...OWNER, planId: PRO_PLAN_ID, owned: true, purchases: [PLAN] }
    const history = await visit(`${RETURN}&period=year`)
    expect(history.at(-1)).toBe(`${PAGE}?period=year`)
    expect(toasts.list.value.map(({ type }) => type)).toEqual(["success"])
  })

  it("waits for both a new unrefunded grant of the requested plan and effective ownership", async () => {
    served = { ...OWNER, planId: PRO_PLAN_ID, owned: true }
    const history = await visit(RETURN)
    await arrives({ ...PLAN, id: OLD.id }, { ...PLAN, refundedAt: PLAN.purchasedAt }, {
      ...NEW,
      grantsPlan: "business",
    })
    expect([historyToasts(), history.at(-1)]).toEqual([0, RETURN])
    served = { ...served, owned: false }
    await arrives(PLAN)
    expect([historyToasts(), history.at(-1)]).toEqual([0, RETURN])
    served = { ...served, owned: true, planId: "business" }
    await arrives(PLAN)
    expect([historyToasts(), history.at(-1)]).toEqual([0, RETURN])
  })

  it("points legacy plan returns to history even on a paid plan", async () => {
    served = { ...OWNER, planId: PRO_PLAN_ID, owned: true, purchases: [NEW] }
    await visit(`${PAGE}?purchase=done&for=plan`)
    expect(toasts.list.value.map(({ type }) => type)).toEqual(["info"])
  })

  it("marks only the pressed Buy button as busy, not the plan's", async () => {
    opening = new Promise(() => {})
    await visit(PAGE)
    const buy = root!.querySelector<HTMLButtonElement>("[data-e2e=purchase-buy]")!

    await act(() => buy.click())

    expect(buy.getAttribute("aria-busy")).toBe("true")
    const upgrade = root!.querySelector("[data-e2e=billing-checkout]")!
    expect(upgrade.getAttribute("aria-busy")).not.toBe("true")
  })
})

describe("billingAddress", () => {
  it(`retains the picker across period changes`, () => {
    expect(billingAddress(GROUP, BillingPeriod.Yearly, `picker=kind%3Dnotes`)).toBe(
      `${PAGE}?picker=kind%3Dnotes&period=year`,
    )
  })
  it("keeps the wait for a purchase while the owner picks a billing period", () => {
    const waiting = `purchase=done&for=plan&plan=pro&after=${OLD.id}`
    expect(billingAddress(GROUP, BillingPeriod.Yearly, waiting)).toBe(
      `${PAGE}?${waiting}&period=year`,
    )
    expect(billingAddress(GROUP, BillingPeriod.Monthly, `${waiting}&period=year`)).toBe(
      `${PAGE}?${waiting}`,
    )
  })

  it("drops everything else of the address", () => {
    expect(billingAddress(GROUP, BillingPeriod.Monthly, "checkout=done&period=year")).toBe(PAGE)
    expect(billingAddress(GROUP, BillingPeriod.Yearly, "after=x")).toBe(`${PAGE}?period=year`)
  })
})
