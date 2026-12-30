import { type } from "arktype"
import { changesAfterSchema } from "@spy4x/realtime/changes"
import { GroupError, parseChangesWindowParam } from "@domain/groups"

/** Both REST routes use the same decimal sequence format for a cursor and a full read. */
export function parseChangesParams(query: Record<string, string>) {
  const after = changesAfterSchema(query.after ?? "")
  if (after instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "after must be a non-negative integer")
  }
  const fullReadSince = query.fullReadSince === undefined
    ? undefined
    : changesAfterSchema(query.fullReadSince)
  if (fullReadSince instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "fullReadSince must be a non-negative integer")
  }
  return { after, fullReadSince, window: parseChangesWindowParam(query.window) }
}
