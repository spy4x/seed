import { pushSubscribeRequestSchema, pushUnsubscribeRequestSchema } from "@spy4x/platform/model"
import { PushRegisterCommand, PushRemoveCommand } from "../../cqrs/commands.ts"
import type { PushRegisterResult, PushRemoveResult } from "../../cqrs/commands.ts"
import { PushListQuery } from "../../cqrs/queries.ts"
import type { PushListResult } from "../../cqrs/queries.ts"
import type { Actor } from "@domain/identity"
import type { Operations } from "@spy4x/realtime/operations"
import { expectNoPayload, parsePayload } from "@spy4x/realtime"
import type { OperationBuses } from "../operation-buses.ts"
import { operationRequest } from "../../cqrs/actor.ts"

/** What the push socket requests need from the app. */
export interface PushOperationDependencies {
  register(command: PushRegisterCommand): Promise<PushRegisterResult>
  remove(command: PushRemoveCommand): Promise<PushRemoveResult>
  list(query: PushListQuery): Promise<PushListResult>
}

/** {@link createPushOperations} with each request dispatched on its bus. */
export function pushOperationsOnBuses(
  { commandBus, queryBus }: OperationBuses,
): Operations<Actor> {
  return createPushOperations({
    register: (command) => commandBus.execute(command),
    remove: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
  })
}

/**
 * `push.register`, `push.remove` and `push.list`: the person's own devices. Payloads are parsed with
 * the schemas the REST route uses, and the commands run on the same bus, so a retry with the same
 * idempotency key registers or removes a device once.
 */
export function createPushOperations(dependencies: PushOperationDependencies): Operations<Actor> {
  return {
    "push.register": {
      kind: "command",
      handle: async ({ actor, requestId, payload, idempotencyKey }) => {
        const { subscription, deviceId } = parsePayload(
          pushSubscribeRequestSchema,
          payload,
        )
        return await dependencies.register(
          new PushRegisterCommand({
            actor,
            subscription,
            deviceId,
            request: operationRequest({ actor, requestId }),
            idempotencyKey,
          }),
        )
      },
    },
    "push.remove": {
      kind: "command",
      handle: async ({ actor, requestId, payload, idempotencyKey }) => {
        const { deviceId } = parsePayload(
          pushUnsubscribeRequestSchema,
          payload,
        )
        return await dependencies.remove(
          new PushRemoveCommand({
            actor,
            deviceId,
            request: operationRequest({ actor, requestId }),
            idempotencyKey,
          }),
        )
      },
    },
    "push.list": {
      kind: "query",
      handle: async ({ actor, payload }) => {
        expectNoPayload(payload)
        return await dependencies.list(new PushListQuery({ actor }))
      },
    },
  }
}
