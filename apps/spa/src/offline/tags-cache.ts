import type { OutboxEntry } from "@spy4x/realtime/outbox"
import type { TagColor } from "@domain/tags"
import type { TagItem } from "../state/tags.ts"
import { type AggregateCache, createMemoryCache } from "./aggregate-cache.ts"
import { databasePrefix } from "./notes-cache.ts"

/** What the person wrote in a queued tag write: the outbox's payload. */
export interface TagPayload {
  groupId: string
  name: string
  color: TagColor
}

/** One queued tag write, as the outbox from `@spy4x/realtime/outbox` keeps it. */
export type TagEntry = OutboxEntry<TagPayload, TagItem>

/** The tags the server sent, kept on this device; `read` gives each with its count of notes. */
export type TagsCache = AggregateCache<TagItem>

/** A `TagsCache` in memory. */
export const createMemoryTagsCache = (): TagsCache => createMemoryCache<TagItem>()

/** The name of the queue database of one user's tags. */
export function tagsQueueDatabase(userId: number): string {
  return `${databasePrefix(userId)}:tags-outbox`
}
