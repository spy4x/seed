import { type ReadonlySignal, signal } from "@preact/signals"
import { createSyncRunner } from "@spy4x/realtime/sync-runner"
import {
  currentLayer as offlineLayer,
  type OfflineLayer,
  type OfflineStorage,
  type OfflineTransport,
} from "./index.ts"
import {
  browserDatabases,
  countQueueOnce,
  type QueueDatabases,
  sendQueueOnce,
  warnRefused,
} from "./send-once.ts"
import {
  countUnsent,
  type UnsentWait,
  watchQueue,
  watchUnsent as watchLayerUnsent,
} from "./unsent.ts"

/** Context of the signed-in session whose queued writes are checked before leaving it. */
export interface WatchUnsentContext {
  userId: number
  transport: OfflineTransport
  storage?: OfflineStorage
  databases?: QueueDatabases
  deadlineMs: number
  online: ReadonlySignal<boolean>
  canSend: () => boolean
  isCurrent: () => boolean
  discard?: () => void
  forgetting: Promise<void>
}

/**
 * Watches the signed-in user's unsent queue for a sign-out dialog, or answers `null` when no write
 * waits. Waits for pending deletions and the layer's queue read up to `deadlineMs`, falling back to
 * reading the device queue directly when no layer is open or the read stalls.
 */
export async function watchUnsentSession(context: WatchUnsentContext): Promise<UnsentWait | null> {
  const { userId, deadlineMs, online, canSend, isCurrent, forgetting } = context
  if (offlineLayer()?.userId !== userId) {
    await within(forgetting, deadlineMs, undefined)
    if (!isCurrent()) return null
  }
  // The deletion's end may have opened the layer.
  const running = offlineLayer()
  if (running?.userId !== userId) return await watchLeftQueue(context)
  const read = await within(running.loaded.then(() => true), deadlineMs, false)
  if (!isCurrent() || offlineLayer() !== running) return null
  if (!read || !running.queueRead.value) return await watchUnreadLayer(context, running)
  if (running.queued.value.length === 0) return null
  return watchLayerUnsent({
    layer: running,
    online,
    canSend,
  })
}

/**
 * A guest move needs positive evidence of an empty queue. In particular, never start the
 * detached sender here: it deletes refused writes and reports completion.
 */
export async function checkGuestWrites(
  context: Omit<WatchUnsentContext, `transport`>,
  action: `inspect` | `send`,
): Promise<`empty` | `pending` | `conflict` | `blocked`> {
  const { userId, deadlineMs, isCurrent, online, canSend } = context
  try {
    if (offlineLayer()?.userId !== userId) {
      if (!await within(context.forgetting.then(() => true), deadlineMs, false)) return `blocked`
    }
    const layer = offlineLayer()
    if (layer?.userId !== userId) {
      const count = await countDeviceQueue(context)
      if (!isCurrent() || offlineLayer() !== layer || typeof count !== `number`) return `blocked`
      if (count === 0) return `empty`
      return action === `inspect` ? `pending` : `blocked`
    }
    if (!await within(layer.loaded.then(() => true), deadlineMs, false)) return `blocked`
    const current = () => isCurrent() && offlineLayer() === layer
    // Startup tolerates read failures, and another tab may have written without notifying us.
    const refresh = async () =>
      current() && await within(layer.collections.reload().then(() => true), deadlineMs, false)
    if (!await refresh() || !current()) return `blocked`
    const { unsent, conflicts } = countUnsent(layer)
    if (conflicts) return `conflict`
    if (!unsent) return `empty`
    if (action === `inspect`) return `pending`
    if (!online.value || !canSend()) return `blocked`
    await layer.runner.kick()
    if (!await refresh() || !current() || !online.value || !canSend()) return `blocked`
    const left = countUnsent(layer)
    if (left.conflicts) return `conflict`
    return left.unsent || layer.runner.getState().failures ? `blocked` : `empty`
  } catch {
    return `blocked`
  }
}

/** What `work` resolves to, or `late` when `ms` pass first. Rejects as `work` does. */
function within<T, L>(work: Promise<T>, ms: number, late: L): Promise<T | L> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<L>((resolve) => timer = setTimeout(() => resolve(late), ms))
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

/** An unknown database list keeps the deadline policy. A known queue must be proven empty. */
async function countDeviceQueue(
  context: Omit<WatchUnsentContext, `transport`>,
): Promise<number | `unlisted` | `unreadable`> {
  const { databases = browserDatabases, deadlineMs } = context
  try {
    const names = await within(databases.list(), deadlineMs, undefined)
    if (!names) return `unlisted`
    return await within(countQueueOnce(context, names), deadlineMs, `unreadable` as const)
  } catch {
    return `unreadable`
  }
}

/**
 * The layer's queue, watched for a sign-out, when the layer has not read it within `deadlineMs`:
 * the count comes from the device until the layer has read it, and the layer's own counts from
 * then on, so the dialog follows its sends and closes once the queue is empty.
 */
async function watchUnreadLayer(
  context: WatchUnsentContext,
  layer: OfflineLayer,
): Promise<UnsentWait | null> {
  const known = await countDeviceQueue(context)
  if (known === 0 || !context.isCurrent() || offlineLayer() !== layer) return null
  return watchQueue({
    counts: () =>
      layer.queueRead.value
        ? countUnsent(layer)
        : { unsent: typeof known === `number` ? known : 1, conflicts: 0, reviewGroupId: null },
    runner: layer.runner,
    online: context.online,
    canSend: context.canSend,
  })
}

/**
 * The queue of `userId` that lies on the device with no layer open, watched for a sign-out, or
 * `null` when it holds nothing. "Send" sends it as a start with the module off does, retrying with
 * backoff. With no layer there is no chooser: a write the server refuses is dropped, as
 * {@link sendQueueOnce} does, so it counts as sendable here.
 */
async function watchLeftQueue(context: WatchUnsentContext): Promise<UnsentWait | null> {
  const { userId, transport, storage, databases, online, canSend, isCurrent } = context
  const count = await countDeviceQueue(context)
  if (count === 0 || count === `unlisted` || !isCurrent()) return null
  // Keep one unresolved change in the dialog until the queue can be read.
  const unsent = signal(count === `unreadable` ? 1 : count)
  const runner = createSyncRunner({
    async flush() {
      const result = await sendQueueOnce({ userId, transport, storage, databases })
      if (!result.done) return `unreachable`
      // This warning stays visible on the signed-out page. Never put private titles in it.
      warnRefused(result.refused.length)
      unsent.value = 0
    },
  })
  const wait = watchQueue({
    counts: () => ({ unsent: unsent.value, conflicts: 0, reviewGroupId: null }),
    runner,
    online,
    canSend,
  })
  return {
    view: wait.view,
    discard: context.discard,
    send() {
      if (!isCurrent()) return
      wait.send()
      // Starting runs it once at once, then on reconnect and with backoff.
      runner.start()
    },
    dispose() {
      wait.dispose()
      runner.stop()
    },
  }
}
