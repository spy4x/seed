import { signal } from "@preact/signals"
import type { SelectedGroup } from "@domain/groups"
import { apiAsUser } from "./realtime-call.ts"
import { callCommand } from "../modules.ts"
import { sessionState } from "./session.ts"
import { isUnknownOutcome } from "@spy4x/realtime/calls"

/** What this device keeps of the selection, so the app opens on the right group with no network. */
export interface SelectionCache {
  groupId: string
  /** The person chose this group while the server could not be reached; it is not stored yet. */
  pending: boolean
}

/** What the selection store needs from the outside. Injected so tests need no network. */
export interface SelectionDependencies {
  /** The server's selected group: the same read at start-up, after a reconnect and after a hint. */
  fetch(): Promise<SelectedGroup>
  /** Stores a choice on the server, which announces it to the person's other devices. */
  send(groupId: string): Promise<SelectedGroup>
  readCache(userId: number): SelectionCache | null
  writeCache(userId: number, cache: SelectionCache | null): void
  /** An operator is looking as the person, and the server refuses every command. */
  viewing(): boolean
}

/**
 * The group the person works in now. The server holds the one copy; this store shows it and caches
 * it on the device (per person) for a start with no network.
 *
 * A choice shows at once. When the server cannot be reached it stays on the device as pending, and
 * the next read sends it first, so a switch made offline is not undone by the read that follows.
 * When the server refuses (the group is gone, or the person left it), the read that follows shows
 * the group the server picked instead.
 */
export function createSelectionStore(dependencies: SelectionDependencies) {
  const groupId = signal<string | null>(null)
  const pending = signal(false)
  /**
   * Whether `groupId` is an answer: the device's copy, a choice or a finished read. Until then a
   * `null` means "not read yet", not "no group", so a page must not send the person elsewhere.
   */
  const known = signal(false)
  let userId: number | null = null
  /**
   * Moves when a choice starts and again when it ends, so a read can tell that one began or
   * finished while it was out, and that its answer may predate the choice.
   */
  let choices = 0
  let session = 0
  /** A group was chosen in a support view: it lives on this page only, and no read replaces it. */
  let chosen = false

  function show(next: string | null, isPending: boolean): void {
    known.value = true
    groupId.value = next
    pending.value = isPending
    if (userId !== null) {
      dependencies.writeCache(userId, next === null ? null : { groupId: next, pending: isPending })
    }
  }

  /**
   * Starts for one person: shows what this device kept, until the server answers. A choice made
   * before this ran (a page that selects as it opens, whose effect runs before the app's) is the
   * newer one, so it stays and is cached instead.
   */
  function start(forUser: number): void {
    userId = forUser
    if (groupId.value !== null) {
      dependencies.writeCache(forUser, { groupId: groupId.value, pending: pending.value })
      return
    }
    const cached = dependencies.readCache(forUser)
    groupId.value = cached?.groupId ?? null
    pending.value = cached?.pending ?? false
    known.value = cached !== null
  }

  /** Sends a choice made while the server was out of reach. The server's refusal drops it. */
  async function flushPending(): Promise<void> {
    const started = session
    const wanted = groupId.value
    if (!pending.value || wanted === null) return
    try {
      const sent = await dependencies.send(wanted)
      // The person may have picked another group meanwhile: that pick stays.
      if (started === session && groupId.value === wanted && pending.value) {
        show(sent.groupId, false)
      }
    } catch (error) {
      if (isUnknownOutcome(error)) throw error
      if (started === session && groupId.value === wanted && pending.value) pending.value = false
    }
  }

  /**
   * Shows the server's selection. When the server cannot be reached, what the device shows stays
   * and this resolves: a read with no network is not a failure. Any other failure rejects.
   */
  async function refresh(): Promise<void> {
    const started = session
    const seen = choices
    try {
      await flushPending()
      if (started !== session) return
      const server = await dependencies.fetch()
      // A choice made while this read was out is newer than the answer, which may predate it: the
      // choice stays.
      if (started !== session || choices !== seen || pending.value || chosen) return
      show(server.groupId, false)
    } catch (error) {
      if (!isUnknownOutcome(error)) throw error
    } finally {
      // Even a read with no network is an answer: the device shows all it will have.
      if (started === session) known.value = true
    }
  }

  /**
   * Switches to `next`. Shown at once; stored on the server when it can be reached, and kept as
   * pending when it cannot. Never rejects.
   */
  async function select(next: string): Promise<void> {
    if (groupId.value === next && !pending.value) return
    if (dependencies.viewing()) {
      chosen = true
      known.value = true
      groupId.value = next
      return
    }
    const started = session
    choices++
    show(next, true)
    try {
      const sent = await dependencies.send(next)
      if (started !== session) return
      choices++
      // The person may have switched again while this went out: the later choice stays.
      if (groupId.value === next) show(sent.groupId, false)
    } catch (error) {
      if (started !== session) return
      choices++
      if (isUnknownOutcome(error)) return
      // Refused: the choice is not on its way any more, so the server's answer may replace it.
      if (groupId.value === next) pending.value = false
      await refresh().catch(() => {})
    }
  }

  /** A support view detaches the device's choice. Ordinary sign-out removes it. */
  function reset({ keepCache = false } = {}): void {
    session++
    if (!keepCache && userId !== null) dependencies.writeCache(userId, null)
    userId = null
    chosen = false
    groupId.value = null
    pending.value = false
    known.value = false
  }

  return { groupId, pending, known, start, refresh, select, reset }
}

const cacheKey = (userId: number) => `selected-group:${userId}`

/** The device cache: `localStorage`, or nothing when the browser blocks it. */
function readBrowserCache(userId: number): SelectionCache | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(cacheKey(userId)) ?? "null")
    if (typeof parsed !== "object" || parsed === null) return null
    const { groupId, pending } = parsed as Partial<SelectionCache>
    return typeof groupId === "string" ? { groupId, pending: pending === true } : null
  } catch (_error) {
    return null
  }
}

function writeBrowserCache(userId: number, cache: SelectionCache | null): void {
  try {
    if (cache) localStorage.setItem(cacheKey(userId), JSON.stringify(cache))
    else localStorage.removeItem(cacheKey(userId))
  } catch (_error) {
    // Blocked storage: the next offline start waits for the server's answer.
  }
}

const onlineSelection: SelectionDependencies = {
  async fetch() {
    const result = await apiAsUser<SelectedGroup>("/api/groups/selected")
    if (!result.ok) throw new Error(result.error.message)
    return result.data
  },
  send: (groupId) => callCommand("group.select", { groupId }, { attempts: 1 }),
  readCache: readBrowserCache,
  writeCache: writeBrowserCache,
  viewing: () => Boolean(sessionState.value.viewAs),
}

/** The page's own store. */
export const selectionStore = createSelectionStore(onlineSelection)
