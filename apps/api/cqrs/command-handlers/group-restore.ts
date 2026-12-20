import { GroupRestoreCommand } from "@domain/groups"
import { db } from "../../services/db.ts"
import { createGroupRestoreHandler } from "../../features/groups/handlers.ts"
import type { CommandHandler } from "@spy4x/platform/cqrs"
import { freeGroupCap, groupPlanOf } from "../free-group-cap.ts"

export const groupRestoreHandler: CommandHandler<GroupRestoreCommand> = createGroupRestoreHandler(
  db.group,
  { freeGroupCap, planOf: groupPlanOf },
)
