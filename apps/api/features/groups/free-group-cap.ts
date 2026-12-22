import { FREE_GROUPS_PER_OWNER, FREE_PLAN_ID } from "@domain/billing"
import { GroupError } from "@domain/groups"

/** Refuses with `FREE_GROUP_LIMIT_REACHED` when the person may not own another Free group. */
export type FreeGroupCap = (userId: number) => Promise<void>

/**
 * The Free plan's cap on groups one person owns ({@link FREE_GROUPS_PER_OWNER}), checked before a
 * create, an import or the restore of a Free group. It counts the person's live owned groups whose
 * plan is exactly the free plan, so paid and gifted groups leave room. Billing off means no cap,
 * and nothing is read.
 *
 * The count runs outside the write's transaction, so two parallel requests can both pass for the
 * last slot. That is accepted: at most one extra group per parallel request.
 */
export function createFreeGroupCap({
  billingEnabled,
  ownedGroupIds,
  planOf,
  max = FREE_GROUPS_PER_OWNER,
}: {
  billingEnabled: boolean
  ownedGroupIds(userId: number): Promise<string[]>
  planOf(groupId: string): Promise<string>
  max?: number
}): FreeGroupCap {
  return async (userId) => {
    if (!billingEnabled) return
    const plans = await Promise.all((await ownedGroupIds(userId)).map(planOf))
    if (plans.filter((plan) => plan === FREE_PLAN_ID).length >= max) {
      throw new GroupError(
        "FREE_GROUP_LIMIT_REACHED",
        "You own the most groups the Free plan allows; upgrade one or delete one to make another",
      )
    }
  }
}
