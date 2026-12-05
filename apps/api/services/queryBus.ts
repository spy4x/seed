import { QueryBus } from "@spy4x/platform/cqrs"
import { sessionGate } from "./session-gate.ts"

export const queryBus = new QueryBus()
queryBus.use(sessionGate)
