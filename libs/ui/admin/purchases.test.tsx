/** The one-time purchases of a group's billing page in the admin app, in a happy-dom page. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { type GroupPurchase, PURCHASE_LIST_LIMIT } from "@domain/billing"
import { AdminPurchasesSection } from "./purchases.tsx"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

const window = new Window({ url: `http://admin.localhost/` })
const own = { document: globalThis.document }

let root: HTMLElement | null = null

async function mount(purchases: GroupPurchase[], t = ADMIN_ENGLISH): Promise<HTMLElement> {
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={t}>
        <AdminPurchasesSection purchases={purchases} />
      </I18nContext.Provider>,
      root!,
    )
  )
  return root
}

const bought = (count: number): GroupPurchase[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `019b0000-0000-7000-8000-${String(count - i).padStart(12, `0`)}`,
    productId: `credits`,
    quantity: 3,
    amount: 1500,
    currency: `eur`,
    purchasedAt: `2026-12-24T10:00:00.000Z`,
    refundedAt: null,
  }))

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
      `Refund a purchase in Stripe. A refund made there isn't shown here.`,
    )
    expect(page.querySelector(`button, a`)).toBeNull()
  })

  it(`says a group bought nothing yet, and nothing of refunds`, async () => {
    const page = await mount([])

    expect(page.querySelector(`[data-e2e=admin-purchases-empty]`)?.textContent).toBe(
      `No purchases yet.`,
    )
    expect(page.textContent).not.toContain(`Refund`)
  })

  it(`sends the operator to Stripe for purchases older than the newest 20`, async () => {
    const page = await mount(bought(PURCHASE_LIST_LIMIT))

    expect(page.querySelector(`[data-e2e=purchase-limit]`)?.textContent).toBe(
      `The newest 20 purchases are shown. Any older ones are in Stripe.`,
    )
  })

  it(`leaves no English behind in another language`, async () => {
    const page = await mount(bought(PURCHASE_LIST_LIMIT), ADMIN_PSEUDO)
    expect(englishLeft(page)).toEqual([])
  })
})
