import { createPlanOf } from "../features/billing/config.ts"
import { createFreeGroupCap } from "../features/groups/free-group-cap.ts"
import { billingSetup } from "../services/billing.ts"
import { db } from "../services/db.ts"

/** A group's plan id, from the billing tables in Postgres. */
export const groupPlanOf = createPlanOf(db.billing, billingSetup)

/** The Free plan's cap on groups one person owns, for create, import and restore. */
export const freeGroupCap = createFreeGroupCap({
  billingEnabled: billingSetup.provider !== null,
  ownedGroupIds: (userId) => db.group.listOwnedIds(userId),
  planOf: groupPlanOf,
})
