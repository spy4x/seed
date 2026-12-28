import type { FieldErrors } from "@spy4x/validation"

/**
 * The notes' errors. The package's other modules import them from here, never from `+lib.ts`, so
 * the Vite dev server loads each class once and `instanceof NoteError` holds
 * (`tests/no-lib-back-imports.test.ts`).
 *
 * @module
 */

export type NoteErrorCode =
  | "GROUP_NOT_FOUND"
  | "ID_ALREADY_EXISTS"
  | "INVALID_CURSOR"
  | "INVALID_REQUEST"
  | "NOTE_NOT_FOUND"
  | "SAME_GROUP"
  | "ROLE_INSUFFICIENT"
  | "SEARCH_RATE_LIMITED"
  | "SEARCH_TOO_SLOW"
  | "VERSION_CONFLICT"

export class NoteError extends Error {
  constructor(
    public readonly code: NoteErrorCode,
    message: string,
    /** Each failed field's code and rule, when a schema refused the request. */
    public readonly fields?: FieldErrors,
  ) {
    super(message)
    this.name = "NoteError"
  }
}

/**
 * An update or delete named a version the note has moved past. It carries the version the note
 * is at now, so the client can reread it and decide, instead of overwriting a change it never saw.
 */
export class NoteVersionConflictError extends NoteError {
  constructor(public readonly currentVersion: number) {
    super("VERSION_CONFLICT", "The note was changed by someone else")
    this.name = "NoteVersionConflictError"
  }
}
