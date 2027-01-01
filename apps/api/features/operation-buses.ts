import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"

/** The buses a feature's operations dispatch through; `services/realtimeHub.ts` hands them over. */
export interface OperationBuses {
  commandBus: Pick<CommandBus, `execute`>
  queryBus: Pick<QueryBus, `execute`>
}
