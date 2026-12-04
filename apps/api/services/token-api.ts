import { createAppSessionGate } from "../cqrs/session-gate.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { config } from "./config.ts"
import { noteListCursor } from "./note-list-cursor.ts"

/** The token API's resources for this server's settings: `index.ts` mounts their routes. */
export const tokenApiResources = createTokenApiResources({ notes: config.notes, noteListCursor })

/** The buses' gate: a token may send only the messages of {@link tokenApiResources}. */
export const sessionGate = createAppSessionGate(tokenApiResources)
