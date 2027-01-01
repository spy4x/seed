import { createSignedInHint } from "@spy4x/platform/browser/signed-in-hint"
import { clearBrowserStorage } from "../browser-storage.ts"
import type { SessionUser } from "../state/session.ts"
import { browserStorage, forgetDeviceCopy, type OfflineStorage, readsDatabase } from "./index.ts"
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

/** Database names are discards, "hold:<id>" waits for the owner, [] means only reads remain. */
const owedQueues = createSignedInHint<unknown[]>(`offline:owed-queues`, {
  validate: Array.isArray,
})

function queues(userId: number): string[] {
  return Object.values(browserStorage.writableCollections(userId)).map(({ database }) => database)
}

/** Whether the IndexedDB database `name` is one of the queues of unsent writes of `userId`. */
function isQueueOf(name: string, userId: number): boolean {
  return queues(userId).includes(name)
}

/**
 * Owns what the device remembers of signed-in users and the deletions owed to IndexedDB: hints,
 * kept queues, owed deletions, and wiping the browser on sign-out or user switch.
 */
export interface DeviceMemory {
  owedIds(): number[]
  discarding(userId: number): boolean
  holding(userId: number): boolean
  resolveQueue(userId: number, action: `discard` | `empty`): void
  clearChosenSignOut(): void
  claimKeptQueue(userId: number): void
  whenForgettingSettled(): Promise<void>
  retryDeletions(storage?: OfflineStorage, databases?: QueueDatabases): Promise<void>
  trackLayerDeletion(userId: number, stopAndForget: () => Promise<void>): void
  rememberUser(user: SessionUser, storage?: OfflineStorage, databases?: QueueDatabases): void
  forgetUser(storage?: OfflineStorage): Promise<void>
  wipeDevice(storage?: OfflineStorage, databases?: QueueDatabases, active?: number): Promise<void>
  wipeDeviceKeepingQueue(storage?: OfflineStorage, databases?: QueueDatabases): Promise<void>
  recallUser(): SessionUser | null
}

/**
 * Creates the device memory controller wired to the runtime `offline` module switch.
 */
export function createDeviceMemory(isOfflineOn: () => boolean): DeviceMemory {
  const owedIds = (): number[] => owedDeletions.recall() ?? []

  const decisions = () => {
    const names = owedQueues.recall()
    const held = new Set<number>()
    const discard = new Set<string>()
    if (names?.length === 0) return { held, discard }
    // An upgrade can retire a collection while another queue still needs deleting.
    for (const name of names ?? []) {
      if (typeof name !== `string` || discard.has(name)) continue
      if (/^hold:\d+$/.test(name)) held.add(Number(name.slice(5)))
      const owner = /^offline:user:(\d+):/.exec(name)
      if (owner && isQueueOf(name, Number(owner[1]))) discard.add(name)
    }
    if (held.size || discard.size) return { held, discard }
    // A missing decision on an older page could mean either discard or send. A present but
    // damaged discard marker still forbids replay, as before.
    const ids = owedIds()
    if (ids.length) {
      const kept = keptQueue.recall()
      let missing = true
      try {
        missing = localStorage.getItem(owedQueues.key) === null
      } catch {
        // A blocked read cannot confirm a discard.
      }
      for (const id of ids) {
        if (id === kept) continue
        if (missing) held.add(id)
        else for (const name of queues(id)) discard.add(name)
      }
    }
    return { held, discard }
  }

  const record = ({ held, discard }: ReturnType<typeof decisions>): void => {
    const names = [...discard, ...Array.from(held, (id) => `hold:${id}`)]
    if (names.length || owedIds().length) owedQueues.remember(names)
    else owedQueues.forget()
  }

  const discardOwners = (owners: (number | null | undefined)[]): void => {
    const state = decisions()
    for (const id of owners) {
      if (id == null || state.held.has(id)) continue
      for (const name of queues(id)) state.discard.add(name)
    }
    record(state)
  }

  const owe = (userId: number): void => {
    const names = decisions()
    const ids = owedIds()
    if (!ids.includes(userId)) owedDeletions.remember([...ids, userId])
    record(names)
  }

  const disown = (userId: number): void => {
    // Never erase the only evidence of an unresolved queue if storing the decision failed.
    if (!owedQueues.recall() && decisions().held.has(userId)) return
    const rest = owedIds().filter((id) => id !== userId)
    if (rest.length > 0) owedDeletions.remember(rest)
    else owedDeletions.forget()
    if (!rest.length && owedQueues.recall()?.length === 0) owedQueues.forget()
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
    if (ids.size && !owedQueues.recall()) record(decisions())
    if (also !== undefined) ids.add(also)
    for (const id of ids) {
      if (settling.has(id)) continue
      settling.add(id)
      settle(id, () => forgetDeviceCopy(id, storage).finally(() => settling.delete(id)))
    }
    return forgetting
  }

  const deletingQueues = new Set<string>()

  /** Delete only unfinished queues on retry. A failed or unavailable listing proves nothing. */
  const deleteDatabases = (
    databases: QueueDatabases = browserDatabases,
    userIds?: readonly number[],
    keepQueueOf?: number,
  ): void => {
    const due = new Set([...decisions().discard].filter((name) => !deletingQueues.has(name)))
    for (const name of due) deletingQueues.add(name)
    forgetting = forgetting.then(async () => {
      try {
        const listed = await databases.list()
        if (!listed) return
        const owners = new Set(userIds)
        const reads = new Set(userIds?.map(readsDatabase))
        const protectedOwners = userIds ? owners : decisions().held
        if (keepQueueOf !== undefined) protectedOwners.add(keepQueueOf)
        const protectedQueues = new Set([...protectedOwners].flatMap(queues))
        const names = listed.filter((name) => {
          if (due.has(name)) return true
          if (protectedQueues.has(name)) return false
          if (deletingQueues.has(name)) return false
          if (!userIds || reads.has(name)) return true
          const owner = /^offline:user:(\d+)(?:$|:)/.exec(name)
          return !!owner && owners.has(Number(owner[1]))
        })
        const results = await Promise.allSettled(names.map((name) => databases.delete(name)))
        // A queue absent from the listing is already gone, including after a page closed mid-wipe.
        const failedNames = new Set<string>()
        results.forEach((result, index) => {
          if (result.status === "rejected") failedNames.add(names[index])
        })
        const state = decisions()
        for (const name of due) if (!failedNames.has(name)) state.discard.delete(name)
        record(state)
        const failed = results.find((result) => result.status === `rejected`)
        if (failed) throw failed.reason
      } catch (error) {
        console.warn(`The data this app kept on the device could not all be deleted.`, error)
      } finally {
        for (const name of due) deletingQueues.delete(name)
      }
    })
  }

  const forgetUser = (storage?: OfflineStorage): Promise<void> => {
    const remembered = signedInHint.recall()
    signedInHint.forget()
    if (remembered) owe(remembered.id)
    return settleOwed(storage, remembered?.id)
  }

  const retryDeletions = (storage?: OfflineStorage, databases?: QueueDatabases) => {
    const ids = owedIds().filter((id) => !settling.has(id))
    const names = decisions()
    if (ids.length || [...names.discard].some((name) => !deletingQueues.has(name))) {
      record(names)
      void settleOwed(storage)
      deleteDatabases(databases, ids)
    }
    return forgetting
  }

  const wipeDevice = (
    storage?: OfflineStorage,
    databases?: QueueDatabases,
    active?: number,
  ): Promise<void> => {
    // Before the kept queue goes, so another tab that keeps it after this sees the choice.
    chosenSignOut.remember(true)
    const owners = [signedInHint.recall()?.id, keptQueue.recall(), active]
    discardOwners(owners)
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
    // A keep marker would hide a missing decision even if saving the hold later failed.
    if (!decisions().held.has(owner)) keptQueue.remember(owner)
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
    discardOwners(others)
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
    discarding: (userId) => {
      const { discard } = decisions()
      return discard.size > 0 && queues(userId).some((name) => discard.has(name))
    },
    holding: (userId) => decisions().held.has(userId),
    resolveQueue(userId, action) {
      const state = decisions()
      if (!state.held.delete(userId)) return
      if (action === `discard`) {
        for (const name of queues(userId)) state.discard.add(name)
      }
      record(state)
    },
    clearChosenSignOut: () => chosenSignOut.forget(),
    claimKeptQueue: (userId) => {
      if (keptQueue.recall() === userId) keptQueue.forget()
    },
    whenForgettingSettled: () => forgetting,
    retryDeletions,
    trackLayerDeletion,
    rememberUser,
    forgetUser,
    wipeDevice,
    wipeDeviceKeepingQueue,
    recallUser: () => isOfflineOn() ? signedInHint.recall() : null,
  }
}
