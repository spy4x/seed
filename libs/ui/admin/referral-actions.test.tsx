/**
 * Refusing and revoking a referral on the admin group page and the customer's billing page, driven
 * in a happy-dom page: who gets the action, what the dialog sends and refuses, and how the reason
 * and the credits of each referral read.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import {
  type AdminBillingDetail,
  type AdminReferral,
  BillingPeriod,
  BillingStatus,
  PRO_PLAN_ID,
  ReferralCreditState,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { type AdminGroupDetail, type AdminGroupMember, GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import {
  AdminBillingCustomerScreen,
  type AdminBillingCustomerScreenProps,
} from "./billing-detail.tsx"
import { AdminGroupScreen, type AdminGroupScreenProps } from "./groups-detail.tsx"
import { type AdminReferralActions, AdminReferralsSection } from "./referrals.tsx"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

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
async function mount(node: VNode, t = ADMIN_ENGLISH): Promise<void> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() => render(<I18nContext.Provider value={t}>{node}</I18nContext.Provider>, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const has = (selector: string) => document.querySelector(selector) !== null

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function submit(): Promise<void> {
  const form = find(SUBMIT).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    // `EnhancedForm` calls `onSubmit` from a promise.
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
  })
}

/** Sets the reason to `value`, as typing does. */
async function typeReason(value: string): Promise<void> {
  const field = find<HTMLInputElement>(REASON_FIELD)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

/** The element's words without the marks that isolate a name or an amount. */
const words = (selector: string) => find(selector).textContent!.replaceAll(/[\u2068\u2069]/g, ``)

const REFUSE = `[data-e2e=admin-referral-refuse]`
const REVOKE = `[data-e2e=admin-referral-revoke]`
const DIALOG = `[data-e2e=admin-referral-dialog]`
const REASON_FIELD = `[data-e2e=admin-referral-action-reason]`
const SUBMIT = `[data-e2e=admin-referral-action-submit]`

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const OTHER_ID = `0199c3a0-0000-7000-8000-000000000002`
const REFERRAL_ID = `0199c3a0-0000-7000-8000-000000000003`
const CREATED = `2026-10-20T10:00:00.000Z`

function referral(status: ReferralStatus, extra: Partial<AdminReferral> = {}): AdminReferral {
  return {
    id: REFERRAL_ID,
    groupId: OTHER_ID,
    name: `Globex`,
    status,
    reason: null,
    credits: [],
    createdAt: CREATED,
    ...extra,
  }
}

const one = (entry: AdminReferral) => ({ referredBy: null, referrals: [entry] })
const pending = one(referral(ReferralStatus.Pending))
const operator = { id: 7, role: UserRole.OPERATOR }
const viewer = { id: 7, role: UserRole.VIEWER }

const owner: AdminGroupMember = {
  id: 42,
  name: `Ada Lovelace`,
  email: `ada@example.com`,
  role: GroupRole.OWNER,
  userRole: UserRole.VIEWER,
  blocked: false,
  guest: false,
  waiting: false,
  joinedAt: CREATED,
}

const group: AdminGroupDetail = {
  group: {
    id: GROUP_ID,
    name: `Family`,
    emoji: null,
    timeZone: `Europe/Berlin`,
    color: null,
    owner: { id: owner.id, name: owner.name, email: owner.email },
    memberCount: 1,
    noteCount: 0,
    planId: `free`,
    planOwned: false,
    createdAt: CREATED,
    lastActivityAt: null,
    deletedAt: null,
  },
  counts: { notes: 0, deletedNotes: 0, tags: 0, pendingInvitations: 0, files: 0, fileBytes: 0 },
  billing: null,
  purchases: [],
  referrals: pending,
  members: [owner],
  invitations: [],
  activity: [],
  exports: [],
  exportsMore: false,
  imported: null,
}

const customer: AdminBillingDetail = {
  customer: {
    groupId: GROUP_ID,
    groupName: `Family`,
    groupDeletedAt: null,
    owner: { id: owner.id, name: owner.name, email: owner.email },
    planId: PRO_PLAN_ID,
    status: BillingStatus.Active,
    quantity: 1,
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
    updatedAt: CREATED,
  },
  customerSince: null,
  providerUrl: null,
  history: [],
  operatorIsMember: false,
  graceDays: 7,
  gift: null,
  purchases: [],
  referrals: pending,
}

const noop = () => {}

function groupProps(extra: Partial<AdminGroupScreenProps> = {}): AdminGroupScreenProps {
  return {
    detail: group,
    error: null,
    files: null,
    filesError: null,
    filesRefused: false,
    fileFilter: { query: ``, page: 1 },
    onFileFilter: noop,
    onRetryFiles: noop,
    onDownloadFile: noop,
    fileNotice: null,
    operator,
    tab: `members`,
    onTab: noop,
    dialog: null,
    onOpenDialog: noop,
    onCloseDialog: noop,
    actionError: null,
    pending: false,
    onAction: noop,
    billingOn: true,
    demoAdmin: false,
    ...extra,
  }
}

function customerProps(
  extra: Partial<AdminBillingCustomerScreenProps> = {},
): AdminBillingCustomerScreenProps {
  return {
    detail: customer,
    error: null,
    payment: { payment: null, error: null },
    operator,
    now: new Date(`2026-10-25T10:00:00.000Z`),
    onRetry: noop,
    onRetryPayment: noop,
    dialog: null,
    onOpenDialog: noop,
    onCloseDialog: noop,
    actionError: null,
    pending: false,
    onAction: noop,
    waiting: null,
    demoAdmin: false,
    plans: TEST_PLANS,
    ...extra,
  }
}

function actions(calls: unknown[][], extra: Partial<AdminReferralActions> = {}) {
  return {
    dialog: null,
    error: null,
    pending: false,
    onOpen: (dialog) => void calls.push([`open`, dialog]),
    onAction: (decision) => void calls.push([`action`, decision]),
    onClose: () => void calls.push([`close`]),
    ...extra,
  } satisfies AdminReferralActions
}

const refusing = {
  kind: `referral`,
  action: `refuse`,
  referralId: REFERRAL_ID,
  group: `Globex`,
} as const

describe(`who may refuse or revoke a referral`, () => {
  it(`offers the group page's action to an operator outside the group while billing is on`, async () => {
    await mount(<AdminGroupScreen {...groupProps()} />)
    expect(has(REFUSE)).toBe(true)

    const me = { ...owner, id: operator.id, role: GroupRole.EDITOR }
    const ownerIsMe = { ...group.group, owner: { ...group.group.owner, id: operator.id } }
    for (
      const extra of [
        { operator: viewer },
        { billingOn: false },
        { demoAdmin: true },
        { demoAdmin: undefined },
        { detail: { ...group, members: [owner, me] } },
        { detail: { ...group, group: ownerIsMe } },
      ]
    ) {
      await mount(<AdminGroupScreen {...groupProps(extra)} />)
      expect(has(REFUSE)).toBe(false)
      expect(has(`[data-e2e=admin-referral]`)).toBe(true)
    }
  })

  it(`offers the customer page's action to an operator outside the group`, async () => {
    await mount(<AdminBillingCustomerScreen {...customerProps()} />)
    expect(has(REFUSE)).toBe(true)

    for (
      const extra of [
        { operator: viewer },
        { demoAdmin: true },
        { demoAdmin: undefined },
        { detail: { ...customer, operatorIsMember: true } },
      ]
    ) {
      await mount(<AdminBillingCustomerScreen {...customerProps(extra)} />)
      expect(has(REFUSE)).toBe(false)
      expect(has(`[data-e2e=admin-referral]`)).toBe(true)
    }
  })

  it(`opens one dialog, the referral's own, on both pages`, async () => {
    await mount(<AdminGroupScreen {...groupProps({ dialog: refusing })} />)
    expect(document.querySelectorAll(`dialog`)).toHaveLength(1)
    expect(has(DIALOG)).toBe(true)
    await act(() => render(null, root!))

    const actionError = { message: `The referral changed. Reload the page.`, unknown: false }
    await mount(
      <AdminBillingCustomerScreen {...customerProps({ dialog: refusing, actionError })} />,
    )
    expect(document.querySelectorAll(`dialog`)).toHaveLength(1)
    expect(words(DIALOG)).toContain(actionError.message)
  })
})

describe(`the referral's action`, () => {
  it(`refuses only a pending referral and revokes only a rewarded one, whichever group referred`, async () => {
    const offered: Record<ReferralStatus, string[]> = {
      [ReferralStatus.Pending]: [`refuse`],
      [ReferralStatus.Rewarded]: [`revoke`],
      [ReferralStatus.Refused]: [],
      [ReferralStatus.Revoked]: [],
    }
    for (const status of [1, 2, 3, 4] as ReferralStatus[]) {
      const entry = referral(status)
      for (const referrals of [one(entry), { referredBy: entry, referrals: [] }]) {
        const calls: unknown[][] = []
        await mount(<AdminReferralsSection referrals={referrals} actions={actions(calls)} />)
        for (const [action, selector] of [[`refuse`, REFUSE], [`revoke`, REVOKE]]) {
          const shown = offered[status].includes(action)
          expect(has(selector)).toBe(shown)
          if (!shown) continue
          await click(selector)
          expect(calls).toEqual([[`open`, { ...refusing, action }]])
          expect(find(selector).getAttribute(`aria-label`)).toContain(`\u2068Globex\u2069`)
        }
      }
    }
  })

  it(`asks for a reason before it sends, and sends it trimmed`, async () => {
    const calls: unknown[][] = []
    const props = actions(calls, { dialog: refusing })
    await mount(<AdminReferralsSection referrals={pending} actions={props} />)
    expect(words(DIALOG)).toContain(`Refuse the referral with Globex?`)
    expect(words(DIALOG)).toContain(`A credit already sent to Stripe still arrives.`)

    await typeReason(`   `)
    await submit()
    expect(calls).toEqual([])
    expect(words(DIALOG)).toContain(`Say why you are doing this.`)
    expect(document.activeElement === find(REASON_FIELD)).toBe(true)

    await typeReason(` Same person `)
    await submit()
    expect(calls).toEqual([[`action`, { ...refusing, reason: `Same person` }]])
  })

  it(`says a revoked credit stays, and why the API refused`, async () => {
    const props = actions([], {
      dialog: { ...refusing, action: `revoke` },
      error: `The referral changed. Reload the page.`,
    })
    await mount(<AdminReferralsSection referrals={pending} actions={props} />)
    expect(words(DIALOG)).toContain(`Revoke the referral with Globex?`)
    expect(words(DIALOG)).toContain(`No money is taken back`)
    expect(words(`[data-e2e=admin-referral-dialog-error]`)).toContain(props.error!)
  })

  it(`moves focus to the section's heading when the answer takes the button away`, async () => {
    await mount(
      <AdminReferralsSection
        referrals={pending}
        actions={actions([], { dialog: refusing })}
      />,
    )
    const refused = one(referral(ReferralStatus.Refused, { reason: `Same person` }))
    await mount(<AdminReferralsSection referrals={refused} actions={actions([])} />)
    expect(document.activeElement === find(`#admin-referrals`)).toBe(true)
  })
})

describe(`a referral's reason and credits`, () => {
  it(`reads the worker's code as words and an operator's reason as written, isolated`, async () => {
    const reasons = [
      [`payment_refunded`, `The payment was refunded`],
      [`payment_disputed`, `The payment was disputed`],
      [`same_card`, `Both groups paid with the same card`],
      [`نفس الشخص`, `نفس الشخص`],
      [`constructor`, `constructor`],
    ]
    for (const [reason, shown] of reasons) {
      const entry = referral(ReferralStatus.Refused, { reason })
      await mount(<AdminReferralsSection referrals={one(entry)} />)
      const cell = find(`[data-e2e=admin-referral-reason]`)
      expect(cell.textContent).toBe(shown)
      expect(cell.querySelector(`bdi`) !== null).toBe(reason === shown)
    }
    await mount(<AdminReferralsSection referrals={pending} />)
    expect(has(`[data-e2e=admin-referral-reason]`)).toBe(false)
  })

  it(`shows how far each credit got, and what to do about a failed one`, async () => {
    const credit = { amount: 900, currency: `EUR` }
    const entry = referral(ReferralStatus.Rewarded, {
      credits: [
        { ...credit, side: ReferralSide.Friend, state: ReferralCreditState.Granted },
        {
          ...credit,
          side: ReferralSide.Referrer,
          state: ReferralCreditState.Failed,
          customerId: `cus_42`,
        },
      ],
    })
    await mount(<AdminReferralsSection referrals={one(entry)} />)
    expect([...document.querySelectorAll(`dt`)].map((term) => term.textContent)).toEqual([
      `Credit for the new group`,
      `Credit for the referring group`,
    ])
    expect(words(`[data-e2e=admin-referral-credit]`)).toBe(`€9.00 given`)
    const help = words(`[data-e2e=admin-referral-credit-help]`)
    expect(document.querySelectorAll(`[data-e2e=admin-referral-credit-help]`)).toHaveLength(1)
    expect(help).toContain(`cus_42`)
    expect(help).toContain(`Referral reward ${REFERRAL_ID}`)
    expect(help).toContain(`add €9.00 by hand`)

    const sent = { ...credit, side: ReferralSide.Friend, state: ReferralCreditState.Sent }
    await mount(<AdminReferralsSection referrals={one({ ...entry, credits: [sent] })} />)
    expect(words(`[data-e2e=admin-referral-credit]`))
      .toBe(`€9.00 sent to Stripe, not confirmed yet`)
  })

  it(`translates every word of the rows and the dialogs`, async () => {
    const failed = {
      side: ReferralSide.Friend,
      amount: 900,
      currency: `EUR`,
      state: ReferralCreditState.Failed,
      customerId: `cus_42`,
    }
    const entry = referral(ReferralStatus.Rewarded, { reason: `same_card`, credits: [failed] })
    for (const action of [`refuse`, `revoke`] as const) {
      await mount(
        <AdminReferralsSection
          referrals={{ referredBy: referral(ReferralStatus.Pending), referrals: [entry] }}
          actions={actions([], { dialog: { ...refusing, action } })}
        />,
        ADMIN_PSEUDO,
      )
      expect(englishLeft(document.body, [`Globex`, `cus_42`, `Referral reward ${REFERRAL_ID}`]))
        .toEqual([])
      await act(() => render(null, root!))
    }
  })
})
