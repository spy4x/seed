import type postgres from "postgres"
import {
  assertRoomFor,
  entitlementsOf,
  groupPlans,
  type LimitKey,
  type Plan,
  type PlanError,
  UNLIMITED,
} from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import type { StoredImportRefusal } from "@domain/imports"
import { PostgresBillingRepository } from "../billing/postgres-billing-repository.ts"
import { LIMIT_USAGE } from "../billing/limit-usage.ts"
import { asPool } from "../db/as-pool.ts"
import type { ImportKind } from "./import-kind.ts"

/**
 * What the imports ask the group's and its current owner's combined plans (`docs/imports.md`,
 * "Plan limits"): is there room before a file is taken, what refused a save, and whether that
 * still stands.
 *
 * @module
 */

type Db = postgres.Sql | postgres.TransactionSql

/**
 * What the imports need to read a group's caps. `plans` is the catalog, `PLANS` unless a test passes
 * its own.
 */
export interface ImportPlanSetup {
  billingEnabled: boolean
  graceDays: number
  plans?: readonly Plan[]
}

/**
 * The combined caps of the group's plan and its current owner's live personal plan, as the API's
 * gate reads them: none while billing is off.
 */
export async function planCapsOf(
  sql: Db,
  groupId: string,
  setup: ImportPlanSetup,
): Promise<Readonly<Record<LimitKey, number | null>>> {
  if (!setup.billingEnabled) return UNLIMITED.limits
  const billing = new PostgresBillingRepository(asPool(sql))
  const { planId, ownerPlanId } = await groupPlans(
    billing,
    groupId,
    new Date(),
    setup.graceDays,
    setup.plans,
  )
  return entitlementsOf(planId, true, setup.plans, ownerPlanId).limits
}

/**
 * Throws, naming it, when a kind counts against a plan limit that has no count in `LIMIT_USAGE`:
 * the process then fails at its start and not at a person's first upload.
 */
export function assertPlanLimitsCounted(kinds: readonly ImportKind[]): void {
  for (const kind of kinds) {
    for (const limit of Object.keys(kind.planLimits ?? {}) as LimitKey[]) {
      if (LIMIT_USAGE[limit]) continue
      throw new RangeError(`import kind ${kind.id}: no usage count for the plan limit "${limit}"`)
    }
  }
}

/**
 * Throws a `PlanError` when a limit the kind checks before the upload has no room for one more
 * record. The number of rows is unknown until the file is read, so any room lets the file in.
 */
export async function assertUploadRoom(
  sql: Db,
  kind: ImportKind,
  groupId: string,
  role: GroupRole,
  setup: ImportPlanSetup,
): Promise<void> {
  const limits = (Object.keys(kind.planLimits ?? {}) as LimitKey[])
    .filter((limit) => kind.planLimits![limit] === `upload`)
  if (limits.length === 0) return
  const caps = await planCapsOf(sql, groupId, setup)
  for (const limit of limits) {
    if (caps[limit] === null) continue
    assertRoomFor(limit, caps[limit], await LIMIT_USAGE[limit]!(sql, groupId), role)
  }
}

/**
 * What to store of the `PlanError` that refused a save. Read once the save's rows are rolled back,
 * so a count still under the cap means that some of them would have fitted.
 */
export async function storedRefusalOf(
  sql: Db,
  groupId: string,
  error: PlanError,
): Promise<StoredImportRefusal> {
  const { code, entitlement, limit } = error
  const count = LIMIT_USAGE[entitlement as LimitKey]
  const tooMany = limit !== null && count !== undefined && await count(sql, groupId) < limit
  return { code, entitlement, limit, tooMany }
}

/**
 * Whether the plan no longer stands in the way of a refused save: the limit is gone, or there is
 * room again. After "too many rows" the room left was not enough, so only a larger cap counts.
 */
export async function refusalCleared(
  sql: Db,
  groupId: string,
  refusal: StoredImportRefusal,
  setup: ImportPlanSetup,
): Promise<boolean> {
  const limit = refusal.entitlement as LimitKey
  const cap = (await planCapsOf(sql, groupId, setup))[limit]
  if (cap === null) return true
  if (refusal.tooMany) return cap > (refusal.limit ?? 0)
  const count = LIMIT_USAGE[limit]
  return count !== undefined && await count(sql, groupId) < cap
}
