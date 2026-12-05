import { tokenMessagesOf } from "../cqrs/token-scope.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { config } from "./config.ts"
import { noteListCursor } from "./note-list-cursor.ts"
import { tokenMessages } from "./session-gate.ts"

/** The token API's resources for this server's settings: `index.ts` mounts their routes. */
export const tokenApiResources = createTokenApiResources({ notes: config.notes, noteListCursor })

// The buses' gate lets a token send only the messages of the same list.
for (const [message, need] of tokenMessagesOf(tokenApiResources)) tokenMessages.set(message, need)
