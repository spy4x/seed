import { importLimitsOf, type Plan } from "@domain/billing"
import type { GroupFileHandlerDependencies } from "./files.ts"
import type { FreeGroupCap } from "./free-group-cap.ts"

/**
 * What the export and import handlers run on. A new group has no subscription, so it starts on the
 * free plan; `importLimitsOf` says which of its caps an import must fit. An import passes both caps
 * on the person: the Free groups they own, then their stored Free imports.
 */
export function createGroupFileDependencies({
  billingEnabled,
  plans,
  freeGroupCap,
  freeImportCap,
  ...services
}: Pick<GroupFileHandlerDependencies, "roleOf" | "porter"> & {
  billingEnabled: boolean
  plans: readonly Plan[]
  freeGroupCap: FreeGroupCap
  freeImportCap: FreeGroupCap
}): GroupFileHandlerDependencies {
  return {
    ...services,
    newGroupAllowances: () => importLimitsOf(billingEnabled, plans),
    freeGroupCap: async (userId) => {
      await freeGroupCap(userId)
      await freeImportCap(userId)
    },
  }
}
