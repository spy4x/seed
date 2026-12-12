import { useEffect } from "preact/hooks"
import {
  NO_REFUSALS,
  type Plan,
  type PlanRefusals,
  planRefusalsOf,
  PLANS,
  plansMayRefuse,
} from "@domain/billing"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"

/** Where {@link usePlanRefusals} reads; tests pass their own catalog and billing store. */
export interface PlanRefusalSources {
  plans?: readonly Plan[]
  billing?: typeof billingStore
}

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
  { plans = PLANS, billing = billingStore }: PlanRefusalSources = {},
): PlanRefusals {
  const asks = groupId !== null && plansMayRefuse(plans)
  const changeSequence = groupsStore.groups.value.find((group) => group.id === groupId)
    ?.changeSequence
  useEffect(() => {
    if (asks) void billing.load(groupId)
  }, [asks, groupId, changeSequence])
  const read = billing.current.value
  return asks && read?.groupId === groupId ? planRefusalsOf(read.billing, plans) : NO_REFUSALS
}
