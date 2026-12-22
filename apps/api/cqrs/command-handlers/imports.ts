import {
  ImportCancelCommand,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportOptionsCommand,
  ImportUndoCommand,
} from "@domain/imports"
import type { CommandHandler } from "@spy4x/platform/cqrs"
import {
  createImportCancelHandler,
  createImportCommitHandler,
  createImportCreateHandler,
  createImportOptionsHandler,
  createImportUndoHandler,
} from "../../features/imports/handlers.ts"
import { importDependencies } from "../import-dependencies.ts"

export const importCreateHandler: CommandHandler<ImportCreateCommand> = createImportCreateHandler(
  importDependencies,
)

export const importCommitHandler: CommandHandler<ImportCommitCommand> = createImportCommitHandler(
  importDependencies,
)

export const importOptionsHandler: CommandHandler<ImportOptionsCommand> =
  createImportOptionsHandler(importDependencies)

export const importUndoHandler: CommandHandler<ImportUndoCommand> = createImportUndoHandler(
  importDependencies,
)

export const importCancelHandler: CommandHandler<ImportCancelCommand> = createImportCancelHandler(
  importDependencies,
)
