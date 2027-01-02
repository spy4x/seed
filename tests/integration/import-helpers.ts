import type postgres from "postgres"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { GroupRole } from "@domain/groups"
import type { Actor } from "@domain/identity"
import {
  ImportCommitCommand,
  ImportCreateCommand,
  ImportGetQuery,
  type ImportSummary,
  importUpload,
} from "@domain/imports"
import type { ImportKind } from "@server/imports/import-kind.ts"
import { importCommitJob, type ImportJobSetup, importReadJob } from "@server/imports/import-jobs.ts"
import type { ImportPlanSetup } from "@server/imports/import-plan.ts"
import { PostgresImportRepository } from "@server/imports/postgres-import-repository.ts"
import { noteImportKind } from "@server/notes/note-import.ts"
import {
  createImportCancelHandler,
  createImportCheckHandler,
  createImportCommitHandler,
  createImportCreateHandler,
  createImportGetHandler,
  createImportListHandler,
  createImportMayCreateHandler,
  createImportOptionsHandler,
  createImportUndoHandler,
  createImportUploadCompleteHandler,
  createImportUploadDeleteHandler,
  createImportUploadPartHandler,
  createImportUploadStartHandler,
  type ImportHandlerDependencies,
  importReadLimit,
} from "../../apps/api/features/imports/handlers.ts"

/** Notes imports against a real Postgres, shared by the specs that need a saved import. */

export const KINDS = [noteImportKind]
export const NO_BILLING: ImportJobSetup = { kinds: KINDS, billingEnabled: false, graceDays: 0 }

/** The handlers the API registers, on this database. */
export function handlers(
  sql: postgres.Sql,
  kinds: readonly ImportKind[] = KINDS,
  plan: ImportPlanSetup = NO_BILLING,
  largeImports = true,
) {
  const imports = new PostgresImportRepository(sql, kinds, plan)
  const dependencies: ImportHandlerDependencies = {
    roleOf: async (groupId, userId) =>
      (await sql<{ role: GroupRole }[]>`
        SELECT role FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}
      `)[0]?.role ?? null,
    imports,
    uploads: imports.uploads,
    largeImports: () => largeImports,
    kinds,
    readLimit: importReadLimit(),
  }
  return {
    mayCreate: createImportMayCreateHandler(dependencies),
    create: createImportCreateHandler(dependencies),
    get: createImportGetHandler(dependencies),
    list: createImportListHandler(dependencies),
    check: createImportCheckHandler(dependencies),
    commit: createImportCommitHandler(dependencies),
    options: createImportOptionsHandler(dependencies),
    undo: createImportUndoHandler(dependencies),
    cancel: createImportCancelHandler(dependencies),
    startUpload: createImportUploadStartHandler(dependencies),
    putPart: createImportUploadPartHandler(dependencies),
    completeUpload: createImportUploadCompleteHandler(dependencies),
    deleteUpload: createImportUploadDeleteHandler(dependencies),
  }
}

export const actor = (userId: number) => ({ userId }) as Actor

export function job(id: string): OutboxEvent {
  return { id: uuidV7(), aggregateId: id } as OutboxEvent
}

/** A notes CSV with a header and one note per title. */
export function csv(...titles: string[]): Uint8Array {
  return new TextEncoder().encode(
    `title,body\n${titles.map((t) => `${t},Body of ${t}`).join(`\n`)}\n`,
  )
}

/** Uploads `file` as `userId` and runs the read job: the import, read. */
export async function uploaded(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  file: Uint8Array,
): Promise<ImportSummary> {
  const api = handlers(sql)
  const created = await api.create(
    new ImportCreateCommand({
      actor: actor(userId),
      groupId,
      kind: `notes`,
      fileName: `notes.csv`,
      file: await importUpload(file),
    }),
  )
  await importReadJob(sql, KINDS)(job(created.id))
  return await api.get(new ImportGetQuery({ actor: actor(userId), groupId, importId: created.id }))
}

/** Uploads, reads and saves `titles` as `userId`: the saved import. */
export async function saved(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  ...titles: string[]
) {
  const read = await uploaded(sql, groupId, userId, csv(...titles))
  await handlers(sql).commit(
    new ImportCommitCommand({
      actor: actor(userId),
      groupId,
      importId: read.id,
      mapping: { title: 0, body: 1 },
    }),
  )
  await importCommitJob(sql, NO_BILLING)(job(read.id))
  return read.id
}
