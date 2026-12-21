import { CommandBus } from "@spy4x/platform/cqrs"
import { refuseViewOnly } from "../cqrs/session-gate.ts"
import { sessionGate } from "./session-gate.ts"

export const commandBus = new CommandBus()
commandBus.use(sessionGate)
// Before idempotency (`useCommandMiddleware`), so a refused view stores no key.
commandBus.use(refuseViewOnly)
