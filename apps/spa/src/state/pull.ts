import type { ReadonlySignal } from "@preact/signals"
import { userChangeGroupId } from "@domain/identity"
import { GROUPS_RECOVERY_ID } from "@domain/groups"

/** What the pull reads and flushes: the stores, as far as the pull needs them. */
export interface PullDependencies {
  userId: number
  signal?: AbortSignal
  advance(groupId: string, sequence: number): void
  flushOutbox(): Promise<void>
  profile: { refresh(): Promise<void> }
  selection: { refresh(): Promise<void>; groupId: ReadonlySignal<string | null> }
  groups: {
    refresh(): Promise<void>
    groups: ReadonlySignal<readonly { id: string; changeSequence?: string }[]>
  }
  notes: { refresh(refreshId?: object): Promise<void>; groupId: ReadonlySignal<string | null> }
  /** The open group's tags, which the notes name; read with the notes. */
  tags?: { refresh(refreshId?: object): Promise<void>; groupId: ReadonlySignal<string | null> }
  /** The members of the group whose settings are open. */
  members: { refresh(): Promise<void>; groupId: ReadonlySignal<string | null> }
  /** The import that is open, read again on its group's hint (`import.*` events ride on it). */
  imports?: { refresh(): Promise<void>; groupId: ReadonlySignal<string | null> }
  /** The inbox: its unread count, and its list while the page is open. */
  notifications: { refresh(): Promise<void> }
  /** The person's display preferences, which they may have changed on another device. */
  preferences?: { refresh(): Promise<void> }
  /** The first-steps checklist and the tour, which the person may have closed in another tab.
   * Its `hint` reads only while the page that draws the card is open. */
  onboarding?: { hint(): Promise<void> }
  /** The person's weekly digest setting, which may have changed in another tab, via email or by
   * an operator. Its `hint` reads only while the profile page is open. */
  weeklyDigest?: { hint(): Promise<void> }
  /** Brings the device copy of a group that is not open up to date. */
  copies?: { pull(groupId: string): Promise<void> }
}

/**
 * The background pulls of the device copies of the groups that are not open. One worker runs them
 * one at a time. A group already waiting is not queued twice (a trigger that arrives while it
 * waits only moves the sequence it is recorded at), and one whose pull is running is queued again,
 * so a change that lands during the pull is read by the next one. A failed pull is logged and the
 * queue moves on; it never rejects.
 */
function createCopyQueue(
  { signal, copies, advance, notes, tags, members, imports }: PullDependencies,
) {
  const waiting = new Map<string, { sequence?: string }>()
  /** The sequence each group's copy was last pulled at. */
  const pulled = new Map<string, string>()
  let tail = Promise.resolve()
  return {
    /** Queues the copy of `groupId`, recorded at `sequence` once its pull resolves. */
    enqueue(groupId: string, sequence?: string): void {
      if (!copies) return
      const queued = waiting.get(groupId)
      if (queued) {
        queued.sequence = sequence
        return
      }
      const entry = { sequence }
      waiting.set(groupId, entry)
      tail = tail.then(async () => {
        waiting.delete(groupId)
        if (signal?.aborted) return
        try {
          await copies.pull(groupId)
          if (entry.sequence === undefined) pulled.delete(groupId)
          else {
            pulled.set(groupId, entry.sequence)
            // A background copy cannot vouch for a view opened while it was running.
            if (![notes, tags, members, imports].some((s) => s?.groupId.value === groupId)) {
              advance(groupId, Number(entry.sequence))
            }
          }
        } catch (error) {
          pulled.delete(groupId)
          console.warn(`The device copy of group ${groupId} could not be pulled.`, error)
        }
      })
    },
    pulledAt: (groupId: string) => pulled.get(groupId),
    /** Forgets the groups that are not in `ids`. */
    keep(ids: ReadonlySet<string>): void {
      for (const id of pulled.keys()) if (!ids.has(id)) pulled.delete(id)
    },
  }
}

/**
 * The read that follows a hint, a reconnect or the start-up: a missed frame costs one read and
 * never leaves a list wrong. `gap` names the group whose hint arrived; none means "read all".
 *
 * The notes of the open group are read only after the groups list is read, and only while that
 * group is still in it. A group that was deleted, or that the person left, is gone from the list,
 * so its notes are never requested (the server would answer "not found").
 *
 * The cost: the notes read waits for the groups read, which includes the deleted-groups fetch, and
 * a groups read that fails rejects the pull before the notes are read. A failed groups read
 * therefore skips the notes refresh of that pull; the next pull (the next hint, a reconnect)
 * reads both again.
 *
 * The members of the group whose settings are open follow the same rule, so a member who was just
 * removed never asks for the members of a group they left.
 *
 * A group moves to its listed sequence only when every open list of it was read. When one fails,
 * the other groups still move and the copies are still queued, then the pull rejects. The socket
 * then leaves the group's position where it was, and its next hint or check reads it again.
 *
 * The device copy of every other group in the list is pulled in the background, one group at a
 * time, for a group's hint (that group only) and for start-up, reconnect or recovery (all). The
 * returned promise does not wait for them. The groups the notes and tags stores hold are left out:
 * their own refresh pulls the copy.
 */
export function createPull(
  dependencies: PullDependencies,
  copyQueue = createCopyQueue(dependencies),
) {
  const {
    userId,
    profile,
    selection,
    groups,
    notes,
    tags,
    members,
    imports,
    notifications,
    onboarding,
    preferences,
    weeklyDigest,
  } = dependencies
  return async (hint?: { groupId: string }): Promise<void> => {
    if (dependencies.signal?.aborted) return
    const gap = hint?.groupId === GROUPS_RECOVERY_ID ? undefined : hint
    // The hint for this person's own changes (profile, push devices, selected group, inbox, the
    // first-steps checklist, preferences, weekly digest), sent after a change in another tab or a
    // notification.
    if (gap?.groupId === userChangeGroupId(userId)) {
      await Promise.all([
        profile.refresh(),
        selection.refresh(),
        notifications.refresh(),
        onboarding?.hint(),
        preferences?.refresh(),
        weeklyDigest?.hint(),
      ])
      // The selection may name a group this page has never read, such as a sample group written
      // after the page opened. Any other hint of the person's own leaves the list as it is.
      if (dependencies.signal?.aborted) return
      const selected = selection.groupId.value
      if (selected !== null && !groups.groups.value.some(({ id }) => id === selected)) {
        await groups.refresh()
      }
      return
    }
    // Writes made offline go out before anything is read, so the read shows their result.
    await dependencies.flushOutbox()
    if (dependencies.signal?.aborted) return
    // A full read also catches up on missed inbox, preference and weekly digest changes.
    if (!gap) {
      void notifications.refresh()
      void preferences?.refresh().catch(() => {})
      void weeklyDigest?.hint()
    }
    await Promise.all([selection.refresh(), groups.refresh()])
    if (dependencies.signal?.aborted) return
    // Keep the sequence from before the reads, even if another list arrives while they run.
    const listed = groups.groups.value
    const ids = new Set(listed.map((g) => g.id))
    const due = gap ? listed.filter(({ id }) => gap.groupId === id) : listed

    // One identity per hint: a later hint must never join a pull already under way.
    const refreshId = {}
    const views = [notes, tags, members, imports].map((store) => ({
      store,
      id: store?.groupId.value,
    }))
    const reads = await Promise.allSettled(
      views.map(({ store, id }) => {
        if (!store || !id || !ids.has(id) || (gap && gap.groupId !== id)) return
        return store === notes || store === tags ? store.refresh(refreshId) : store.refresh()
      }),
    )
    const unread = new Set(views.filter((_, i) => reads[i].status === "rejected").map((v) => v.id))
    copyQueue.keep(ids)
    for (const { id, changeSequence } of due) {
      // A switched view may have discarded its response or missed the read entirely.
      if (views.some((v) => (v.id === id) !== (v.store?.groupId.value === id))) continue
      if (id !== notes.groupId.value && id !== tags?.groupId.value) {
        copyQueue.enqueue(id, changeSequence)
      }
      if (changeSequence !== undefined && views.some((v) => v.id === id) && !unread.has(id)) {
        dependencies.advance(id, Number(changeSequence))
      }
    }
    const failed = reads.find((read) => read.status === "rejected")
    if (failed) throw failed.reason
  }
}

/** What {@link createChangeCheck} reads beside the pull: each group's sequence, and the inbox. */
export interface ChangeCheckDependencies extends PullDependencies {
  groups: {
    refresh(): Promise<void>
    groups: ReadonlySignal<readonly { id: string; changeSequence: string }[]>
  }
  /** `check` reads the inbox without dropping the pages an open list has loaded. */
  notifications: { refresh(): Promise<void>; check(): Promise<void> }
}

/**
 * What a page with no socket runs in place of hints (ADR 003, "Changes"). `full` is the pull
 * itself: the start, the browser back online, the tab shown again. Otherwise it is the cheap check
 * the timer and the page's own write run: it reads the groups list, which carries every group's
 * change sequence, and reads the open group's notes (and the members of the group whose settings
 * are open) again only when that group's sequence is not the one they were last read at. The inbox
 * belongs to the person and moves no group's sequence, so every check asks for it. It also pulls,
 * one at a time in the background, the device copy of each other group whose sequence is not the
 * one its copy was last pulled at.
 *
 * The sequence kept is the list's, read before the notes: a change that lands between the two
 * reads moves the sequence again, so the next check reads the notes once more and never skips it.
 * A copy's sequence is recorded only once its pull resolves, so a failed pull is tried again.
 */
export function createChangeCheck(dependencies: ChangeCheckDependencies) {
  const { groups, notes, tags, members, imports } = dependencies
  const copyQueue = createCopyQueue(dependencies)
  const pull = createPull(dependencies, copyQueue)
  const stores = [
    ["notes", notes],
    ...(tags ? [["tags", tags] as const] : []),
    ["members", members],
    ...(imports ? [["imports", imports] as const] : []),
  ] as const
  /** The group and the sequence each list was last read at. */
  const held = new Map<string, { groupId: string; sequence: string }>()
  const sequenceOf = (id: string) => groups.groups.value.find((g) => g.id === id)?.changeSequence

  return async (full: boolean): Promise<void> => {
    if (dependencies.signal?.aborted) return
    if (full) {
      // A pull that fails leaves nothing marked as read, so the next check reads every open list.
      held.clear()
      await pull()
      for (const [kind, store] of stores) {
        const groupId = store.groupId.value
        const sequence = groupId === null ? undefined : sequenceOf(groupId)
        if (groupId === null || sequence === undefined) held.delete(kind)
        else held.set(kind, { groupId, sequence })
      }
      return
    }
    await dependencies.flushOutbox()
    if (dependencies.signal?.aborted) return
    void dependencies.notifications.check()
    await groups.refresh()
    if (dependencies.signal?.aborted) return
    copyQueue.keep(new Set(groups.groups.value.map((g) => g.id)))
    for (const { id, changeSequence } of groups.groups.value) {
      const holds = id === notes.groupId.value || id === tags?.groupId.value
      if (!holds && copyQueue.pulledAt(id) !== changeSequence) copyQueue.enqueue(id, changeSequence)
    }
    const refreshId = {}
    await Promise.all(stores.map(async ([kind, store]) => {
      const groupId = store.groupId.value
      // A group that is gone from the list is never asked for, as in the pull.
      const sequence = groupId === null ? undefined : sequenceOf(groupId)
      if (groupId === null || sequence === undefined) return
      const last = held.get(kind)
      if (last?.groupId === groupId && last.sequence === sequence) return
      if (kind === "notes" || kind === "tags") await store.refresh(refreshId)
      else await store.refresh()
      held.set(kind, { groupId, sequence })
    }))
  }
}
