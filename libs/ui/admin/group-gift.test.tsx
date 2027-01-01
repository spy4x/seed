/**
 * A gift of the paid plan on the admin group page, driven in a browser DOM (happy-dom): who sees
 * the gift and which of "Give the paid plan free" and "End the gift" the menu offers, what each
 * dialog sends, and what it refuses before sending.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import { type AdminBillingGift, BillingStatus, type Plan, PlanSubject } from "@domain/billing"
import { type AdminGroupDetail, type AdminGroupMember, GroupRole } from "@domain/groups"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { UserRole } from "@domain/identity"
import { AdminGroupScreen, type AdminGroupScreenProps } from "./groups-detail.tsx"
import { ADMIN_PSEUDO, englishLeft, ZONE_LABEL } from "../shell/i18n-testing.ts"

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

const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `Asia/Bangkok`, hourCycle: null })

async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() =>
    render(<FormatContext.Provider value={FORMAT}>{node}</FormatContext.Provider>, root!)
  )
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

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest(`form`)!
  // `EnhancedForm` calls `onSubmit` from a promise: wait out the microtasks, not a timer, which a
  // test that fakes the clock would never see fire.
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
  })
}

/** Sets the field `selector` to `value`, as typing does. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const owner: AdminGroupMember = {
  id: 42,
  name: `Ada Lovelace`,
  email: `ada@example.com`,
  role: GroupRole.OWNER,
  userRole: UserRole.VIEWER,
  blocked: false,
  guest: false,
  waiting: false,
  joinedAt: `2026-10-01T10:00:00.000Z`,
}

const detail: AdminGroupDetail = {
  group: {
    id: GROUP_ID,
    name: `Family`,
    emoji: null,
    timeZone: `Europe/Berlin`,
    color: null,
    owner: { id: 42, name: `Ada Lovelace`, email: `ada@example.com` },
    memberCount: 1,
    noteCount: 0,
    planId: `free`,
    planOwned: false,
    createdAt: `2026-10-01T10:00:00.000Z`,
    lastActivityAt: null,
    deletedAt: null,
  },
  counts: { notes: 0, deletedNotes: 0, tags: 0, pendingInvitations: 0, files: 0, fileBytes: 0 },
  billing: null,
  purchases: [],
  referrals: { referredBy: null, referrals: [] },
  members: [owner],
  invitations: [],
  activity: [],
  exports: [],
  exportsMore: false,
  imported: null,
}

const gift: AdminBillingGift = {
  id: `0199c3a0-0000-7000-8000-000000000009`,
  planId: `pro`,
  reason: `Family and friends`,
  givenBy: `Olga Operator`,
  givenAt: `2026-10-20T10:00:00.000Z`,
  endsAt: `2027-01-14T17:00:00.000Z`,
}

const viewer = { id: 7, role: UserRole.VIEWER }
const operator = { id: 7, role: UserRole.OPERATOR }
const supervisor = { id: 7, role: UserRole.SUPERVISOR }

const GIVE = `[data-e2e=admin-group-gift-open]`
const END = `[data-e2e=admin-group-end-gift-open]`
const FACT = `[data-e2e=admin-group-gift]`

function props(calls: unknown[][], extra: Partial<AdminGroupScreenProps> = {}) {
  return {
    detail,
    error: null,
    files: null,
    filesError: null,
    filesRefused: false,
    fileFilter: { query: ``, page: 1 },
    onFileFilter: () => {},
    onRetryFiles: () => {},
    onDownloadFile: () => {},
    fileNotice: null,
    operator: supervisor,
    tab: `members`,
    onTab: () => {},
    dialog: null,
    onOpenDialog: (dialog) => void calls.push([`open`, dialog]),
    onCloseDialog: () => void calls.push([`close`]),
    actionError: null,
    pending: false,
    onAction: (action) => void calls.push([`action`, action]),
    gift: null,
    demoAdmin: false,
    plans: TEST_PLANS,
    ...extra,
  } satisfies AdminGroupScreenProps
}

describe(`the gift on the admin group page`, () => {
  it(`keeps gift facts but hides both actions for the public demo and an unknown account`, async () => {
    for (const demoAdmin of [true, undefined]) {
      await mount(<AdminGroupScreen {...props([], { demoAdmin })} />)
      expect(has(GIVE)).toBe(false)
      await mount(<AdminGroupScreen {...props([], { demoAdmin, gift })} />)
      expect(has(FACT)).toBe(true)
      expect(has(END)).toBe(false)
    }
  })

  it(`uses the notice foreground for all gift labels in dark mode`, async () => {
    await mount(<AdminGroupScreen {...props([], { gift })} />)
    expect(find(FACT).querySelectorAll(`dt:not(.text-muted)`).length).toBe(3)
  })

  it(`allows unbroken gift reasons and operator names to wrap within the facts grid`, async () => {
    const long = `ع`.repeat(200)
    await mount(
      <AdminGroupScreen {...props([], { gift: { ...gift, reason: long, givenBy: long } })} />,
    )
    const facts = find(FACT)
    expect(Array.from(facts.querySelectorAll(`dl.wrap-anywhere dd bdi`), (el) => el.textContent))
      .toEqual([long, long])
  })

  it(`keeps the group's plan badge when a gift plan left the group catalog`, async () => {
    for (const plans of [[], [{ ...TEST_PRO_PLAN, subject: PlanSubject.User }]]) {
      await mount(<AdminGroupScreen {...props([], { gift, plans })} />)
      expect(find(`[data-e2e=admin-group-card]`).textContent).toContain(`Free plan`)
      expect(has(FACT)).toBe(true)
      expect(has(END)).toBe(true)
    }
  })

  it(`shows no gift and offers neither action while the gift is unknown: billing off, loading or failed`, async () => {
    await mount(<AdminGroupScreen {...props([], { gift: undefined })} />)
    expect(has(FACT)).toBe(false)
    expect(has(GIVE)).toBe(false)
    expect(has(END)).toBe(false)
  })

  it(`marks a plan bought with one payment and offers no gift over it`, async () => {
    const owned = { ...detail, group: { ...detail.group, planId: `pro`, planOwned: true } }
    await mount(<AdminGroupScreen {...props([], { detail: owned })} />)
    expect(find(`[data-e2e=admin-group-card]`).textContent).toContain(`Pro plan`)
    expect(find(`[data-e2e=admin-group-owned]`).textContent).toBe(`Bought with one payment`)
    expect(has(GIVE)).toBe(false)
    // A gift given before the purchase can still be ended, and does not rename the plan.
    await mount(
      <AdminGroupScreen
        {...props([], { detail: owned, gift: { ...gift, planId: `team` }, plans: TEST_PLANS })}
      />,
    )
    expect(find(`[data-e2e=admin-group-card]`).textContent).toContain(`Pro plan`)
    expect(has(END)).toBe(true)
  })

  it(`offers no gift to a viewer or an operator: only a supervisor may give one`, async () => {
    for (const role of [viewer, operator]) {
      await mount(<AdminGroupScreen {...props([], { operator: role })} />)
      expect(has(GIVE)).toBe(false)
      expect(has(END)).toBe(false)
    }
  })

  it(`offers a supervisor the gift for a group with no subscription or a cancelled one, in a dialog`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls)} />)
    expect(has(FACT)).toBe(false)
    expect(has(END)).toBe(false)
    await click(GIVE)
    expect(calls).toEqual([[`open`, { kind: `gift` }]])

    const cancelled = {
      ...detail,
      billing: {
        planId: `pro`,
        status: BillingStatus.Canceled,
        cancelAtPeriodEnd: false,
        cancelAt: null,
        currentPeriodEnd: null,
      },
    }
    await mount(<AdminGroupScreen {...props([], { detail: cancelled })} />)
    expect(has(GIVE)).toBe(true)
  })

  it(`offers no gift when the only paid plan is for a person`, async () => {
    const plans = [{ ...TEST_PRO_PLAN, subject: PlanSubject.User }]
    await mount(<AdminGroupScreen {...props([], { plans })} />)
    expect(has(GIVE)).toBe(false)
  })

  it(`offers no gift to a group with a subscription Stripe may still charge`, async () => {
    for (const status of [BillingStatus.Active, BillingStatus.Trialing, BillingStatus.PastDue]) {
      const paying = {
        ...detail,
        billing: {
          planId: `pro`,
          status,
          cancelAtPeriodEnd: true,
          cancelAt: null,
          currentPeriodEnd: null,
        },
      }
      await mount(<AdminGroupScreen {...props([], { detail: paying })} />)
      expect(has(GIVE)).toBe(false)
    }
  })

  it(`shows a viewer the gift's plan, reason, giver and end date, with no action`, async () => {
    await mount(<AdminGroupScreen {...props([], { operator: viewer, gift })} />)
    const fact = find(FACT).textContent
    expect(fact).toContain(`Pro`)
    expect(fact).toContain(`Family and friends`)
    expect(fact).toContain(`Olga Operator`)
    expect(fact).toContain(`15 Jan 2027`)
    expect(has(GIVE)).toBe(false)
    expect(has(END)).toBe(false)
  })

  it(`says the giver is unknown and that the gift has no end date when the API names neither`, async () => {
    await mount(
      <AdminGroupScreen
        {...props([], { operator: viewer, gift: { ...gift, givenBy: null, endsAt: null } })}
      />,
    )
    const fact = find(FACT).textContent
    expect(fact).toContain(`Unknown`)
    expect(fact).toContain(`No end date`)
  })

  it(`shows the gift's plan on the plan badge, and the group's own plan once the gift is gone`, async () => {
    await mount(<AdminGroupScreen {...props([], { gift })} />)
    expect(find(`[data-e2e=admin-group-card]`).textContent).toContain(`Pro plan`)
    await mount(<AdminGroupScreen {...props([], { gift: null })} />)
    expect(find(`[data-e2e=admin-group-card]`).textContent).not.toContain(`Pro plan`)
  })

  it(`offers an operator the end of a gift, behind a confirmation, and never a second gift`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { operator, gift })} />)
    expect(has(GIVE)).toBe(false)
    await click(END)
    expect(calls).toEqual([[`open`, { kind: `endGift` }]])

    await mount(<AdminGroupScreen {...props([], { gift })} />)
    expect(has(GIVE)).toBe(false)
    expect(has(END)).toBe(true)
  })

  it(`offers neither action on a group in the trash or to an operator who owns or belongs to it`, async () => {
    const trashed = { ...detail, group: { ...detail.group, deletedAt: `2026-10-15T10:00:00.000Z` } }
    const mine = {
      ...detail,
      members: [owner, { ...owner, id: 7, role: GroupRole.EDITOR, userRole: UserRole.SUPERVISOR }],
    }
    const owned = { ...detail, group: { ...detail.group, owner: { ...detail.group.owner, id: 7 } } }
    for (const shown of [trashed, mine, owned]) {
      for (const state of [null, gift]) {
        await mount(<AdminGroupScreen {...props([], { detail: shown, gift: state })} />)
        expect(has(GIVE)).toBe(false)
        expect(has(END)).toBe(false)
      }
    }
  })
})

describe(`the gift dialogs`, () => {
  it(`gives the one paid plan with no picker, the trimmed reason and the end date's start in the operator's zone`, async () => {
    using _time = new FakeTime(new Date(`2026-10-21T12:00:00Z`))
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { dialog: { kind: `gift` } })} />)
    expect(has(`[data-e2e=admin-group-gift-plan] input[type=radio]`)).toBe(false)
    expect(find(`[data-e2e=admin-group-dialog]`).textContent).toContain(`Pro`)
    await type(`[data-e2e=admin-group-gift-reason]`, `  Family and friends `)
    await type(`[data-e2e=admin-group-gift-ends]`, `2027-01-15`)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([[`action`, {
      kind: `gift`,
      planId: `pro`,
      reason: `Family and friends`,
      endsAt: `2027-01-14T17:00:00.000Z`,
    }]])
  })

  it(`gives a gift with no end date when the date is left empty`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { dialog: { kind: `gift` } })} />)
    await type(`[data-e2e=admin-group-gift-reason]`, `Tester`)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([[`action`, {
      kind: `gift`,
      planId: `pro`,
      reason: `Tester`,
      endsAt: null,
    }]])
  })

  it(`asks which paid plan to give when the catalog has several, and sends the picked one`, async () => {
    const team: Plan = { ...TEST_PRO_PLAN, id: `team`, name: `Team` }
    const calls: unknown[][] = []
    await mount(
      <AdminGroupScreen
        {...props(calls, { dialog: { kind: `gift` }, plans: [...TEST_PLANS, team] })}
      />,
    )
    const choices = [...document.querySelectorAll(`[data-e2e=admin-group-gift-plan] input`)]
      .map((input) => (input as HTMLInputElement).value)
    expect(choices).toEqual([`pro`, `team`])
    find<HTMLInputElement>(`[data-e2e=admin-group-gift-plan] input[value=team]`).checked = true
    await type(`[data-e2e=admin-group-gift-reason]`, `School`)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([[`action`, {
      kind: `gift`,
      planId: `team`,
      reason: `School`,
      endsAt: null,
    }]])
  })

  it(`refuses a gift with no reason, says so under the field and moves focus there`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { dialog: { kind: `gift` } })} />)
    await type(`[data-e2e=admin-group-gift-reason]`, `   `)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([])
    const described = find(`[data-e2e=admin-group-gift-reason]`).getAttribute(`aria-describedby`)
    const messages = (described ?? ``).split(` `)
      .map((id) => document.getElementById(id)?.textContent ?? ``)
    expect(messages.some((text) => text.includes(`Say why`))).toBe(true)
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-group-gift-reason`)
  })

  it(`refuses an end date that is not after today`, async () => {
    using _time = new FakeTime(new Date(`2026-10-21T12:00:00Z`))
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { dialog: { kind: `gift` } })} />)
    await type(`[data-e2e=admin-group-gift-reason]`, `Tester`)
    await type(`[data-e2e=admin-group-gift-ends]`, `2026-10-21`)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([])
    expect(find(`[data-e2e=admin-group-dialog]`).textContent).toContain(`after today`)
    expect(find(`[data-e2e=admin-group-gift-ends]`).getAttribute(`min`)).toBe(`2026-10-22`)
  })

  it(`ends the gift with the note after the operator confirms`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...props(calls, { gift, dialog: { kind: `endGift` } })} />)
    const dialog = find(`[data-e2e=admin-group-dialog]`).textContent
    expect(dialog).toContain(`End the gift to Family?`)
    await type(`[data-e2e=admin-group-gift-note]`, ` Trial over `)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([[`action`, { kind: `endGift`, note: `Trial over` }]])
  })

  it(`shows the API's refusal under each gift form`, async () => {
    const message = `This group already has the plan as a gift. End that gift first.`
    await mount(
      <AdminGroupScreen {...props([], { dialog: { kind: `gift` }, actionError: message })} />,
    )
    expect(find(`[data-e2e=admin-group-dialog-error]`).textContent).toContain(message)
    await mount(
      <AdminGroupScreen
        {...props([], { gift, dialog: { kind: `endGift` }, actionError: `No gift` })}
      />,
    )
    expect(find(`[data-e2e=admin-group-dialog-error]`).textContent).toContain(`No gift`)
  })

  it(`shows no English outside the catalog in the gift and its dialogs`, async () => {
    for (const dialog of [{ kind: `gift` } as const, { kind: `endGift` } as const]) {
      await mount(
        <I18nContext.Provider value={ADMIN_PSEUDO}>
          <AdminGroupScreen {...props([], { gift, dialog })} />
        </I18nContext.Provider>,
      )
      expect(englishLeft(document.body, [
        `Family and friends`,
        `Family`,
        ...[`Ada Lovelace`, `AL`, `Olga Operator`, `Pro`],
        /[a-z]+@example\.com/g,
        ZONE_LABEL,
      ])).toEqual([])
    }
  })
})
