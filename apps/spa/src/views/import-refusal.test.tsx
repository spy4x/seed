/**
 * The two reads behind the import pages' plan words, in a browser DOM (happy-dom): whether the
 * plan has room before a file is chosen, and which import waits on the Billing tab. Each test
 * answers the reads itself.
 */
import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { type ComponentChild, render } from "preact"
import { act } from "preact/test-utils"
import { type GroupBilling, type Plan, type PlanRefusal, toGroupBilling } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import type { ImportPlanLimits, ImportSummary } from "@domain/imports"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { summary } from "../../../../libs/ui/imports/import-fixtures.tsx"
import { groupsStore } from "../state/groups.ts"
import { useImportRefusal } from "./plan-refusals.ts"
import { WaitingImport } from "./waiting-import.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document, location: globalThis.location }
const realGroups = groupsStore.groups.value
const HOME = summary().groupId
const CAP = TEST_FREE_PLAN.entitlements.limits.maxNotes!

beforeAll(() => {
  Object.assign(globalThis, { document: window.document, location: window.location })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  groupsStore.groups.value = realGroups
  document.body.innerHTML = ""
  root = null
})

async function draw(node: ComponentChild): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  await answered()
}

/** Lets the reads an effect just made answer, and draws what they said. */
const answered = () => act(() => new Promise<void>((done) => setTimeout(done)))

/** Moves the group's change sequence, as a new plan or a deleted note does. */
async function change(changeSequence: string): Promise<void> {
  await act(() => {
    groupsStore.groups.value = [
      { id: HOME, changeSequence } as typeof groupsStore.groups.value[0],
    ]
  })
  await answered()
}

const holding = (notesUsed: number | null): GroupBilling => ({
  ...toGroupBilling(null, GroupRole.OWNER, true, false, new Date(), 7, 1),
  notesUsed,
})

describe("whether the plan has room for a file before it is chosen", () => {
  /** Draws the hook over reads that answer `billings` in turn. */
  async function hook(
    limits: ImportPlanLimits | undefined,
    billings: (GroupBilling | null)[],
    plans: readonly Plan[] = TEST_PLANS,
  ) {
    const seen: { value: ReturnType<typeof useImportRefusal> } = { value: null }
    const uploaded = signal<PlanRefusal | null>(null)
    let reads = 0
    const read = () => Promise.resolve(billings[reads++] ?? null)
    const Probe = () => {
      seen.value = useImportRefusal(HOME, limits, uploaded, { plans, read })
      return null
    }
    await draw(<Probe />)
    return { seen, uploaded, reads: () => reads }
  }

  it("follows the group's plan, a limit of the save alone refusing nothing yet", async () => {
    const full = await hook({ maxNotes: `upload` }, [holding(CAP), holding(CAP - 1)])
    expect(full.seen.value).toEqual({
      refused: false,
      refusal: {
        code: "PLAN_LIMIT_REACHED",
        entitlement: "maxNotes",
        limit: CAP,
        canUpgrade: true,
      },
    })
    await change("2")
    expect(full.seen.value).toBeNull()
  })

  it("uses the owner's lifting personal plan before refusing an upload", async () => {
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxNotes: 25 }),
      },
    }
    const plans = [TEST_FREE_PLAN, TEST_PRO_PLAN, ownerPlan]
    const lifted = await hook({ maxNotes: `upload` }, [{
      ...holding(CAP),
      ownerPlanId: ownerPlan.id,
    }], plans)
    expect(lifted.seen.value).toBeNull()
  })

  it("reads nothing for a kind with no limit before the upload", async () => {
    for (const limits of [undefined, { maxNotes: `save` } as const]) {
      const none = await hook(limits, [holding(CAP)])
      expect(none.seen.value).toBeNull()
      expect(none.reads()).toBe(0)
      await act(() => render(null, root!))
    }
  })

  it("leaves the picker when billing cannot be read", async () => {
    expect((await hook({ maxNotes: `upload` }, [null])).seen.value).toBeNull()
  })

  it("shows an upload's refusal until the group's billing is read again", async () => {
    const { seen, uploaded } = await hook({ maxNotes: `upload` }, [holding(null), holding(null)])
    expect(seen.value).toBeNull()
    const refusal: PlanRefusal = {
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxNotes",
      limit: CAP,
      canUpgrade: true,
    }
    await act(() => {
      uploaded.value = refusal
    })
    expect(seen.value).toEqual({ refusal, refused: true })
    await change("2")
    expect(seen.value).toBeNull()
  })
})

describe("the import that waits on the Billing tab", () => {
  const refused = (id: string, cleared: boolean) =>
    summary({
      id,
      refusal: {
        code: "PLAN_LIMIT_REACHED",
        entitlement: "maxNotes",
        limit: 10,
        tooMany: false,
        cleared,
      },
    })
  const link = () =>
    document.querySelector(`[data-e2e="waiting-import-open"]`)?.getAttribute("href") ?? null
  const answers = (...lists: ImportSummary[][]) => {
    let reads = 0
    return () =>
      Promise.resolve({ ok: true as const, data: { imports: lists[reads++] ?? lists.at(-1)! } })
  }

  it("is the newest one the plan refused and now has room for", async () => {
    const list = answers([
      summary({ id: "plain" }),
      refused("still-refused", false),
      refused("newest", true),
      refused("older", true),
    ])
    await draw(<WaitingImport groupId={HOME} list={list} />)
    expect(link()).toBe("/imports/newest")
  })

  it("appears once the new plan reaches the group", async () => {
    const list = answers([refused("mine", false)], [refused("mine", true)])
    await draw(<WaitingImport groupId={HOME} list={list} />)
    expect(link()).toBeNull()
    await change("2")
    expect(link()).toBe("/imports/mine")
  })

  it("is not shown when the list is refused", async () => {
    const list = () => Promise.resolve({ ok: false as const, status: 403, error: "" })
    await draw(<WaitingImport groupId={HOME} list={list} />)
    expect(link()).toBeNull()
  })
})
