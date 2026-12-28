import { importLimitsOf } from "@domain/billing"
import { largeImportsOn } from "@domain/groups"
import type { GroupFileHandlerDependencies } from "../features/groups/files.ts"
import { billingSetup } from "../services/billing.ts"
import { memberRole } from "@server/groups/member-role.ts"
import { config } from "../services/config.ts"
import { db } from "../services/db.ts"
import { freeGroupCap } from "./free-group-cap.ts"

/**
 * What the export and import handlers run on. A new group has no subscription, so it starts on the
 * free plan; `importLimitsOf` says which of its caps an import must fit.
 */
export const groupFileDependencies: GroupFileHandlerDependencies = {
  roleOf: memberRole(db.group),
  porter: db.groupFiles,
  newGroupAllowances: () => importLimitsOf(billingSetup.provider !== null),
  freeGroupCap,
  uploads: db.groupUploads,
  largeImports: () =>
    largeImportsOn({
      setting: config.largeImports,
      billingEnabled: billingSetup.provider !== null,
      demo: config.demo,
    }),
}
