/**
 * The resources of the personal-token API (`/api/v1`, docs/token-api.md): the one list the route
 * mount (`index.ts`) and the session gate both read: `services/token-api.ts` builds it and fills
 * the gate with it (`fillTokenMessages`). The notes are listed only while they are on, and their
 * files only while the files are on too; the tags always, as they stay on with `NOTES=false`, and
 * the group's own reads and export always, as groups have no switch. A
 * product adds its own resource here (docs/token-api.md, "Adding routes for a product").
 *
 * @module
 */

import type { NotesSetup } from "@server/notes/setup.ts"
import type { TokenApiResource } from "../routes/token-api.ts"
import { NOTE_ATTACHMENTS_TOKEN_RESOURCE } from "./attachments/token-resource.ts"
import {
  createGroupsTokenResource,
  type GroupsTokenResourceSetup,
} from "./groups/token-resource.ts"
import type { NoteListDependencies } from "./notes/list.ts"
import { createNotesTokenResource } from "./notes/token-resource.ts"
import { TAGS_TOKEN_RESOURCE } from "./tags/token-resource.ts"

/** What the resources need from the app. */
export interface TokenApiResourcesSetup {
  /** The notes switch: off, the notes' routes answer 404 and their messages leave the scope. */
  notes: NotesSetup
  /**
   * Whether the files are on (`FILES`, `isFilesOn`): off, the notes' file routes answer 404 and
   * their messages leave the scope.
   */
  filesOn: boolean
  noteListCursor: NoteListDependencies[`cursor`]
  activityCursor: GroupsTokenResourceSetup[`activityCursor`]
  exportByUser: GroupsTokenResourceSetup[`exportByUser`]
}

/** Every resource the token API serves with `setup`. */
export function createTokenApiResources(
  { notes, filesOn, noteListCursor, activityCursor, exportByUser }: TokenApiResourcesSetup,
): readonly TokenApiResource[] {
  return [
    ...(notes.on ? [createNotesTokenResource(noteListCursor)] : []),
    ...(notes.on && filesOn ? [NOTE_ATTACHMENTS_TOKEN_RESOURCE] : []),
    TAGS_TOKEN_RESOURCE,
    createGroupsTokenResource({ activityCursor, exportByUser }),
  ]
}
