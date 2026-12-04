import { CommandBus } from "@spy4x/platform/cqrs"
import { sessionGate } from "./token-api.ts"

export const commandBus = new CommandBus()
commandBus.use(sessionGate)
