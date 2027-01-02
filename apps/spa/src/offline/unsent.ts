import { computed, type ReadonlySignal, signal } from "@preact/signals"
import type { SyncRunner, SyncRunnerState } from "@spy4x/realtime/sync-runner"
import type { OfflineLayer } from "./index.ts"
import type { Collections, CollectionsOptions } from "@spy4x/realtime/collections"

/**
 * What a sign-out must know about the writes that have not reached the server: how many there are,
 * how many wait on the person's choice, and where that choice is made.
 */
export interface UnsentCounts {
  /** Every queued write, including those that wait on a choice. */
  unsent: number
  /**
   * The writes that never send by themselves: the server refused them (a conflict), or they are
   * held back by a parent in conflict.
   */
  conflicts: number
  /**
   * The group of the first write that waits on a choice: its notes page shows the chooser, and its
   * tags page too, the one page left for it with the notes off.
   */
  reviewGroupId: string | null
}

/** Read only the fields common to the registered outboxes, in parent-first order. */
export function queuedWrites(
  collections: Collections,
  definitions: CollectionsOptions[`collections`],
) {
  const held = new Set(
    collections.waiting().filter((entry) => entry.onPerson)
      .map((entry) => `${entry.collection}\0${entry.entityId}`),
  )
  return definitions.flatMap((definition) =>
    collections.get(definition).outbox.entries().map((entry) => ({
      collection: definition.name,
      payload: entry.payload as { groupId: string; name?: string; title?: string },
      conflict: entry.status === `conflict` || held.has(`${definition.name}\0${entry.entityId}`),
    }))
  )
}

/** Counts the layer's queued writes as {@link UnsentCounts}. */
export function countUnsent(layer: OfflineLayer): UnsentCounts {
  const writes = layer.queued.value
  const stuck = writes.filter((write) => write.conflict)
  return {
    unsent: writes.length,
    conflicts: stuck.length,
    reviewGroupId: stuck[0]?.payload.groupId ?? null,
  }
}

/** Where the wait for the queue stands, in the words `UnsentChangesDialog` takes. */
export type UnsentState = "ask" | "sending" | "offline" | "retrying"

/** What the sign-out dialog shows. */
export interface UnsentView extends UnsentCounts {
  /** Writes that reached the server since the person chose to send. */
  sent: number
  state: UnsentState
}

/** The queue watched while a sign-out waits for it. */
export interface UnsentWait {
  view: ReadonlySignal<UnsentView>
  /** "Send, then sign out": sends the queue now. The runner keeps retrying with its backoff. */
  send(): void
  /** Confirm deletion of a queue an older page left without a decision. */
  discard?(): void
  /** Stops watching the runner. */
  dispose(): void
}

/** Options of {@link watchUnsent}. */
export interface WatchUnsentOptions {
  layer: OfflineLayer
  /** Whether the browser has a network; a signal, so the view follows it. */
  online: ReadonlySignal<boolean>
  /** Whether the queue may be sent now: the page is signed in as its user, with a network. */
  canSend(): boolean
}

/** Watches the layer's queue for a sign-out, as {@link watchQueue} does. */
export function watchUnsent({ layer, ...rest }: WatchUnsentOptions): UnsentWait {
  return watchQueue({ counts: () => countUnsent(layer), runner: layer.runner, ...rest })
}

/** Options of {@link watchQueue}. */
export interface WatchQueueOptions extends Omit<WatchUnsentOptions, "layer"> {
  /** The queue's counts as they are now; it reads signals, so the view follows them. */
  counts(): UnsentCounts
  /** What sends the queue. */
  runner: Pick<SyncRunner, "getState" | "subscribe" | "kick">
}

/**
 * Watches a queue for a sign-out. Before {@link UnsentWait.send} the state is `ask`; after it,
 * `offline` while nothing can be sent, `retrying` while the runner waits after a failed run, and
 * `sending` otherwise. The runner already sends on reconnect and retries with backoff, so nothing
 * here sends twice: `send` only asks it to run now.
 */
export function watchQueue(
  { counts: read, runner: sender, online, canSend }: WatchQueueOptions,
): UnsentWait {
  const runner = signal<SyncRunnerState>(sender.getState())
  const stop = sender.subscribe((state) => runner.value = state)
  const sendingFrom = signal<number | null>(null)
  const view = computed((): UnsentView => {
    const counts = read()
    const sendable = counts.unsent - counts.conflicts
    const from = sendingFrom.value
    if (from === null) return { ...counts, sent: 0, state: "ask" }
    const sent = Math.max(0, from - sendable)
    // Read both signals on every run, so the view follows the network and the runner.
    const offline = !online.value || !canSend()
    const failing = runner.value.failures > 0 && !runner.value.running
    return {
      ...counts,
      sent,
      state: offline ? "offline" : failing ? "retrying" : "sending",
    }
  })
  return {
    view,
    send() {
      if (sendingFrom.value !== null) return
      const counts = read()
      sendingFrom.value = counts.unsent - counts.conflicts
      void sender.kick()
    },
    dispose: stop,
  }
}
