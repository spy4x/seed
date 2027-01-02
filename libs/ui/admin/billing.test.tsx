/**
 * The admin app's billing screens, driven in a browser DOM (happy-dom): what the list's
 * figures, filters and rows show, what a customer's page offers to whom, what each confirmed action
 * sends, and what a dialog says when the result is unknown.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { createFormatters } from "@spy4x/time/format"
import {
  ADMIN_BILLING_NO_FILTER,
  ADMIN_BILLING_SEARCH_MAX_LENGTH,
  type AdminBillingCustomer,
  type AdminBillingDetail,
  type AdminBillingFigures,
  type AdminBillingListResponse,
  type AdminNeverPaidGroup,
  BILLING_AUDIT_EVENTS,
  BillingPeriod,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { AdminBillingListScreen, type AdminBillingListScreenProps } from "./billing-list.tsx"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"
import { subscriptionDates } from "./subscription-dates.testing.ts"
import {
  AdminBillingCustomerScreen,
  type AdminBillingCustomerScreenProps,
} from "./billing-detail.tsx"
import { AdminNeverPaidScreen, type AdminNeverPaidScreenProps } from "./never-paid.tsx"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

/** A day as the screens write it on this device: the default formatter, with no person's settings. */
const day = (at: string) => createFormatters().date(at)
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

/** Renders `node`, into the same root when one is mounted already, as a prop change would. */
async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** Presses the button whose text is `text` inside `scope`. */
async function press(scope: string, text: string): Promise<void> {
  const button = [...find(scope).querySelectorAll(`button`)]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!button) throw new Error(`no button "${text}" in ${scope}`)
  await act(() => {
    button.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** The filter bar's search field. */
const SEARCH = `[data-e2e=filter-search]`

/** Sets the field `selector` to `value`, as typing does. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

/**
 * Opens the filter bar's menu `id` and chooses the item whose text is `text`: its label, then
 * its count when it shows one.
 */
async function choose(id: string, text: string): Promise<void> {
  await click(`[data-e2e=filter-${id}]`)
  const item = [...document.querySelectorAll<HTMLElement>(`[role=menuitemradio]`)]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!item) throw new Error(`the ${id} menu has no ${text}`)
  await act(() => {
    item.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const OTHER_ID = `0199c3a0-0000-7000-8000-000000000002`
const NOW = new Date(`2026-10-17T12:00:00.000Z`)

function customer(overrides: Partial<AdminBillingCustomer> = {}): AdminBillingCustomer {
  return {
    groupId: GROUP_ID,
    groupName: `Acme Studio`,
    groupDeletedAt: null,
    owner: { id: 7, name: `Ada Lovelace`, email: `ada@acme.test` },
    planId: PRO_PLAN_ID,
    status: BillingStatus.Active,
    quantity: 4,
    currentPeriodEnd: `2026-11-12T12:00:00.000Z`,
    cancelAtPeriodEnd: false,
    cancelAt: null,
    trialEnd: null,
    pastDueSince: null,
    everActive: true,
    hasPaid: true,
    handedOver: false,
    founding: false,
    previousOwner: null,
    period: BillingPeriod.Monthly,
    updatedAt: `2026-10-12T12:00:00.000Z`,
    ...overrides,
  }
}

/** The test catalog with Pro sold yearly too, at €90.00 a member a year against €9.00 a month. */
const YEARLY_PLANS = TEST_PLANS.map((plan) =>
  plan.id === PRO_PLAN_ID ? { ...plan, yearlyAmount: 9000 } : plan
)

const figures: AdminBillingFigures = {
  monthlyRevenue: [{ amount: 123456789, currency: `EUR` }, { amount: 987654321, currency: `USD` }],
  paying: 31,
  pastDue: 3,
  trials: 7,
  trialsEndingSoon: 2,
  ending: 2,
  lastEventAt: `2026-10-17T11:58:00.000Z`,
  foundingOffers: [],
}

const counts = { paying: 38, trial: 7, past_due: 3, ending: 2, cancelled: 9, all: 56 }

function page(
  customers: AdminBillingCustomer[],
): Extract<AdminBillingListResponse, { enabled: true }> {
  return {
    enabled: true,
    customers,
    total: customers.length,
    page: 1,
    pageSize: 25,
    counts,
    graceDays: 7,
    pricingUrl: `https://www.example.com/pricing`,
  }
}

function listProps(calls: unknown[][], props: Partial<AdminBillingListScreenProps> = {}) {
  return {
    filter: ADMIN_BILLING_NO_FILTER,
    figures,
    figuresError: null,
    list: page([customer()]),
    pending: false,
    error: null,
    now: NOW,
    onSearch: (filter, replace) =>
      void calls.push(replace ? [`search`, filter, replace] : [`search`, filter]),
    onPage: (page) => void calls.push([`page`, page]),
    onRetry: () => void calls.push([`retry`]),
    plans: TEST_PLANS,
    ...props,
  } satisfies AdminBillingListScreenProps
}

describe(`the admin billing list`, () => {
  for (const { name, billing, status, date, charge } of subscriptionDates) {
    it(`shows the status date and next charge for ${name}`, async () => {
      const list = page([customer(billing)])
      await mount(<AdminBillingListScreen {...listProps([], { list })} />)
      expect(find(`[data-e2e=admin-billing-row-status]`).textContent).toBe(
        date ? `${status} ${day(date)}` : status,
      )
      expect(find(`[data-e2e=admin-billing-list] tbody td:last-child`).textContent).toBe(
        charge ? day(charge) : `None`,
      )
    })
  }

  it(`leaves announcing the count to the filter bar, not to the table as well`, async () => {
    await mount(<AdminBillingListScreen {...listProps([])} />)
    expect(document.querySelector(`table`) !== null).toBe(true)
    expect(document.querySelector(`[data-e2e=data-table-status]`) === null).toBe(true)
  })

  it(`shows each long revenue amount on its own line and names the source`, async () => {
    await mount(<AdminBillingListScreen {...listProps([])} />)
    const text = find(`[data-e2e=admin-billing-figures]`).textContent
    expect(text).toContain(`€1,234,567.89\n$9,876,543.21`)
    expect(text).toContain(`3 past due`)
    expect(text).toContain(`2 end in the next 7 days`)
    expect(find(`[data-e2e=admin-billing-source]`).textContent).toContain(
      `once Stripe's webhook arrives`,
    )
  })

  it(`shows no revenue as a zero in the currency the catalog sells in`, async () => {
    const usd = TEST_PLANS.map((plan) => ({ ...plan, currency: `USD` }))
    const none = { ...figures, monthlyRevenue: [] }
    await mount(<AdminBillingListScreen {...listProps([], { figures: none, plans: usd })} />)
    const text = find(`[data-e2e=admin-billing-figures]`).textContent
    expect(text).toContain(`$0.00`)
    expect(text).not.toContain(`€`)
  })

  it(`shows each status's count in its menu and filters by a chosen one on page 1`, async () => {
    const calls: unknown[][] = []
    const third = { ...ADMIN_BILLING_NO_FILTER, page: 3 }
    await mount(<AdminBillingListScreen {...listProps(calls, { filter: third })} />)
    await choose(`status`, `Past due3`)
    expect(calls).toEqual([
      [`search`, { ...ADMIN_BILLING_NO_FILTER, status: `past_due`, page: 1 }],
    ])
  })

  it(`sends the typed words once the typing pauses, on page 1, replacing the address`, async () => {
    using time = new FakeTime()
    const calls: unknown[][] = []
    const third = { ...ADMIN_BILLING_NO_FILTER, status: `trial` as const, page: 3 }
    await mount(<AdminBillingListScreen {...listProps(calls, { filter: third })} />)
    await type(SEARCH, `  a`)
    await type(SEARCH, `  ada  `)
    await act(() => time.tick(ADMIN_SEARCH_DELAY - 1))
    expect(calls).toEqual([])
    await act(() => time.tick(1))
    expect(calls).toEqual([[`search`, { ...third, query: `ada`, page: 1 }, true]])
  })

  it(`draws Paying, the default, as no filter, and returns to it from a chip or Clear filters`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminBillingListScreen {...listProps(calls)} />)
    expect(has(`[data-e2e=filter-clear]`)).toBe(false)
    expect(has(`[aria-label='Remove the Paying filter']`)).toBe(false)

    const trial = { ...ADMIN_BILLING_NO_FILTER, query: `ada`, status: `trial` as const }
    await mount(<AdminBillingListScreen {...listProps(calls, { filter: trial })} />)
    await click(`[aria-label='Remove the Trial filter']`)
    await click(`[data-e2e=filter-clear]`)
    // Clearing the filters keeps the search, as every admin list does.
    expect(calls).toEqual([
      [`search`, { ...trial, status: `paying`, page: 1 }],
      [`search`, { ...trial, status: `paying`, page: 1 }],
    ])
  })

  it(`takes no longer a search than the server reads`, async () => {
    await mount(<AdminBillingListScreen {...listProps([])} />)
    expect(find(SEARCH).getAttribute(`maxlength`)).toBe(String(ADMIN_BILLING_SEARCH_MAX_LENGTH))
  })

  it(`starts the status menu with Paying, checked while it is on, then All`, async () => {
    const calls: unknown[][] = []
    const items = () => [...document.querySelectorAll(`[role=menuitemradio]`)]
    await mount(<AdminBillingListScreen {...listProps(calls)} />)
    await click(`[data-e2e=filter-status]`)
    expect(items()[0].textContent?.trim()).toBe(`Paying`)
    expect(items()[0].getAttribute(`aria-checked`)).toBe(`true`)
    expect(items()[1].textContent?.trim()).toBe(`All56`)
    await click(`[data-e2e=filter-status]`)

    const trial = { ...ADMIN_BILLING_NO_FILTER, status: `trial` as const, page: 2 }
    await mount(<AdminBillingListScreen {...listProps(calls, { filter: trial })} />)
    await click(`[data-e2e=filter-status]`)
    expect(items()[0].getAttribute(`aria-checked`)).toBe(`false`)
    await click(`[data-e2e=filter-status]`)
    await choose(`status`, `Paying`)
    await choose(`status`, `All56`)
    expect(calls).toEqual([
      [`search`, { ...trial, status: `paying`, page: 1 }],
      [`search`, { ...trial, status: `all`, page: 1 }],
    ])
  })

  it(`says no group matches under an h2, the level after the page's h1`, async () => {
    const empty = page([])
    await mount(
      <AdminBillingListScreen
        {...listProps([], { list: empty, filter: { ...ADMIN_BILLING_NO_FILTER, query: `zz` } })}
      />,
    )
    expect(find(`[data-e2e=admin-billing-list] h2`).textContent).toBe(`No group matches`)
    // Paying is the default and only the search is set: nothing for Clear to clear.
    expect(find(`[data-e2e=admin-billing-list]`).textContent).not.toContain(`Clear filters`)
  })

  it(`clears the status from the empty state as the bar does, keeping the search`, async () => {
    const calls: unknown[][] = []
    const trial = { ...ADMIN_BILLING_NO_FILTER, query: `zz`, status: `trial` as const }
    await mount(<AdminBillingListScreen {...listProps(calls, { list: page([]), filter: trial })} />)
    await click(`[data-e2e=admin-billing-list] button`)
    expect(calls).toEqual([[`search`, { ...trial, status: `paying`, page: 1 }]])
  })

  it(`links each customer to its page with its status, date, amount and seats`, async () => {
    const trial = customer({
      groupId: OTHER_ID,
      groupName: `Northwind`,
      status: BillingStatus.Trialing,
      quantity: 2,
      trialEnd: `2026-10-30T12:00:00.000Z`,
      groupDeletedAt: `2026-10-15T12:00:00.000Z`,
    })
    await mount(<AdminBillingListScreen {...listProps([], { list: page([customer(), trial]) })} />)

    expect(find(`[data-e2e=admin-billing-${GROUP_ID}]`).getAttribute(`href`)).toBe(
      `/billing/${GROUP_ID}`,
    )
    const rows = document.querySelectorAll(`[data-e2e=admin-billing-list] tbody tr`)
    expect(rows[0].querySelector(`[data-e2e=admin-billing-row-status]`)?.textContent).toBe(
      `ActiveRenews ${day(`2026-11-12T12:00:00.000Z`)}`,
    )
    expect(rows[0].querySelector(`[data-e2e=admin-billing-row-amount]`)?.textContent).toBe(
      `€36.004 × €9.00`,
    )
    expect(rows[0].querySelector(`[data-e2e=admin-billing-deleted]`) === null).toBe(true)
    expect(rows[1].querySelector(`[data-e2e=admin-billing-row-status]`)?.textContent).toBe(
      `TrialEnds ${day(`2026-10-30T12:00:00.000Z`)}`,
    )
    expect(rows[1].querySelector(`[data-e2e=admin-billing-row-amount]`)?.textContent).toBe(
      `€0.00would be €18.00`,
    )
    expect(rows[1].querySelector(`[data-e2e=admin-billing-deleted]`) !== null).toBe(true)
  })

  it(`shows a yearly row at a twelfth of its price, with what the year bills under it`, async () => {
    const yearly = customer({ period: BillingPeriod.Yearly })
    await mount(
      <AdminBillingListScreen
        {...listProps([], { list: page([yearly]), plans: YEARLY_PLANS })}
      />,
    )

    expect(find(`[data-e2e=admin-billing-row-amount]`).textContent).toBe(
      `€30.004 × €7.50€360.00 billed yearly`,
    )
    expect(find(`[data-e2e=admin-billing-row-yearly]`).textContent).toBe(`€360.00 billed yearly`)
  })

  it(`says a monthly row bills monthly, with no yearly line`, async () => {
    await mount(<AdminBillingListScreen {...listProps([], { plans: YEARLY_PLANS })} />)

    expect(find(`[data-e2e=admin-billing-row-amount]`).textContent).toBe(`€36.004 × €9.00`)
    expect(has(`[data-e2e=admin-billing-row-yearly]`)).toBe(false)
  })

  it(`says billing is off instead of showing an empty table`, async () => {
    await mount(<AdminBillingListScreen {...listProps([], { list: { enabled: false } })} />)
    expect(find(`[data-e2e=admin-billing-off]`).textContent).toContain(`Billing is off`)
    // The page's h1 is the only heading above it, so the empty state is an h2.
    expect([...document.querySelectorAll(`h1, h2, h3, h4`)].map((h) => h.tagName)).toEqual([
      `H1`,
      `H2`,
    ])
    expect(has(`[data-e2e=admin-billing-off] h2`)).toBe(true)
    const setup = find(`[data-e2e=admin-billing-setup]`)
    expect(setup.getAttribute(`href`)).toBeNull()
    expect(setup.textContent).toContain(`docs/billing.md`)
    expect(has(`[data-e2e=admin-billing-filters]`)).toBe(false)
    expect(has(`[data-e2e=admin-billing-figures]`)).toBe(false)
  })

  it(`opens the product's configured setup guide in a new tab when billing is off`, async () => {
    const setupUrl = `https://example.com/setup`
    await mount(
      <AdminBillingListScreen
        {...listProps([], { list: { enabled: false } })}
        setupUrl={setupUrl}
      />,
    )
    const setup = find(`[data-e2e=admin-billing-setup]`)
    expect(setup.getAttribute(`href`)).toBe(setupUrl)
    expect(setup.getAttribute(`target`)).toBe(`_blank`)
  })

  it(`says no group pays yet, with nothing to search, before the first customer`, async () => {
    const none = { ...page([]), counts: { ...counts, paying: 0, all: 0 } }
    await mount(<AdminBillingListScreen {...listProps([], { list: none })} />)
    expect(find(`[data-e2e=admin-billing-none]`).textContent).toContain(`No paid groups yet`)
    expect([...document.querySelectorAll(`h1, h2, h3, h4`)].map((h) => h.tagName)).toEqual([
      `H1`,
      `H2`,
    ])
    expect(has(`[data-e2e=admin-billing-none] h2`)).toBe(true)
    expect(has(`[data-e2e=admin-billing-filters]`)).toBe(false)
    const pricing = find(`[data-e2e=admin-billing-pricing]`)
    expect(pricing.getAttribute(`href`)).toBe(`https://www.example.com/pricing`)
    expect(pricing.getAttribute(`target`)).toBe(`_blank`)

    await mount(
      <AdminBillingListScreen {...listProps([], { list: { ...none, pricingUrl: null } })} />,
    )
    expect(has(`[data-e2e=admin-billing-pricing]`)).toBe(false)
  })

  it(`shows a failed count and a failed list apart in plain words, each with a retry`, async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBillingListScreen
        {...listProps(calls, { figures: null, figuresError: `Server error.` })}
      />,
    )
    const figuresError = find(`[data-e2e=admin-billing-figures-error]`).textContent
    expect(figuresError).toContain(`Couldn't load the revenue figures.`)
    expect(figuresError).not.toContain(`Server error.`)
    expect(has(`[data-e2e=admin-billing-list]`)).toBe(true)
    await press(`[data-e2e=admin-billing-figures-error]`, `Try again`)

    await mount(
      <AdminBillingListScreen {...listProps(calls, { list: null, error: `Server error.` })} />,
    )
    expect(has(`[data-e2e=admin-billing-figures]`)).toBe(true)
    const listError = find(`[data-e2e=admin-billing-error]`).textContent
    expect(listError).toContain(ADMIN_ENGLISH.t(`AdminBilling.listError`))
    expect(listError).not.toContain(`Server error.`)
    expect(has(`[data-e2e=admin-billing-count]`)).toBe(false)
    expect(calls).toEqual([[`retry`]])
  })

  it(`moves focus to the list once a new page arrives, and leaves it in the search field`, async () => {
    const calls: unknown[][] = []
    const many = { ...page([customer()]), total: 30 }
    const list = () => find(`[data-e2e=admin-billing-list]`)
    await mount(<AdminBillingListScreen {...listProps(calls, { list: null, pending: true })} />)
    await mount(<AdminBillingListScreen {...listProps(calls, { list: many })} />)
    expect(document.activeElement === list()).toBe(false)

    await press(`nav`, `2`)
    expect(calls).toEqual([[`page`, 2]])
    await mount(<AdminBillingListScreen {...listProps(calls, { list: many, pending: true })} />)
    await mount(<AdminBillingListScreen {...listProps(calls, { list: { ...many, page: 2 } })} />)
    expect(document.activeElement === list()).toBe(true)

    find<HTMLElement>(SEARCH).focus()
    await choose(`status`, `Trial7`)
    await mount(<AdminBillingListScreen {...listProps(calls, { list: many, pending: true })} />)
    await mount(<AdminBillingListScreen {...listProps(calls, { list: page([]) })} />)
    expect(document.activeElement === list()).toBe(false)
    expect(find(`[data-e2e=admin-billing-filters] [data-e2e=admin-billing-count]`).textContent)
      .toBe(`0 groups`)
  })
})

const operator = { id: 1, role: UserRole.OPERATOR }
const supervisor = { id: 1, role: UserRole.SUPERVISOR }

function detail(overrides: Partial<AdminBillingDetail> = {}): AdminBillingDetail {
  return {
    customer: customer(),
    customerSince: `2026-03-03T12:00:00.000Z`,
    providerUrl: `https://dashboard.stripe.com/test/customers/cus_1`,
    history: [{
      id: 1,
      event: BILLING_AUDIT_EVENTS.paymentRefunded,
      at: `2026-10-16T12:00:00.000Z`,
      operator: `Grace Hopper`,
      amount: { amount: 3600, currency: `EUR`, decimals: 2 },
      until: null,
      note: `Charged twice`,
    }],
    operatorIsMember: false,
    graceDays: 7,
    gift: null,
    purchases: [],
    referrals: { referredBy: null, referrals: [] },
    ...overrides,
  }
}

const payment = {
  id: `pi_1`,
  amount: 3600,
  currency: `EUR`,
  decimals: 2,
  paidAt: `2026-10-12T12:00:00.000Z`,
  amountRefunded: 0,
  refunded: false,
}

function customerProps(
  calls: unknown[][],
  props: Partial<AdminBillingCustomerScreenProps> = {},
): AdminBillingCustomerScreenProps {
  return {
    detail: detail(),
    error: null,
    payment: { payment, error: null },
    operator,
    now: NOW,
    onRetry: () => void calls.push([`retry`]),
    onRetryPayment: () => void calls.push([`retry payment`]),
    dialog: null,
    onOpenDialog: (dialog) => void calls.push([`open`, dialog]),
    onCloseDialog: () => void calls.push([`close`]),
    actionError: null,
    pending: false,
    onAction: (action) => void calls.push([`action`, action]),
    plans: TEST_PLANS,
    waiting: null,
    navigate: undefined,
    ...props,
  }
}

function item(dialog: string): HTMLButtonElement {
  return find<HTMLButtonElement>(`[data-e2e=admin-billing-open-${dialog}]`)
}

describe(`one customer in the admin app`, () => {
  it(`shows the group's referrals below its history, and says when there are none`, async () => {
    await mount(<AdminBillingCustomerScreen {...customerProps([])} />)

    expect(find(`[data-e2e=admin-purchases-empty]`).textContent).toBe(`No purchases yet.`)
    expect(find(`[data-e2e=admin-referrals-empty]`).textContent).toBe(`No referrals yet.`)
  })

  it(`shows the stored subscription, the last payment and the operator history`, async () => {
    await mount(<AdminBillingCustomerScreen {...customerProps([])} />)
    const summary = find(`[data-e2e=admin-billing-summary]`).textContent
    expect(summary).toContain(`Pro, 4 members`)
    expect(summary).toContain(`4 × €9.00 = €36.00`)
    expect(summary).toContain(day(`2026-03-03T12:00:00.000Z`))
    // The page header keeps one line, so the address lives in the summary, where it wraps.
    expect(find(`[data-e2e=admin-billing-owner-email]`).textContent).toBe(`ada@acme.test`)
    expect(find(`[data-e2e=admin-billing-payment]`).textContent).toBe(
      `€36.00 on ${day(`2026-10-12T12:00:00.000Z`)}`,
    )
    const history = find(`[data-e2e=admin-billing-history]`).textContent
    expect(history).toContain(`€36.00 refunded`)
    expect(history).toContain(`By \u2068Grace Hopper\u2069. Note: Charged twice`)
    expect(find(`[data-e2e=admin-billing-stripe]`).getAttribute(`target`)).toBe(`_blank`)
  })

  it(`says which subscription is on the founding rate`, async () => {
    const founding = detail({ customer: customer({ founding: true }) })
    await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: founding })} />)
    expect(find(`[data-e2e=admin-billing-summary]`).textContent).toContain(
      `Pro, 4 members · founding rate`,
    )
  })

  it(`draws the summary with FactList`, async () => {
    await mount(<AdminBillingCustomerScreen {...customerProps([])} />)
    const list = find(`[data-e2e=admin-billing-summary] [data-e2e=fact-list]`)
    expect(list.tagName).toBe(`DL`)
    const terms = [...list.querySelectorAll(`dt`)].map((term) => term.textContent?.trim())
    expect(terms).toEqual([
      `Status`,
      `Plan`,
      `Billing period`,
      `Per month`,
      `Last payment`,
      `Customer since`,
      `Owner's email`,
      `Group`,
    ])
  })

  for (
    const [status, quantity, price, total, monthly] of [
      [BillingStatus.Active, 1, 9000, `€90.00`, `€7.50`],
      [BillingStatus.PastDue, 4, 9001, `€360.04`, `4 × €7.50 = €30.00`],
    ] as const
  ) {
    it(`leads with the yearly charge of ${total} and mutes the monthly equivalent`, async () => {
      const yearly = detail({
        customer: customer({ period: BillingPeriod.Yearly, quantity, status }),
      })
      const plans = YEARLY_PLANS.map((plan) =>
        plan.id === PRO_PLAN_ID ? { ...plan, yearlyAmount: price } : plan
      )
      await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: yearly, plans })} />)

      expect(find(`[data-e2e=admin-billing-period]`).textContent).toBe(`Yearly`)
      const charge = find(`[data-e2e=admin-billing-billed-yearly]`).closest(`dd`)!
      expect(charge.textContent).toBe(`${total} a year`)
      expect(charge.previousElementSibling?.textContent).toBe(`Plan price`)
      const hint = find(`[data-e2e=admin-billing-per-month]`).closest(`dd`)!
      expect(hint).toBe(charge.nextElementSibling)
      expect(hint.textContent).toBe(`Equivalent to ${monthly} a month`)
    })
  }

  it(`keeps a yearly trial's zero and prospective monthly price first`, async () => {
    const yearly = detail({
      customer: customer({ period: BillingPeriod.Yearly, status: BillingStatus.Trialing }),
    })
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], { detail: yearly, plans: YEARLY_PLANS })}
      />,
    )

    expect(find(`[data-e2e=admin-billing-per-month]`).textContent).toBe(
      `€0.00 during the trial, would be €30.00`,
    )
    expect(find(`[data-e2e=admin-billing-billed-yearly]`).textContent).toBe(
      `€360.00 billed yearly`,
    )
  })

  it(`names a monthly subscription's period, with no yearly line`, async () => {
    await mount(<AdminBillingCustomerScreen {...customerProps([], { plans: YEARLY_PLANS })} />)

    expect(find(`[data-e2e=admin-billing-period]`).textContent).toBe(`Monthly`)
    expect(find(`[data-e2e=admin-billing-per-month]`).textContent).toBe(`4 × €9.00 = €36.00`)
    expect(has(`[data-e2e=admin-billing-billed-yearly]`)).toBe(false)
  })

  it(`renews a yearly subscription at its yearly price, never the monthly one`, async () => {
    const yearly = customer({ period: BillingPeriod.Yearly })
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], {
          dialog: `time`,
          detail: detail({ customer: yearly }),
          plans: YEARLY_PLANS,
        })}
      />,
    )
    expect(find(`[data-e2e=admin-billing-until]`).textContent).toContain(
      `the usual €360.00 a year starts again`,
    )

    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], {
          dialog: `undo`,
          detail: detail({ customer: { ...yearly, cancelAtPeriodEnd: true } }),
          plans: YEARLY_PLANS,
        })}
      />,
    )
    expect(find(`[data-e2e=admin-billing-dialog]`).textContent).toContain(`at the usual €360.00.`)
  })

  it(`offers an operator the reversible actions and shows the supervisor's ones disabled`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminBillingCustomerScreen {...customerProps(calls)} />)
    expect(item(`refund`).disabled).toBe(true)
    expect(item(`refund`).textContent).toContain(`Needs a supervisor`)
    expect(item(`time`).disabled).toBe(false)
    // Cancelling at the period's end is an operator's; only "now" needs a supervisor.
    expect(item(`cancel`).disabled).toBe(false)
    expect(has(`[data-e2e=admin-billing-open-undo]`)).toBe(false)

    await mount(<AdminBillingCustomerScreen {...customerProps(calls, { operator: supervisor })} />)
    expect(item(`refund`).disabled).toBe(false)
    await click(`[data-e2e=admin-billing-open-refund]`)
    expect(calls).toEqual([[`open`, `refund`]])
  })

  it(`offers undo only while a cancellation waits, and nothing to an operator who belongs`, async () => {
    const ending = detail({ customer: customer({ cancelAtPeriodEnd: true }) })
    await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: ending })} />)
    expect(item(`undo`).disabled).toBe(false)
    // Already ending: only "now" is left, and that needs a supervisor.
    expect(item(`cancel`).disabled).toBe(true)

    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], { operator: supervisor, detail: detail({ operatorIsMember: true }) })}
      />,
    )
    for (const dialog of [`refund`, `time`, `cancel`]) expect(item(dialog).disabled).toBe(true)
    expect(has(`[data-e2e=admin-billing-member]`)).toBe(true)
  })

  // https://github.com/spy4x/seed/issues/2641
  it(`shows the date set in Stripe as the end, and offers no undo for it`, async () => {
    const cancelAt = `2026-11-12T12:00:00.000Z`
    const currentPeriodEnd = `2026-11-20T12:00:00.000Z`
    const dated = detail({ customer: customer({ currentPeriodEnd, cancelAt }) })
    await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: dated })} />)
    expect(find(`[data-e2e=admin-billing-status]`).textContent).toContain(`Ends ${day(cancelAt)}`)
    expect(has(`[data-e2e=admin-billing-open-undo]`)).toBe(false)
    expect(item(`cancel`).disabled).toBe(true)
  })

  it(`shows the earlier cancel_at date in the cancel dialog instead of already set to end then`, async () => {
    const cancelAt = `2026-11-12T12:00:00.000Z`
    const currentPeriodEnd = `2026-11-20T12:00:00.000Z`
    const dated = detail({ customer: customer({ currentPeriodEnd, cancelAt }) })
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], { dialog: `cancel`, operator: supervisor, detail: dated })}
      />,
    )
    const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
    expect(dialog).toContain(`Ends ${day(cancelAt)}`)
    expect(dialog).not.toContain(`Already set to end then.`)
  })

  // https://github.com/spy4x/seed/issues/1791
  it(`says a handed-over subscription is the previous owner's, and offers no undo for it`, async () => {
    const handedOver = detail({ customer: customer({ cancelAtPeriodEnd: true, handedOver: true }) })
    await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: handedOver })} />)
    expect(find(`[data-e2e=admin-billing-handed-over]`).textContent).toContain(`previous owner`)
    expect(has(`[data-e2e=admin-billing-open-undo]`)).toBe(false)

    await mount(<AdminBillingCustomerScreen {...customerProps([])} />)
    expect(has(`[data-e2e=admin-billing-handed-over]`)).toBe(false)
  })

  // https://github.com/spy4x/seed/issues/1899
  describe(`the handed-over notice`, () => {
    const ada = { id: 3, name: `Grace Hopper`, email: `grace@old.test` }
    const noticeText = async (overrides: Partial<AdminBillingCustomer>) => {
      const handedOver = detail({ customer: customer({ handedOver: true, ...overrides }) })
      await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: handedOver })} />)
      // Drop the invisible marks that keep a name in its own text direction.
      return find(`[data-e2e=admin-billing-handed-over]`).textContent!.replace(
        /[\u2068\u2069]/g,
        ``,
      )
    }

    it(`shows no notice for a subscription that was not handed over`, async () => {
      await mount(<AdminBillingCustomerScreen {...customerProps([])} />)
      expect(has(`[data-e2e=admin-billing-handed-over]`)).toBe(false)
    })

    it(`names the previous owner by name and email while the subscription lives`, async () => {
      const text = await noticeText({ previousOwner: ada })
      expect(text).toContain(`Grace Hopper (grace@old.test), the group's previous owner, pays`)
    })

    it(`says the previous owner's account is deleted while the subscription lives`, async () => {
      const text = await noticeText({ previousOwner: null })
      expect(text).toContain(`whose account is now deleted, pays for this subscription`)
    })

    it(`speaks in the past for a cancelled subscription, naming the previous owner`, async () => {
      const text = await noticeText({ status: BillingStatus.Canceled, previousOwner: ada })
      expect(text).toContain(
        `belonged to Grace Hopper (grace@old.test), the group's previous owner`,
      )
      expect(text).not.toContain(`pays for`)
    })

    it(`speaks in the past for a cancelled subscription whose previous owner is deleted`, async () => {
      const text = await noticeText({ status: BillingStatus.Canceled, previousOwner: null })
      expect(text).toContain(`belonged to the group's previous owner, whose account is now deleted`)
    })

    it(`shows only the email for a previous owner with no name, and only the name with no email`, async () => {
      expect(await noticeText({ previousOwner: { ...ada, name: `` } })).toContain(
        `grace@old.test, the group's previous owner`,
      )
      const nameOnly = await noticeText({ previousOwner: { ...ada, email: null } })
      expect(nameOnly).toContain(`Grace Hopper, the group's previous owner`)
      expect(nameOnly).not.toContain(`(`)
    })

    it(`keeps the previous owner untranslated and lets a long address wrap`, async () => {
      await noticeText({ previousOwner: ada })
      const owner = find(`[data-e2e=admin-billing-handed-over] bdi`)
      expect(owner.textContent).toBe(`Grace Hopper (grace@old.test)`)
      expect(owner.getAttribute(`translate`)).toBe(`no`)
      expect(owner.closest(`.wrap-anywhere`)).not.toBe(null)
    })
  })

  it(`draws the page's standing notices without a live region`, async () => {
    const standing = detail({
      operatorIsMember: true,
      customer: customer({ handedOver: true, groupDeletedAt: `2026-10-01T00:00:00.000Z` }),
    })
    await mount(<AdminBillingCustomerScreen {...customerProps([], { detail: standing })} />)
    for (const name of [`member`, `handed-over`, `deleted-notice`]) {
      const notice = find(`[data-e2e=admin-billing-${name}]`)
      expect(notice.getAttribute(`role`)).toBe(null)
      expect(notice.getAttribute(`aria-live`)).toBe(null)
    }
  })

  it(`confirms only the remaining refund and keeps the original payment in history`, async () => {
    const calls: unknown[][] = []
    const partial = { ...payment, id: `pi_partial`, amount: 900, amountRefunded: 325 }
    const props = customerProps(calls, {
      operator: supervisor,
      dialog: `refund`,
      payment: { payment: partial, error: null },
    })
    await mount(<AdminBillingCustomerScreen {...props} />)
    expect(item(`refund`).disabled).toBe(false)
    expect(find(`[data-e2e=admin-billing-payment]`).textContent).toContain(`€9.00`)
    const dialog = find(`[data-e2e=admin-billing-dialog]`)
    expect(dialog.textContent).toContain(`Refund €5.75 to Acme Studio?`)
    expect(dialog.textContent).toContain(`Stripe returns the €5.75`)
    expect(find(`[data-e2e=admin-billing-action-submit]`).textContent).toBe(`Refund €5.75`)
    find<HTMLInputElement>(`[data-e2e=admin-billing-note]`).value = ` ticket 4411 `
    await submit(`[data-e2e=admin-billing-action-submit]`)
    expect(calls).toEqual([[`action`, {
      kind: `refund`,
      paymentId: `pi_partial`,
      note: `ticket 4411`,
    }]])
  })

  it(`hides the refund action after a full refund`, async () => {
    const refunded = { ...payment, amountRefunded: payment.amount, refunded: true }
    const props = customerProps([], {
      operator: supervisor,
      payment: { payment: refunded, error: null },
    })
    await mount(<AdminBillingCustomerScreen {...props} />)
    expect(has(`[data-e2e=admin-billing-open-refund]`)).toBe(false)
  })

  it(`names the amount in the refund's title and button, and sends the payment it showed`, async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps(calls, { operator: supervisor, dialog: `refund` })}
      />,
    )
    const dialog = find(`[data-e2e=admin-billing-dialog]`)
    expect(dialog.textContent).toContain(`Refund €36.00 to Acme Studio?`)
    expect(find(`[data-e2e=admin-billing-action-submit]`).textContent).toBe(`Refund €36.00`)
    find<HTMLInputElement>(`[data-e2e=admin-billing-note]`).value = ` ticket 4411 `
    await submit(`[data-e2e=admin-billing-action-submit]`)
    expect(calls).toEqual([[`action`, { kind: `refund`, paymentId: `pi_1`, note: `ticket 4411` }]])
  })

  it(`cancels at the period's end by default, and keeps "now" from an operator`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminBillingCustomerScreen {...customerProps(calls, { dialog: `cancel` })} />)
    const now = find<HTMLInputElement>(`[data-e2e=admin-billing-dialog] input[value=now]`)
    expect(now.disabled).toBe(true)
    expect(find(`[data-e2e=admin-billing-dialog]`).textContent).toContain(
      `At the end of the period, on ${day(`2026-11-12T12:00:00.000Z`)}`,
    )
    await submit(`[data-e2e=admin-billing-action-submit]`)
    expect(calls).toEqual([[`action`, { kind: `cancel`, when: `period_end`, note: `` }]])
  })

  it(`promises a past-due group its plan only until the grace end the status line shows`, async () => {
    const calls: unknown[][] = []
    // Past due since Oct 13 with 7 days of grace: Pro until Oct 20, long before the period's end.
    const pastDue = customer({
      status: BillingStatus.PastDue,
      pastDueSince: `2026-10-13T12:00:00.000Z`,
    })
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps(calls, { dialog: `cancel`, detail: detail({ customer: pastDue }) })}
      />,
    )
    const graceEnd = day(`2026-10-20T12:00:00.000Z`)
    expect(find(`[data-e2e=admin-billing-status]`).textContent).toContain(
      `Plan kept until ${graceEnd}`,
    )
    const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
    expect(dialog).toContain(`Acme Studio keeps Pro until ${graceEnd} and won't be charged again.`)
    expect(dialog).not.toContain(`keeps Pro until then`)
  })

  const inGrace = customer({
    status: BillingStatus.PastDue,
    pastDueSince: `2026-10-16T12:00:00.000Z`,
    currentPeriodEnd: `2026-10-16T12:00:00.000Z`,
  })
  for (const currentPeriodEnd of [inGrace.currentPeriodEnd, NOW.toISOString()]) {
    it(`keeps grace when the period ended at ${currentPeriodEnd} without cancellation`, async () => {
      const props = customerProps([], {
        dialog: `cancel`,
        operator: supervisor,
        detail: detail({ customer: { ...inGrace, currentPeriodEnd } }),
      })
      await mount(<AdminBillingCustomerScreen {...props} />)
      const graceEnd = day(`2026-10-23T12:00:00.000Z`)
      expect(find(`[data-e2e=admin-billing-status]`).textContent).toContain(
        `Plan kept until ${graceEnd}`,
      )
      const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
      expect(dialog).toContain(
        `Acme Studio keeps Pro until ${graceEnd} and won't be charged again.`,
      )
      expect(dialog).toContain(`At the end of the period`)
      expect(dialog).not.toContain(`At the end of the period, on`)
      expect(dialog).toContain(`The owner can renew`)
      expect(dialog).toContain(`moves to Free right away`)
    })
  }

  it(`does not say a past period is already on Free when cancel_at is still in the future`, async () => {
    const cancelAt = `2026-12-24T12:00:00.000Z`
    const props = customerProps([], {
      dialog: `cancel`,
      operator: supervisor,
      detail: detail({
        customer: customer({ currentPeriodEnd: `2026-10-16T12:00:00.000Z`, cancelAt }),
      }),
    })
    await mount(<AdminBillingCustomerScreen {...props} />)
    const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
    expect(dialog).not.toContain(`is already on Free`)
    expect(dialog).toContain(`keeps Pro until ${day(cancelAt)}`)
  })

  it(`shows Free when a scheduled cancellation cut grace short`, async () => {
    for (
      const ending of [
        { cancelAtPeriodEnd: true },
        { cancelAtPeriodEnd: false, cancelAt: inGrace.currentPeriodEnd },
      ]
    ) {
      const props = customerProps([], {
        dialog: `cancel`,
        operator: supervisor,
        detail: detail({ customer: { ...inGrace, ...ending } }),
      })
      await mount(<AdminBillingCustomerScreen {...props} />)
      expect(find(`[data-e2e=admin-billing-status]`).textContent).toContain(`On Free since`)
      const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
      expect(dialog).toContain(`Already set to end then.`)
      expect(dialog).toContain(`is already on Free. The current period isn't refunded.`)
    }
  })

  const grace = customer({
    status: BillingStatus.PastDue,
    pastDueSince: `2026-10-10T12:00:00.000Z`,
  })
  for (const [state, now] of [[`at`, NOW], [`after`, new Date(+NOW + 1)]] as const) {
    it(`says both cancellation choices leave the group on Free ${state} grace expiry`, async () => {
      const props = customerProps([], {
        dialog: `cancel`,
        operator: supervisor,
        detail: detail({ customer: grace }),
        now,
      })
      await mount(<AdminBillingCustomerScreen {...props} />)
      expect(find(`[data-e2e=admin-billing-status]`).textContent).toContain(`On Free since`)
      const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
      expect(dialog).toContain(`Acme Studio is already on Free and won't be charged again.`)
      expect(dialog).not.toContain(`keeps Pro`)
      expect(dialog).not.toContain(`The owner can renew`)
      expect(dialog).not.toContain(`moves to Free`)
      expect(dialog).toContain(
        `\u2068Acme Studio\u2069 is already on Free. The current period isn't refunded. Refund it separately if needed. The owner isn't notified.`,
      )
    })
  }

  for (
    const [state, subscription] of [
      [`just before grace expires`, grace],
      [`during a trial`, customer({ status: BillingStatus.Trialing, trialEnd: NOW.toISOString() })],
      [`during a paid period`, customer()],
      [`without a period end`, customer({ currentPeriodEnd: null })],
    ] as const
  ) {
    it(`explains renewal and immediate loss of access ${state}`, async () => {
      const props = customerProps([], {
        dialog: `cancel`,
        operator: supervisor,
        detail: detail({ customer: subscription }),
        now: new Date(+NOW - 1),
      })
      await mount(<AdminBillingCustomerScreen {...props} />)
      const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
      expect(dialog).toContain(`Acme Studio keeps Pro until`)
      expect(dialog).toContain(`The owner can renew`)
      expect(dialog).toContain(`moves to Free right away`)
    })
  }

  it(`keeps the disabled choice reasons when grace expires`, async () => {
    const props = customerProps([], {
      dialog: `cancel`,
      detail: detail({ customer: { ...grace, cancelAtPeriodEnd: true } }),
    })
    await mount(<AdminBillingCustomerScreen {...props} />)
    const dialog = find(`[data-e2e=admin-billing-dialog]`).textContent
    expect(dialog).toContain(`Already set to end then.`)
    expect(dialog).toContain(`Needs a supervisor`)
  })

  it(`offers the lengths as choice chips, shows the new end as one changes, and sends it`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminBillingCustomerScreen {...customerProps(calls, { dialog: `time` })} />)
    // Active until Nov 12: the time at no charge starts after the paid period.
    expect(find(`[data-e2e=admin-billing-until]`).textContent).toContain(
      `until ${day(`2026-12-12T12:00:00.000Z`)}`,
    )
    // Drawn as choice chips that share one name: each radio hides inside a chip a thumb can hit.
    const lengths = [
      ...find(`[data-e2e=admin-billing-length]`).querySelectorAll<HTMLInputElement>(`input`),
    ]
    expect(lengths.length).toBeGreaterThan(1)
    expect(lengths.every((radio) => radio.className === `sr-only` && radio.name === `length`))
      .toBe(true)
    expect(
      [...find(`[data-e2e=admin-billing-length]`).querySelectorAll(`label`)]
        .every((label) => label.className.includes(`min-h-11`)),
    ).toBe(true)
    const week = find<HTMLInputElement>(`[data-e2e=admin-billing-dialog] input[value='7d']`)
    await act(() => {
      week.checked = true
      week.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
    })
    expect(find(`[data-e2e=admin-billing-until]`).textContent).toContain(
      `until ${day(`2026-11-19T12:00:00.000Z`)}`,
    )
    await submit(`[data-e2e=admin-billing-action-submit]`)
    expect(calls).toEqual([[`action`, { kind: `time`, length: `7d`, note: `` }]])
  })

  it(`says the result is unknown when no clear answer came, and never that nothing changed`, async () => {
    const message = `Could not reach the server, so we cannot tell whether this happened.`
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps([], {
          operator: supervisor,
          dialog: `refund`,
          actionError: { message, unknown: true },
        })}
      />,
    )
    const error = find(`[data-e2e=admin-billing-dialog-error]`).textContent
    expect(error).toContain(`Result unknown`)
    expect(error).toContain(message)
    expect(find(`[data-e2e=admin-billing-dialog]`).textContent).not.toContain(`Nothing changed`)
  })

  it(`waits for Stripe after an action, then points to Stripe`, async () => {
    await mount(
      <AdminBillingCustomerScreen {...customerProps([], { waiting: { timedOut: false } })} />,
    )
    expect(find(`[data-e2e=admin-billing-waiting]`).textContent).toContain(
      `once Stripe confirms`,
    )
    await mount(
      <AdminBillingCustomerScreen {...customerProps([], { waiting: { timedOut: true } })} />,
    )
    expect(find(`[data-e2e=admin-billing-waiting]`).textContent).toContain(
      `Stripe has not confirmed yet`,
    )
  })

  it(`still shows the stored subscription when Stripe gives no payment, with a retry`, async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps(calls, {
          payment: { payment: undefined, error: `Stripe did not answer.` },
        })}
      />,
    )
    expect(find(`[data-e2e=admin-billing-summary]`).textContent).toContain(`Pro, 4 members`)
    await press(`[data-e2e=admin-billing-payment-error]`, `Try again`)
    expect(calls).toEqual([[`retry payment`]])
  })

  it(`shows a loading state, then the API's message with a retry when it fails`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminBillingCustomerScreen {...customerProps(calls, { detail: null })} />)
    expect(has(`[role=status][aria-label="Loading the group's billing"]`)).toBe(true)
    await mount(
      <AdminBillingCustomerScreen
        {...customerProps(calls, { detail: null, error: `This group has no subscription` })}
      />,
    )
    expect(find(`[data-e2e=admin-billing-customer-error]`).textContent).toContain(
      `This group has no subscription`,
    )
    await press(`[data-e2e=admin-billing-customer-error]`, `Try again`)
    expect(calls).toEqual([[`retry`]])
  })
})

function neverPaidGroup(overrides: Partial<AdminNeverPaidGroup> = {}): AdminNeverPaidGroup {
  return {
    groupId: GROUP_ID,
    groupName: `Acme Studio`,
    owner: { id: 7, name: `Ada Lovelace`, email: `ada@acme.test` },
    createdAt: `2026-10-16T09:00:00.000Z`,
    ...overrides,
  }
}

function neverPaidProps(calls: unknown[][], props: Partial<AdminNeverPaidScreenProps> = {}) {
  return {
    list: { enabled: true, groups: [neverPaidGroup()], total: 26, page: 1, pageSize: 25 },
    pending: false,
    error: null,
    onPage: (page) => void calls.push([`page`, page]),
    onRetry: () => void calls.push([`retry`]),
    ...props,
  } satisfies AdminNeverPaidScreenProps
}

describe(`the groups that never paid`, () => {
  it(`is linked from the billing list while billing is on`, async () => {
    await mount(<AdminBillingListScreen {...listProps([])} />)
    const link = find(`[data-e2e=admin-billing-never-paid]`)
    expect(link.getAttribute(`href`)).toBe(`/billing/never-paid`)
    expect(link.textContent).toBe(`Never paid`)
    await mount(<AdminBillingListScreen {...listProps([], { list: { enabled: false } })} />)
    expect(has(`[data-e2e=admin-billing-never-paid]`)).toBe(false)
  })

  it(`lists each group with its owner and the day it was made, linked to the group's page`, async () => {
    await mount(<AdminNeverPaidScreen {...neverPaidProps([])} />)
    expect(find(`[data-e2e=admin-never-paid-count]`).textContent).toBe(`26 groups`)
    const row = find(`[data-e2e=admin-never-paid-list] tbody tr`)
    expect(row.querySelector(`a`)?.getAttribute(`href`)).toBe(`/groups/${GROUP_ID}`)
    expect(row.textContent).toContain(`Acme Studio`)
    expect(row.textContent).toContain(`Ada Lovelace`)
    expect(row.textContent).toContain(`ada@acme.test`)
    expect(row.textContent).toContain(day(`2026-10-16T09:00:00.000Z`))
  })

  it(`says every group has paid when none is left, and that billing is off under an h2`, async () => {
    await mount(
      <AdminNeverPaidScreen
        {...neverPaidProps([], {
          list: { enabled: true, groups: [], total: 0, page: 1, pageSize: 25 },
        })}
      />,
    )
    expect(find(`[data-e2e=admin-never-paid-list]`).textContent).toContain(
      `Every group has paid at least once.`,
    )
    await mount(<AdminNeverPaidScreen {...neverPaidProps([], { list: { enabled: false } })} />)
    expect(find(`[data-e2e=admin-never-paid-off]`).textContent).toContain(`Billing is off`)
    expect(has(`[data-e2e=admin-never-paid-list]`)).toBe(false)
    // The page's h1 is the only heading above it, so the empty state is an h2.
    expect([...document.querySelectorAll(`h1, h2, h3, h4`)].map((h) => h.tagName)).toEqual([
      `H1`,
      `H2`,
    ])
  })

  it(`says the list could not be read, in plain words, and reads it again on Try again`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminNeverPaidScreen {...neverPaidProps(calls, { list: null, error: `boom` })} />)
    const error = find(`[data-e2e=admin-never-paid-error]`).textContent
    expect(error).toContain(ADMIN_ENGLISH.t(`AdminNeverPaid.listError`))
    expect(error).not.toContain(`boom`)
    await press(`[data-e2e=admin-never-paid-error]`, `Try again`)
    expect(calls).toEqual([[`retry`]])
  })
})

describe("the billing screens in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminBillingListScreen {...listProps([])} />
        <AdminBillingCustomerScreen {...customerProps([], { dialog: `cancel` })} />
        <AdminBillingCustomerScreen {...customerProps([], { dialog: `time` })} />
        <AdminBillingCustomerScreen
          {...customerProps([], { operator: supervisor, dialog: `refund` })}
        />
        <AdminBillingListScreen
          {...listProps([], {
            list: page([customer({ period: BillingPeriod.Yearly })]),
            plans: YEARLY_PLANS,
          })}
        />
        <AdminBillingCustomerScreen
          {...customerProps([], {
            dialog: `time`,
            detail: detail({ customer: customer({ period: BillingPeriod.Yearly }) }),
            plans: YEARLY_PLANS,
          })}
        />
        <AdminNeverPaidScreen {...neverPaidProps([])} />
        <AdminNeverPaidScreen
          {...neverPaidProps([], {
            list: { enabled: true, groups: [], total: 0, page: 1, pageSize: 25 },
          })}
        />
        <AdminNeverPaidScreen {...neverPaidProps([], { list: null, error: `boom` })} />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(document.body, [`Acme Studio`, `Ada Lovelace`, `ada@acme.test`, `October`]),
    ).toEqual([])
  })
})
