import { largeImportsOn } from "@domain/groups"
import { PLANS } from "@domain/billing"
import { createGroupFileDependencies } from "../features/groups/file-dependencies.ts"
import { billingSetup } from "../services/billing.ts"
import { memberRole } from "@server/groups/member-role.ts"
import { config } from "../services/config.ts"
import { db } from "../services/db.ts"
import { freeGroupCap, freeImportCap } from "./free-group-cap.ts"

/** What the export and import handlers run on, with the real services. */
export const groupFileDependencies = {
  ...createGroupFileDependencies({
    billingEnabled: billingSetup.provider !== null,
    plans: PLANS,
    roleOf: memberRole(db.group),
    porter: db.groupFiles,
    freeGroupCap,
    freeImportCap,
  }),
  uploads: db.groupUploads,
  largeImports: () =>
    largeImportsOn({
      setting: config.largeImports,
      billingEnabled: billingSetup.provider !== null,
      demo: config.demo,
    }),
}
