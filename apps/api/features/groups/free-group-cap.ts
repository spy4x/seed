import { FREE_GROUPS_PER_OWNER, FREE_IMPORTS_STORED_MAX, FREE_PLAN_ID } from "@domain/billing"
import { GroupError } from "@domain/groups"

/** Refuses with a `GroupError` when the person has no room for another Free group. */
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
    if (await countFree(await ownedGroupIds(userId), planOf) >= max) {
      throw new GroupError(
        "FREE_GROUP_LIMIT_REACHED",
        "You own the most groups the Free plan allows; upgrade one or delete one to make another",
      )
    }
  }
}

/**
 * The cap on Free groups one person imported that are still stored
 * ({@link FREE_IMPORTS_STORED_MAX}), checked before an import only. Refuses with
 * `FREE_IMPORT_LIMIT_REACHED`. Billing off means no cap, and nothing is read.
 *
 * Like {@link createFreeGroupCap}, the count runs outside the import's transaction, so parallel
 * requests can each pass once for the last slot.
 */
export function createFreeImportCap({
  billingEnabled,
  importedGroupIds,
  planOf,
}: {
  billingEnabled: boolean
  /** Deleted groups that are not purged yet included. */
  importedGroupIds(userId: number): Promise<string[]>
  planOf(groupId: string): Promise<string>
}): FreeGroupCap {
  return async (userId) => {
    if (!billingEnabled) return
    if (await countFree(await importedGroupIds(userId), planOf) >= FREE_IMPORTS_STORED_MAX) {
      throw new GroupError(
        "FREE_IMPORT_LIMIT_REACHED",
        "You imported the most groups the Free plan allows; choose a plan for one or try again later",
      )
    }
  }
}

/** How many of the groups are on exactly the free plan. */
async function countFree(
  groupIds: string[],
  planOf: (groupId: string) => Promise<string>,
): Promise<number> {
  const plans = await Promise.all(groupIds.map(planOf))
  return plans.filter((plan) => plan === FREE_PLAN_ID).length
}
