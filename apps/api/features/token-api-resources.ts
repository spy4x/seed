/**
 * The resources of the personal-token API (`/api/v1`, docs/token-api.md): the one list the route
 * mount (`index.ts`) and the session gate both read: `services/token-api.ts` builds it and fills
 * the gate with it (`fillTokenMessages`). The notes are listed only while they are on; the tags
 * always, as they stay on with `NOTES=false`. A product
 * adds its own resource here (docs/token-api.md, "Adding routes for a product").
 *
 * @module
 */

import type { NotesSetup } from "@server/notes/setup.ts"
import type { TokenApiResource } from "../routes/token-api.ts"
import type { NoteListDependencies } from "./notes/list.ts"
import { createNotesTokenResource } from "./notes/token-resource.ts"
import { TAGS_TOKEN_RESOURCE } from "./tags/token-resource.ts"

/** What the resources need from the app. */
export interface TokenApiResourcesSetup {
  /** The notes switch: off, the notes' routes answer 404 and their messages leave the scope. */
  notes: NotesSetup
  noteListCursor: NoteListDependencies[`cursor`]
}

/** Every resource the token API serves with `setup`. */
export function createTokenApiResources(
  { notes, noteListCursor }: TokenApiResourcesSetup,
): readonly TokenApiResource[] {
  return [
    ...(notes.on ? [createNotesTokenResource(noteListCursor)] : []),
    TAGS_TOKEN_RESOURCE,
  ]
}
