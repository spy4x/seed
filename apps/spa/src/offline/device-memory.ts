import { createSignedInHint } from "@spy4x/platform/browser/signed-in-hint"
import { clearBrowserStorage } from "../browser-storage.ts"
import type { SessionUser } from "../state/session.ts"
import { forgetDeviceCopy, type OfflineStorage, readsDatabase } from "./index.ts"
import { browserDatabases, type QueueDatabases } from "./send-once.ts"

/**
 * Who was signed in on this device, kept in `localStorage` under the key it has always had, so the
 * app can open with no network: the cookie says nothing until the server is reached. It is a hint
 * for what to show, never a credential.
 */
const signedInHint = createSignedInHint<SessionUser>(`offline:session`, {
  validate: (value): value is SessionUser =>
    typeof value === `object` && value !== null &&
    typeof (value as { id?: unknown }).id === `number`,
})

/**
 * The person whose queue of unsent writes the device kept when their session ended on the server.
 * Only their own next sign-in opens it; anyone else's sign-in, or a chosen sign-out, deletes it.
 */
const keptQueue = createSignedInHint<number>(`offline:kept-queue`, {
  validate: (value): value is number => typeof value === `number`,
})

/**
 * Set by a chosen sign-out until the next sign-in. Every tab of the browser shares it, so a session
 * end that another tab of the same person sees a moment later does not keep the queue the person
 * chose to delete.
 */
const chosenSignOut = createSignedInHint(`offline:signed-out`)

/**
 * The users whose copies on this device are owed a deletion, kept in `localStorage` beside the
 * remembered user (the library's holder is a safe JSON value under one key, which is all this
 * needs). An id is written before its deletion starts and removed only after the device has
 * deleted the copies, so a page that closes in between, or a device that refuses, leaves the next
 * start knowing whose copies to delete.
 */
const owedDeletions = createSignedInHint<number[]>(`offline:owed-deletion`, {
  validate: (value): value is number[] =>
    Array.isArray(value) && value.every((id) => typeof id === `number`),
})

/** Whether the IndexedDB database `name` holds something of one of `userIds`. */
function belongsTo(name: string, userIds: readonly number[]): boolean {
  return userIds.some((id) =>
    name === readsDatabase(id) || name === `offline:user:${id}` ||
    name.startsWith(`offline:user:${id}:`)
  )
}

/** Whether the IndexedDB database `name` is one of the queues of unsent writes of `userId`. */
function isQueueOf(name: string, userId: number): boolean {
  return name === `offline:user:${userId}:outbox` || name === `offline:user:${userId}:tags-outbox`
}

/**
 * Owns what the device remembers of signed-in users and the deletions owed to IndexedDB: hints,
 * kept queues, owed deletions, and wiping the browser on sign-out or user switch.
 */
export interface DeviceMemory {
  owedIds(): number[]
  isKeptQueue(userId: number): boolean
  clearChosenSignOut(): void
  claimKeptQueue(userId: number): void
  whenForgettingSettled(): Promise<void>
  settleOwed(storage?: OfflineStorage, also?: number): Promise<void>
  deleteDatabases(
    databases?: QueueDatabases,
    userIds?: readonly number[],
    keepQueueOf?: number,
  ): void
  trackLayerDeletion(userId: number, stopAndForget: () => Promise<void>): void
  rememberUser(user: SessionUser, storage?: OfflineStorage, databases?: QueueDatabases): void
  forgetUser(storage?: OfflineStorage): Promise<void>
  wipeDevice(storage?: OfflineStorage, databases?: QueueDatabases): Promise<void>
  wipeDeviceKeepingQueue(storage?: OfflineStorage, databases?: QueueDatabases): Promise<void>
  recallUser(): SessionUser | null
}

/**
 * Creates the device memory controller wired to the runtime `offline` module switch.
 */
export function createDeviceMemory(isOfflineOn: () => boolean): DeviceMemory {
  const owedIds = (): number[] => owedDeletions.recall() ?? []

  const owe = (userId: number): void => {
    const ids = owedIds()
    if (!ids.includes(userId)) owedDeletions.remember([...ids, userId])
  }

  const disown = (userId: number): void => {
    const rest = owedIds().filter((id) => id !== userId)
    if (rest.length > 0) owedDeletions.remember(rest)
    else owedDeletions.forget()
  }

  /** The deletions started on this page, in order; resolved when all of them have been tried. */
  let forgetting: Promise<void> = Promise.resolve()

  /** The users {@link settleOwed} is deleting for right now, so a second caller starts no second. */
  const settling = new Set<number>()

  /**
   * Queues one deletion. Only a deletion that succeeded ends the debt; a failed one is reported and
   * stays owed for the next start.
   */
  const settle = (userId: number, deletion: () => Promise<void>): void => {
    forgetting = forgetting.then(deletion).then(
      () => disown(userId),
      (error) => {
        console.warn(
          `The copies of user ${userId} kept on this device could not be deleted. ` +
            `The next start tries again.`,
          error,
        )
      },
    )
  }

  /**
   * Deletes the copies of every user who is owed it, `also` included even on a device that could
   * not write the marker. Resolves once every deletion was tried; it never rejects.
   */
  const settleOwed = (storage?: OfflineStorage, also?: number): Promise<void> => {
    const ids = new Set(owedIds())
    if (also !== undefined) ids.add(also)
    for (const id of ids) {
      if (settling.has(id)) continue
      settling.add(id)
      settle(id, () => forgetDeviceCopy(id, storage).finally(() => settling.delete(id)))
    }
    return forgetting
  }

  /**
   * Queues the deletion of the app's IndexedDB databases after the deletions already queued, so a
   * copy those finish is not opened again afterwards: every database, or only those of `userIds`,
   * but the queues of `keepQueueOf`.
   */
  const deleteDatabases = (
    databases: QueueDatabases = browserDatabases,
    userIds?: readonly number[],
    keepQueueOf?: number,
  ): void => {
    forgetting = forgetting.then(async () => {
      try {
        const listed = (await databases.list() ?? []).filter((name) =>
          keepQueueOf === undefined || !isQueueOf(name, keepQueueOf)
        )
        const names = userIds ? listed.filter((name) => belongsTo(name, userIds)) : listed
        const results = await Promise.allSettled(names.map((name) => databases.delete(name)))
        const failed = results.find((result) => result.status === `rejected`)
        if (failed) throw failed.reason
      } catch (error) {
        console.warn(`The data this app kept on the device could not all be deleted.`, error)
      }
    })
  }

  const forgetUser = (storage?: OfflineStorage): Promise<void> => {
    const remembered = signedInHint.recall()
    signedInHint.forget()
    if (remembered) owe(remembered.id)
    return settleOwed(storage, remembered?.id)
  }

  const wipeDevice = (storage?: OfflineStorage, databases?: QueueDatabases): Promise<void> => {
    // Before the kept queue goes, so another tab that keeps it after this sees the choice.
    chosenSignOut.remember(true)
    keptQueue.forget()
    void forgetUser(storage)
    void clearBrowserStorage()
    deleteDatabases(databases)
    return forgetting
  }

  const wipeDeviceKeepingQueue = (
    storage?: OfflineStorage,
    databases?: QueueDatabases,
  ): Promise<void> => {
    const owner = isOfflineOn() ? keptQueue.recall() ?? signedInHint.recall()?.id : undefined
    if (owner === undefined) return wipeDevice(storage, databases)
    // Kept before the hint is forgotten, so a page closed in between still knows whose queue it is.
    keptQueue.remember(owner)
    // Read after the write: a chosen sign-out in another tab, before or meanwhile, wins.
    if (chosenSignOut.recall()) return wipeDevice(storage, databases)
    void forgetUser(storage)
    void clearBrowserStorage()
    deleteDatabases(databases, undefined, owner)
    return forgetting
  }

  const rememberUser = (
    user: SessionUser,
    storage?: OfflineStorage,
    databases?: QueueDatabases,
  ): void => {
    if (!isOfflineOn()) return
    const others = [...new Set([signedInHint.recall()?.id, keptQueue.recall() ?? undefined])]
      .filter((id): id is number => id !== undefined && id !== user.id)
    if (others.length === 0) {
      signedInHint.remember(user)
      return
    }
    // Owed before the hint names the new person, so a page closed in between still deletes them.
    for (const id of others) owe(id)
    keptQueue.forget()
    void clearBrowserStorage()
    signedInHint.remember(user)
    for (const id of others) void settleOwed(storage, id)
    deleteDatabases(databases, others)
  }

  const trackLayerDeletion = (userId: number, stopAndForget: () => Promise<void>): void => {
    // `forgetUser` got here first and owes this person's deletion. The layer still clears its own
    // copy, so an answer that arrives after the sign-out is not saved; `forgetUser` reports a refusal.
    if (settling.has(userId)) {
      void stopAndForget().catch(() => {})
      return
    }
    // Owed until the device has deleted them: a page closed before that leaves the next start to it.
    owe(userId)
    settling.add(userId)
    const deleting = stopAndForget().finally(() => settling.delete(userId))
    // A refusal is reported by `settle`, which may only get to it after an earlier deletion.
    deleting.catch(() => {})
    settle(userId, () => deleting)
  }

  return {
    owedIds,
    isKeptQueue: (userId) => keptQueue.recall() === userId,
    clearChosenSignOut: () => chosenSignOut.forget(),
    claimKeptQueue: (userId) => {
      if (keptQueue.recall() === userId) keptQueue.forget()
    },
    whenForgettingSettled: () => forgetting,
    settleOwed,
    deleteDatabases,
    trackLayerDeletion,
    rememberUser,
    forgetUser,
    wipeDevice,
    wipeDeviceKeepingQueue,
    recallUser: () => isOfflineOn() ? signedInHint.recall() : null,
  }
}
