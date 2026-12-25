import { useEffect, useLayoutEffect, useState } from "preact/hooks"
import {
  NO_REFUSALS,
  noteCapRefusalOf,
  type Plan,
  type PlanRefusal,
  type PlanRefusals,
  planRefusalsOf,
  PLANS,
  plansMayRefuse,
} from "@domain/billing"
import { readBillingNow, refusalsBillingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"

/**
 * Where {@link usePlanRefusals} and {@link useNoteCapRefusal} read; tests pass their own catalog,
 * billing store and read.
 */
export interface PlanRefusalSources {
  plans?: readonly Plan[]
  billing?: typeof refusalsBillingStore
  read?: typeof readBillingNow
}

/**
 * The read {@link usePlanRefusals} has in flight, so the shell and the page under it, which ask at
 * once, send one. A hook asking for anything else starts its own, since the store keeps only the
 * answer of its latest read.
 */
let reading:
  | { billing: typeof refusalsBillingStore; groupId: string; changeSequence: string | undefined }
  | null = null

/**
 * What the plan of the group `groupId` refuses outright (a cap of 0), so a page leaves those actions
 * out. Any member may read the group's billing; it is read again when the group's change sequence
 * moves, as a new plan does. Only a catalog with such a cap ({@link plansMayRefuse}) is worth the
 * read: with Seed's own catalog nothing is read and nothing is refused.
 *
 * Until the billing of this group is read, and when the read fails with no copy on the device,
 * nothing is refused: the page offers what it offers today and the server still refuses.
 */
export function usePlanRefusals(
  groupId: string | null,
  { plans = PLANS, billing = refusalsBillingStore }: PlanRefusalSources = {},
): PlanRefusals {
  const asks = groupId !== null && plansMayRefuse(plans)
  const changeSequence = groupsStore.groups.value.find((group) => group.id === groupId)
    ?.changeSequence
  useEffect(() => {
    if (!asks) return
    if (
      reading?.billing === billing && reading.groupId === groupId &&
      reading.changeSequence === changeSequence
    ) return
    const mine = { billing, groupId, changeSequence }
    reading = mine
    void billing.load(groupId).finally(() => {
      if (reading === mine) reading = null
    })
  }, [asks, groupId, changeSequence])
  const read = billing.current.value
  return asks && read?.groupId === groupId ? planRefusalsOf(read.billing, plans) : NO_REFUSALS
}

/**
 * Why the plan of the group `groupId` would refuse one more note, for a form that creates one to
 * say before anything is typed; `null` while there is room, until it is read and when the read
 * fails, as the server still refuses. Pass `null` while no such form is open: every opening reads
 * again, and so does a new `version`, so a note deleted or added since counts. Nothing is read when
 * no plan of the catalog has a note cap.
 */
export function useNoteCapRefusal(
  groupId: string | null,
  version?: string,
  { plans = PLANS, read = readBillingNow }: PlanRefusalSources = {},
): PlanRefusal | null {
  const [refusal, setRefusal] = useState<PlanRefusal | null>(null)
  // Before the page is painted, so one group's refusal never shows under another group's name.
  useLayoutEffect(() => {
    setRefusal(null)
    if (groupId === null) return
    if (plans.every((plan) => plan.entitlements.limits.maxNotes === null)) return
    let live = true
    void read(groupId).then((billing) => {
      if (live && billing) setRefusal(noteCapRefusalOf(billing, plans))
    })
    return () => {
      live = false
    }
  }, [groupId, version])
  return refusal
}
