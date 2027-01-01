import { importKinds } from "@server/imports/registry.ts"
import { PostgresImportRepository } from "@server/imports/postgres-import-repository.ts"
import { type ImportHandlerDependencies, importReadLimit } from "../features/imports/handlers.ts"
import { billingSetup } from "../services/billing.ts"
import { config } from "../services/config.ts"
import { memberRole } from "@server/groups/member-role.ts"
import { db, sql } from "../services/db.ts"
import { groupFileDependencies } from "./group-file-dependencies.ts"

const kinds = importKinds(config.notes)

const imports = new PostgresImportRepository(sql, kinds, {
  billingEnabled: billingSetup.provider !== null,
  graceDays: billingSetup.graceDays,
})

/**
 * What the import handlers run on: the imports table, the kinds `importKinds` offers under the
 * notes' switch, and the actor's role read from the group's membership in Postgres (never from a
 * cache: it decides who may see an import).
 */
export const importDependencies: ImportHandlerDependencies = {
  roleOf: memberRole(db.group),
  imports,
  uploads: imports.uploads,
  largeImports: groupFileDependencies.largeImports,
  kinds,
  readLimit: importReadLimit(),
}
