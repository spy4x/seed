import { billingSettingsOf } from "../features/billing/config.ts"
import type { BillingHandlerDependencies } from "../features/billing/handlers.ts"
import type { PersonalBillingHandlerDependencies } from "../features/billing/personal-handlers.ts"
import { billingSetup } from "../services/billing.ts"
import { config } from "../services/config.ts"
import { memberRole } from "@server/groups/member-role.ts"
import { db } from "../services/db.ts"
import { log } from "../services/log.ts"

/**
 * What the billing handlers run on: the billing tables, the actor's role read from the group's
 * membership in Postgres (never from a cache, since it decides who may pay), and the provider.
 */
export const billingDependencies: BillingHandlerDependencies = {
  billing: db.billing,
  founding: db.founding,
  groups: {
    roleOf: memberRole(db.group),
  },
  countNotes: (groupId) => db.note.count(groupId),
  provider: billingSetup.provider,
  webAppUrl: config.webAppUrl,
  log,
  ...billingSettingsOf(billingSetup),
}

/** The same for a person's own plan, over their own billing tables. */
export const personalBillingDependencies: PersonalBillingHandlerDependencies = {
  ...billingDependencies,
  billing: db.personalBilling,
}
