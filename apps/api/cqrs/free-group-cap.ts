import { createGroupPlanOf } from "../features/billing/config.ts"
import { createFreeGroupCap, createFreeImportCap } from "../features/groups/free-group-cap.ts"
import { billingSetup } from "../services/billing.ts"
import { db } from "../services/db.ts"

/** A group's own plan id, from the billing tables in Postgres (without the owner's personal plan). */
export const groupPlanOf = createGroupPlanOf(db.billing, billingSetup)

/** The Free plan's cap on groups one person owns, for create, import and restore. */
export const freeGroupCap = createFreeGroupCap({
  billingEnabled: billingSetup.provider !== null,
  ownedGroupIds: (userId) => db.group.listOwnedIds(userId),
  planOf: groupPlanOf,
})

/** The cap on one person's stored Free imports, for import alone. */
export const freeImportCap = createFreeImportCap({
  billingEnabled: billingSetup.provider !== null,
  importedGroupIds: (userId) => db.group.listImportedIds(userId),
  planOf: groupPlanOf,
})
