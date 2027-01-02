/**
 * The billing tab's one-time purchases, in a happy-dom page: what the owner and a member read in
 * each state, and what a press of Buy hands the app.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import { type GroupPurchase, PURCHASE_LIST_LIMIT } from "@domain/billing"
import { asMember, FREE_OWNER } from "./billing-fixtures.ts"
import { GroupPurchases, type GroupPurchasesProps } from "./group-purchases.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

const PRODUCTS = [{ id: "credits", amount: 500, currency: "EUR" }]

function purchase(n: number, over: Partial<GroupPurchase> = {}): GroupPurchase {
  return {
    id: `019b0000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    productId: "credits",
    quantity: 1,
    amount: 500,
    currency: "eur",
    purchasedAt: "2026-12-24T10:00:00.000Z",
    refundedAt: null,
    ...over,
  }
}

const THREE_PACKS = purchase(2, { quantity: 3, amount: 1500 })
const BUYER = { ...FREE_OWNER, products: PRODUCTS }

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
const format = createFormatters({ locale: "en-US", timeZone: "UTC" })

let root: HTMLElement | null = null

async function mount(props: Partial<GroupPurchasesProps>, t = ENGLISH): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() =>
    render(
      <I18nContext.Provider value={t}>
        <FormatContext.Provider value={format}>
          <GroupPurchases
            billing={BUYER}
            groupName="Family"
            confirming={false}
            buying={null}
            onBuy={() => {}}
            {...props}
          />
        </FormatContext.Provider>
      </I18nContext.Provider>,
      root!,
    )
  )
  return root
}

const texts = (selector: string) =>
  [...root!.querySelectorAll(selector)].map((element) => element.textContent)
const section = () => root!.querySelector("[data-e2e=group-purchases]")
const buyButton = () => root!.querySelector<HTMLButtonElement>("[data-e2e=purchase-buy]")

describe("GroupPurchases", () => {
  beforeAll(() => {
    Object.assign(globalThis, { document: window.document })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => render(null, root!))
    document.body.innerHTML = ""
    root = null
  })

  it("offers an owner who bought nothing the products alone, with their price in cents", async () => {
    await mount({})

    expect(section()?.querySelector("h2")?.textContent).toBe("One-time purchases")
    expect(section()?.textContent).toContain(
      "Each is a single payment, with nothing charged again.",
    )
    expect(texts("[data-e2e=purchase-product]")).toEqual([
      expect.stringContaining("Credit pack€5.00"),
    ])
    expect(section()?.textContent).toContain("Stripe shows the total before you pay.")
    expect(root!.querySelector("h3")).toBeNull()
    expect(texts("[data-e2e=purchase]")).toEqual([])
  })

  it("hands the pressed product to the app, from a button that names it", async () => {
    const bought: string[] = []
    await mount({ onBuy: (productId) => bought.push(productId) })

    expect(buyButton()!.querySelector(".sr-only")?.textContent).toBe(
      "Buy \u2068Credit pack\u2069 (opens Stripe)",
    )
    await act(() => buyButton()!.click())

    expect(bought).toEqual(["credits"])
  })

  it("lists an owner's purchases under the products, the first given on top", async () => {
    await mount({ billing: { ...BUYER, purchases: [THREE_PACKS, purchase(1)] } })

    expect(texts("h3")).toEqual(["Purchase history"])
    const [first, second] = texts("[data-e2e=purchase]")
    expect(first).toContain("Credit pack")
    expect(first).toContain("€15.00")
    expect(first).toContain("Dec 24, 2026")
    expect(second).toContain("€5.00")
  })

  it("reads a quantity above one out in words, and says nothing of a single one", async () => {
    await mount({ billing: { ...BUYER, purchases: [THREE_PACKS, purchase(1)] } })

    const [three, one] = root!.querySelectorAll("[data-e2e=purchase]")
    expect(three.querySelector("[aria-hidden=true]")?.textContent).toBe("× 3")
    expect(three.querySelector(".sr-only")?.textContent).toBe("Quantity: 3")
    expect(one.textContent).not.toContain("×")
    expect(one.querySelector(".sr-only")).toBeNull()
  })

  it("shows an owner with nothing on sale what the group bought, without a history heading", async () => {
    await mount({ billing: { ...BUYER, products: [], purchases: [purchase(1)] } })

    expect(section()?.querySelector("h2 + p")?.textContent).toBe("What Family has bought.")
    expect(root!.querySelector("h3")).toBeNull()
    expect(buyButton()).toBeNull()
    expect(texts("[data-e2e=purchase]")).toHaveLength(1)
  })

  it("shows a member what the group bought and who can buy, with no button", async () => {
    await mount({ billing: asMember({ ...BUYER, purchases: [purchase(1)] }) })

    expect(section()?.querySelector("h2 + p")?.textContent).toBe(
      "What Family has bought. Only the group's owner can buy.",
    )
    expect(root!.querySelector("button")).toBeNull()
    expect(texts("[data-e2e=purchase]")).toHaveLength(1)
  })

  it("draws nothing for a member of a group that bought nothing, nor while billing is off", async () => {
    await mount({ billing: asMember(BUYER) })
    expect(root!.innerHTML).toBe("")

    await mount({ billing: { ...BUYER, enabled: false, purchases: [purchase(1)] } })
    expect(root!.innerHTML).toBe("")
  })

  it("says Stripe is opening on the pressed button only", async () => {
    const products = [...PRODUCTS, { id: "gold", amount: 900, currency: "EUR" }]
    const bought: string[] = []
    await mount({
      billing: { ...BUYER, products },
      buying: "gold",
      onBuy: (productId) => bought.push(productId),
    })

    const [credits, gold] = texts("[data-e2e=purchase-buy]")
    expect(credits).not.toContain("Opening Stripe…")
    expect(gold).toContain("Opening Stripe…")
    await act(() => root!.querySelectorAll<HTMLButtonElement>("[data-e2e=purchase-buy]")[1].click())
    expect(bought).toEqual([])
  })

  it("focuses guidance that allows for an unpaid return and keeps Buy working", async () => {
    const bought: string[] = []
    await mount({ confirming: true, onBuy: (productId) => bought.push(productId) })

    const line = root!.querySelector("[data-e2e=purchase-confirming]")!
    expect(line.getAttribute("role")).toBe("status")
    expect(line.textContent).toBe(
      "If you paid, your purchase will appear here once Stripe confirms it. This can take a few days. Check your purchase history before paying again.",
    )
    expect(document.activeElement === line).toBe(true)
    await act(() => buyButton()!.click())
    expect(bought).toEqual(["credits"])

    await mount({ billing: { ...BUYER, purchases: [purchase(1)] } })
    expect(root!.querySelector("[data-e2e=purchase-confirming]")).toBeNull()
  })

  it("keeps focus in purchases when the waiting line disappears without a product on sale", async () => {
    const billing = { ...BUYER, products: [], purchases: [purchase(1)] }
    await mount({ confirming: true, billing })
    await mount({ billing: { ...billing, purchases: [THREE_PACKS, purchase(1)] } })
    expect(section()!.contains(document.activeElement)).toBe(true)
    const live = section()!.querySelectorAll('[role="status"], [role="alert"], [aria-live]')
    expect(live.length).toBe(0)
  })

  it("leaves focus on Buy through a refresh and confirmation after the owner moves there", async () => {
    await mount({ confirming: true })
    const buy = buyButton()!
    buy.focus()
    await mount({ confirming: true })
    expect(document.activeElement === buy).toBe(true)
    await mount({ billing: { ...BUYER, purchases: [purchase(1)] } })
    expect(document.activeElement === buy).toBe(true)
  })

  it("says the list stops at the newest 20 only once it holds that many", async () => {
    const rows = (count: number) => Array.from({ length: count }, (_, i) => purchase(count - i))
    await mount({ billing: { ...BUYER, purchases: rows(PURCHASE_LIST_LIMIT - 1) } })
    expect(root!.querySelector("[data-e2e=purchase-limit]")).toBeNull()

    await mount({ billing: { ...BUYER, purchases: rows(PURCHASE_LIST_LIMIT) } })
    expect(texts("[data-e2e=purchase-limit]")).toEqual(["The newest 20 purchases are shown."])
  })

  it("names a product no longer sold by its id, even one named like an object's own method", async () => {
    await mount({
      billing: {
        ...BUYER,
        purchases: [
          purchase(2, { productId: "gold-2024" }),
          purchase(1, { productId: "toString" }),
        ],
      },
    })

    const [gold, method] = texts("[data-e2e=purchase]")
    expect(gold).toContain("gold-2024")
    expect(method).toContain("toString")
  })

  it("shows no admin duplicate warning or Stripe refund note for repeated plan purchases", async () => {
    await mount({
      billing: {
        ...BUYER,
        purchases: [
          purchase(2, { productId: "pro-once", grantsPlan: "pro", boughtTwice: true }),
          purchase(1, { productId: "pro-once", grantsPlan: "pro" }),
        ],
      },
    })

    expect(root!.querySelectorAll("[data-e2e=admin-purchase-already-owned]").length).toBe(0)
    expect(root!.querySelectorAll("[data-e2e=admin-purchase-refund-note]").length).toBe(0)
    expect(section()?.textContent).not.toContain("Already owned")
    expect(section()?.textContent).not.toContain("Refund this purchase in Stripe")
  })

  it("leaves no English behind in another language", async () => {
    const rows = Array.from(
      { length: PURCHASE_LIST_LIMIT },
      (_, i) => ({ ...THREE_PACKS, id: `${i}` }),
    )
    await mount({ confirming: true, billing: { ...BUYER, purchases: rows } }, PSEUDO)
    expect(englishLeft(root!, ["Family"])).toEqual([])

    await mount({ billing: asMember({ ...BUYER, purchases: rows }) }, PSEUDO)
    expect(englishLeft(root!, ["Family"])).toEqual([])
  })
})
