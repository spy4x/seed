import { batch, type Signal, signal } from "@preact/signals"
import type { Message } from "@ui/shell/message.ts"
import type { RemovalFailure } from "@ui/shell/row-removals.tsx"
import type { ApiTokensResult } from "./api-tokens.ts"
import { failureMessage } from "../i18n.ts"

/** What {@link createRowRemovals} needs from the list whose rows it takes out. */
export interface RowRemovalsOptions<T> {
  /** The list on the page; a removed row leaves it. */
  rows: Signal<readonly T[] | null>
  /** The row's name in a failure's message. */
  nameOf: (row: T) => string
  /** The message of a failure that came without its own. */
  fallback: Message
  send: (id: string) => Promise<ApiTokensResult<unknown>>
  /** Reads the list again after a removal, whether it worked or not. */
  reload: () => Promise<void>
  /**
   * What to say of a failed removal whose `row` is gone from the server's `list` while something
   * there still stands for it; `null` when nothing does, and `message`, what the failure says now,
   * when the row cannot tell.
   */
  leftover?: (row: T, list: readonly T[], message: Message | null) => Message | null
}

/** What a refused call says: the API's reason in the person's language, else `fallback`. */
export function refusedMessage(
  result: Extract<ApiTokensResult<unknown>, { ok: false }>,
  fallback: Message,
): Message {
  if (result.refusal) return { error: result.refusal }
  return result.error ? { text: result.error } : fallback
}

/**
 * The rows a person takes out of a list: a revoked token, a deleted set of credentials. Removals of
 * different rows run side by side, and what failed is kept per row.
 */
export function createRowRemovals<T extends { id: string }>(options: RowRemovalsOptions<T>) {
  const { rows, nameOf, fallback, send, reload, leftover } = options
  /** The rows being removed, in the order they were asked for. */
  const pendingIds = signal<ReadonlySet<string>>(new Set())
  /** The removals that failed, each until its own row is tried again. */
  const failures = signal<readonly RemovalFailure[]>([])
  /** Rows removed here: a list read before their removal ended may still name them. */
  const removed = new Set<string>()
  /** The row of each removal asked for, which the list may lack by the time its failure is told. */
  const asked = new Map<string, T>()

  return {
    pendingIds,
    failures,

    /** `list` without the rows removed here, for a read that may have started before that. */
    live(list: readonly T[]): T[] {
      return list.filter((row) => !removed.has(row.id))
    },

    /**
     * Tells the failures what the server's own list says: one whose row is gone has nothing left to
     * remove, so it says that, or what is left of it, instead of asking for another try.
     */
    settle(list: readonly T[]): void {
      const ids = new Set(list.map((row) => row.id))
      failures.value = failures.value.map((failure) => {
        if (ids.has(failure.id)) return failure
        const row = asked.get(failure.id)
        const message = row && leftover?.(row, list, failure.message) || null
        // The same object while it says the same: the page scrolls a new one into view.
        return message === failure.message ? failure : { ...failure, message }
      })
    },

    /**
     * Removes one row, then reads the list again. `true` when it was removed. Only a repeat for a
     * row still being removed is refused. A failure, an unreachable server included, resolves
     * `false`. The row leaves in the update that ends its removal, so the page can move focus to
     * the next one. It takes the row the person was asked about, because the list may have lost it
     * while the question was open.
     */
    async remove(row: T): Promise<boolean> {
      const { id } = row
      if (pendingIds.value.has(id)) return false
      asked.set(id, row)
      const name = nameOf(row)
      batch(() => {
        pendingIds.value = new Set([...pendingIds.value, id])
        failures.value = failures.value.filter((failure) => failure.id !== id)
      })
      let message: Message | null = null
      try {
        const result = await send(id)
        if (!result.ok) message = refusedMessage(result, fallback)
      } catch (cause) {
        message = failureMessage(cause, fallback)
      }
      batch(() => {
        if (message === null) {
          removed.add(id)
          rows.value = rows.value?.filter((one) => one.id !== id) ?? null
        } else {
          failures.value = [...failures.value, { id, name, message }]
        }
        pendingIds.value = new Set([...pendingIds.value].filter((one) => one !== id))
      })
      await reload()
      return message === null
    },
  }
}
