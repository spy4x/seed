import { createPlanOf } from "../features/billing/config.ts"
import { billingSetup } from "../services/billing.ts"
import { db, sql } from "../services/db.ts"
import { memberRole } from "@server/groups/member-role.ts"
import { limitUsageOf } from "@server/billing/limit-usage.ts"
import { createEntitlementGate } from "./entitlement-gate.ts"
import { ENTITLEMENT_NEEDS } from "./entitlement-needs.ts"

/**
 * The command bus's plan check, on the billing tables and the membership in Postgres (never a
 * cache: it decides what a group may do).
 */
export const entitlementGate = createEntitlementGate(
  {
    billingEnabled: billingSetup.provider !== null,
    planOf: createPlanOf(db.billing, billingSetup),
    roleOf: memberRole(db.group),
    usage: limitUsageOf(sql),
    exists: { maxNotes: async (groupId, id) => (await db.note.get(groupId, id)) !== null },
  },
  ENTITLEMENT_NEEDS,
)
