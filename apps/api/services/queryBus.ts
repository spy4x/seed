import { QueryBus } from "@spy4x/platform/cqrs"
import { sessionGate } from "./token-api.ts"

export const queryBus = new QueryBus()
queryBus.use(sessionGate)
