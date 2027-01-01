/** The one-time purchases of a group's billing page in the admin app, in a happy-dom page. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { type GroupPurchase, type Plan, type Product, PURCHASE_LIST_LIMIT } from "@domain/billing"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { AdminPurchasesSection } from "./purchases.tsx"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

const PLAN_PRODUCTS: Product[] = [
  { id: `credits`, amount: 500, currency: `EUR` },
  { id: `pro-once`, amount: 9900, currency: `EUR`, grantsPlan: `pro` },
]

const window = new Window({ url: `http://admin.localhost/` })
const own = { document: globalThis.document }

let root: HTMLElement | null = null

async function mount(
  purchases: GroupPurchase[],
  t = ADMIN_ENGLISH,
  catalog?: { products?: readonly Product[]; plans?: readonly Plan[] },
): Promise<HTMLElement> {
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={t}>
        <AdminPurchasesSection
          purchases={purchases}
          products={catalog?.products}
          plans={catalog?.plans}
        />
      </I18nContext.Provider>,
      root!,
    )
  )
  return root
}

const purchase = (
  n: number,
  productId = `credits`,
  over: Partial<GroupPurchase> = {},
): GroupPurchase => ({
  id: `019b0000-0000-7000-8000-${String(n).padStart(12, `0`)}`,
  productId,
  quantity: productId === `credits` ? 3 : 1,
  amount: productId === `credits` ? 1500 : 9900,
  currency: `eur`,
  purchasedAt: `2026-12-24T10:00:00.000Z`,
  refundedAt: null,
  ...over,
})

const bought = (count: number): GroupPurchase[] =>
  Array.from({ length: count }, (_, i) => purchase(count - i))

describe(`AdminPurchasesSection`, () => {
  beforeAll(() => {
    Object.assign(globalThis, { document: window.document })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => render(null, root!))
    document.body.innerHTML = ``
    root = null
  })

  it(`lists what the group bought and says where to refund it, with nothing to press`, async () => {
    const page = await mount(bought(1))

    expect(page.querySelector(`h2`)?.textContent).toBe(`One-time purchases`)
    expect(page.querySelector(`[data-e2e=purchase]`)?.textContent).toContain(`Credit pack`)
    expect(page.querySelector(`[data-e2e=purchase]`)?.textContent).toContain(`€15.00`)
    expect(page.textContent).toContain(
      `Refund a purchase in Stripe. A full refund shows here.`,
    )
    expect(page.querySelector(`button, a`)).toBeNull()
  })

  it(`says a group bought nothing yet, and nothing of refunds`, async () => {
    const page = await mount([])

    expect(page.querySelector(`[data-e2e=admin-purchases-empty]`)?.textContent).toBe(
      `No purchases yet.`,
    )
    expect(page.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(0)
    expect(page.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length).toBe(0)
    expect(page.textContent).not.toContain(`Refund`)
  })

  it(`draws nothing for a product that sells nothing once and a group that bought nothing`, async () => {
    const page = await mount([], ADMIN_ENGLISH, { products: [] })

    expect(page.innerHTML).toBe(``)
  })

  it(`keeps a purchase on the page after the catalog stops selling anything once`, async () => {
    const page = await mount(bought(1), ADMIN_ENGLISH, { products: [] })

    expect(page.querySelectorAll(`[data-e2e=purchase]`).length).toBe(1)
  })

  it(`marks only the later of two unrefunded purchases of a plan`, async () => {
    const page = await mount(
      [purchase(2, `pro-once`), purchase(1, `pro-once`)],
      ADMIN_ENGLISH,
      { products: PLAN_PRODUCTS, plans: TEST_PLANS },
    )

    const [later, earlier] = page.querySelectorAll(`[data-e2e=purchase]`)
    expect(later.querySelector(`[data-e2e=admin-purchase-already-owned]`)?.textContent)
      .toBe(`Already owned`)
    expect(later.querySelector(`[data-e2e=admin-purchase-refund-note]`)?.textContent)
      .toBe(`Covered by an earlier purchase. Refund this purchase in Stripe.`)
    expect(earlier.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(0)
    expect(earlier.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length).toBe(0)
    expect(page.querySelectorAll(`button, a`).length).toBe(0)
  })

  it(`marks no purchase after a refund of either payment`, async () => {
    const refunded = `2026-12-25T10:00:00.000Z`
    const earlierRefunded = await mount(
      [purchase(2, `pro-once`), purchase(1, `pro-once`, { refundedAt: refunded })],
      ADMIN_ENGLISH,
      { products: PLAN_PRODUCTS, plans: TEST_PLANS },
    )
    expect(earlierRefunded.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length)
      .toBe(0)
    expect(earlierRefunded.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length)
      .toBe(0)

    await act(() => render(null, root!))
    document.body.innerHTML = ``
    const laterRefunded = await mount(
      [purchase(2, `pro-once`, { refundedAt: refunded }), purchase(1, `pro-once`)],
      ADMIN_ENGLISH,
      { products: PLAN_PRODUCTS, plans: TEST_PLANS },
    )
    expect(laterRefunded.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length)
      .toBe(0)
    expect(laterRefunded.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length)
      .toBe(0)
  })

  it(`never marks a product that grants no plan`, async () => {
    const page = await mount(
      [purchase(2, `credits`), purchase(1, `credits`)],
      ADMIN_ENGLISH,
      { products: PLAN_PRODUCTS, plans: TEST_PLANS },
    )

    expect(page.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(0)
    expect(page.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length).toBe(0)
  })

  it(`honors boughtTwice from the server unless the purchase is refunded`, async () => {
    const page = await mount(
      [
        purchase(2, `pro-once`, { boughtTwice: true }),
        purchase(1, `pro-once`, { boughtTwice: true, refundedAt: `2026-12-25T10:00:00.000Z` }),
      ],
      ADMIN_ENGLISH,
      { products: PLAN_PRODUCTS, plans: TEST_PLANS },
    )

    const [unrefunded, refunded] = page.querySelectorAll(`[data-e2e=purchase]`)
    expect(unrefunded.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(1)
    expect(refunded.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(0)
    expect(refunded.querySelectorAll(`[data-e2e=admin-purchase-refund-note]`).length).toBe(0)
  })

  it(`sends the operator to Stripe for purchases older than the newest 20`, async () => {
    const page = await mount(bought(PURCHASE_LIST_LIMIT))

    expect(page.querySelector(`[data-e2e=purchase-limit]`)?.textContent).toBe(
      `The newest 20 purchases are shown. Any older ones are in Stripe.`,
    )
  })

  it(`leaves no English behind in another language`, async () => {
    const rows = [purchase(PURCHASE_LIST_LIMIT + 1, `pro-once`), ...bought(PURCHASE_LIST_LIMIT - 1)]
    rows.push(purchase(0, `pro-once`))
    const page = await mount(rows, ADMIN_PSEUDO, { products: PLAN_PRODUCTS, plans: TEST_PLANS })
    expect(page.querySelectorAll(`[data-e2e=admin-purchase-already-owned]`).length).toBe(1)
    expect(englishLeft(page, [`Pro`])).toEqual([])
  })
})
