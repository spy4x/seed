/**
 * What a group's plan refuses, read by the pages that leave those actions out: how many times the
 * billing is read when several ask at once, and whose answer is shown when the group or its plan
 * changes while a read is in flight. The billing store is the real one over a server that answers
 * when the test says so.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import type { ApiResult } from "@spy4x/platform/api"
import type { Plan } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import {
  TEST_FREE_PLAN,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { billingStore, createBillingStore, refusalsBillingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { GroupBillingView } from "./BillingViews.tsx"
import { type PlanRefusalSources, usePlanRefusals } from "./plan-refusals.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  history: globalThis.history,
  fetch: globalThis.fetch,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    history: window.history,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const HOME = "0190a000-0000-7000-8000-0000000000a1"
const WORK = "0190a000-0000-7000-8000-0000000000a2"
/** The free plan lets no note be made; the paid one does. */
const PLANS: Plan[] = [
  {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(null, { maxNotes: 0 }) },
  },
  TEST_PRO_PLAN,
]
const BILLING = {
  enabled: true,
  status: 1,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEnd: null,
  notice: null,
  canManage: true,
  subscribed: false,
  hasCustomer: false,
  seatPrice: null,
  period: null,
  gift: null,
}

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root = null
  groupsStore.groups.value = []
})

/** The person's groups, `HOME` at `changeSequence` and `WORK` at `workSequence`. */
function setGroups(changeSequence = `1`, workSequence = `1`): void {
  const group = {
    role: GroupRole.OWNER,
    authorizationRevision: `1`,
    updatedAt: `2026-10-01T00:00:00.000Z`,
  }
  groupsStore.groups.value = [
    { ...group, id: HOME, name: `Home`, changeSequence },
    { ...group, id: WORK, name: `Work`, changeSequence: workSequence },
  ]
}

/** A billing store whose reads answer with a plan when the test says so, in any order. */
function slowBilling() {
  const reads: {
    groupId: string
    answer: (planId: string, ownerPlanId?: string | null) => Promise<void>
  }[] = []
  const billing = createBillingStore(<T,>(url: string) =>
    new Promise<ApiResult<T>>((resolve) => {
      reads.push({
        groupId: url.split(`/`)[3],
        answer: (planId, ownerPlanId = null) =>
          act(async () => {
            const data = { billing: { ...BILLING, planId, ownerPlanId } }
            resolve({ ok: true, status: 200, data } as ApiResult<T>)
            // The store's read is over, and the page drawn, by the next turn of the event loop.
            await new Promise((done) => setTimeout(done, 0))
          }),
      })
    }), () => {})
  return { billing, reads }
}

function Page({ groupId, sources }: { groupId: string; sources: PlanRefusalSources }) {
  return <p>{usePlanRefusals(groupId, sources).notes ? `refused` : `offered`}</p>
}

/** Draws `pages` pages that each ask what the plan of `groupId` refuses. */
async function draw(groupId: string, billing: PlanRefusalSources["billing"], pages = 1) {
  root ??= window.document.createElement("div") as unknown as HTMLElement
  const sources = { plans: PLANS, billing }
  await act(() =>
    render(
      Array.from(
        { length: pages },
        (_, index) => <Page key={index} groupId={groupId} sources={sources} />,
      ),
      root!,
    )
  )
}

const shown = () => [...root!.querySelectorAll(`p`)].map((page) => page.textContent)

describe("usePlanRefusals", () => {
  it("reads the billing once for the pages that ask at once, and again for a later page", async () => {
    setGroups()
    const { billing, reads } = slowBilling()
    await draw(HOME, billing, 2)
    expect(reads.map((read) => read.groupId)).toEqual([HOME])

    await reads[0].answer(TEST_FREE_PLAN.id)
    expect(shown()).toEqual([`refused`, `refused`])

    await draw(HOME, billing, 3)
    expect(reads.map((read) => read.groupId)).toEqual([HOME, HOME])
  })

  it("shows the first group's answer after a quick switch to another group and back", async () => {
    setGroups()
    const { billing, reads } = slowBilling()
    await draw(HOME, billing)
    await draw(WORK, billing)
    await draw(HOME, billing)
    expect(reads.map((read) => read.groupId)).toEqual([HOME, WORK, HOME])

    await reads[2].answer(TEST_FREE_PLAN.id)
    await reads[1].answer(TEST_PRO_PLAN.id)
    await reads[0].answer(TEST_PRO_PLAN.id)
    expect(shown()).toEqual([`refused`])
  })

  it("never applies one group's answer to another", async () => {
    setGroups()
    const { billing, reads } = slowBilling()
    await draw(HOME, billing)
    await reads[0].answer(TEST_FREE_PLAN.id)
    expect(shown()).toEqual([`refused`])

    await draw(WORK, billing)
    expect(shown()).toEqual([`offered`])
  })

  it("reads again when the plan changes during a read, and shows the later answer", async () => {
    setGroups(`1`)
    const { billing, reads } = slowBilling()
    await draw(HOME, billing)
    await act(() => setGroups(`2`))
    expect(reads.map((read) => read.groupId)).toEqual([HOME, HOME])

    await reads[1].answer(TEST_PRO_PLAN.id)
    await reads[0].answer(TEST_FREE_PLAN.id)
    expect(shown()).toEqual([`offered`])
  })

  it("drops the note refusal when the owner's personal plan lifts maxNotes above zero", async () => {
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxNotes: 10 }),
      },
    }
    setGroups()
    const { billing, reads } = slowBilling()
    root ??= window.document.createElement("div") as unknown as HTMLElement
    const sources = { plans: [...PLANS, ownerPlan], billing }
    await act(() => render(<Page groupId={HOME} sources={sources} />, root!))
    await reads[0].answer(TEST_FREE_PLAN.id, ownerPlan.id)
    expect(shown()).toEqual([`offered`])
  })
})

describe("the Billing tab of a group other than the one the shell asks about", () => {
  /** Asks about HOME, as `AppShell` does for the selected group, over the app's own stores. */
  function Shell() {
    const refused = usePlanRefusals(HOME, { plans: PLANS }).notes
    return (
      <>
        <p>{refused ? `refused` : `offered`}</p>
        <GroupBillingView groupId={WORK} groupName="Work" memberCount={1} ownerName={null} />
      </>
    )
  }

  /** Each group's billing reads the server got, by group id. */
  let reads: string[] = []

  /** Opens WORK's Billing tab: HOME is on the free plan, WORK on the paid one. */
  async function openWork(): Promise<void> {
    reads = []
    globalThis.fetch = (input) => {
      const groupId = /groups\/([^/]+)\/billing$/.exec(String(input))?.[1]
      if (!groupId) {
        const error = { code: `not_found`, message: `No.` }
        return Promise.resolve(Response.json({ error }, { status: 404 }))
      }
      reads.push(groupId)
      const planId = groupId === HOME ? TEST_FREE_PLAN.id : TEST_PRO_PLAN.id
      return Promise.resolve(Response.json({ billing: { ...BILLING, planId } }))
    }
    setGroups()
    root = window.document.createElement("div") as unknown as HTMLElement
    const { hook } = memoryLocation({ path: `/groups/${WORK}/billing` })
    await act(() =>
      render(
        <Router hook={hook}>
          <Shell />
        </Router>,
        root!,
      )
    )
    await settle()
  }

  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
  /** The plan the Billing tab shows, or `undefined` while it shows none. */
  const plan = () => root!.querySelector(`[data-e2e=billing-plan]`)?.getAttribute(`data-plan`)

  afterEach(() => {
    globalThis.fetch = own.fetch
    billingStore.reset()
    refusalsBillingStore.reset()
  })

  it("shows its plan when opened by address", async () => {
    await openWork()
    expect([...reads].sort()).toEqual([HOME, WORK])
    expect(plan()).toBe(TEST_PRO_PLAN.id)
  })

  it("still shows its plan after the shell's group is read again", async () => {
    await openWork()
    await act(() => setGroups(`2`))
    await settle()
    expect(reads.filter((id) => id === HOME)).toHaveLength(2)
    expect(plan()).toBe(TEST_PRO_PLAN.id)
  })

  it("leaves the shell's refusals in place when its own billing is read again", async () => {
    await openWork()
    await act(() => setGroups(`1`, `2`))
    await settle()
    expect(reads.filter((id) => id === WORK)).toHaveLength(2)
    expect(shown()[0]).toBe(`refused`)
  })
})
