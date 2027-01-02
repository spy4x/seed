import { effect, untracked } from "@preact/signals"
import { DEFAULT_OFFLINE_WINDOW } from "@domain/groups"
import { isGuest } from "@domain/identity"
import { ConnectionLostError, type GapReport } from "@spy4x/realtime"
import { type CallPort, type RetryOptions, sendCommand, sendQuery } from "@spy4x/realtime/calls"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { createLocalReads, type LocalReads } from "@spy4x/realtime/read-cache"
import { createSyncRunner, type SyncRunner } from "@spy4x/realtime/sync-runner"
import {
  advanceGroupCursor as advanceSocketCursor,
  connectionDisplay as socketDisplay,
  connectRealtime,
  disconnectRealtime,
  socketCalls,
  socketFirstOpen,
  waitForFirstSync,
} from "./realtime/index.ts"
import {
  activeLayer,
  currentLayer as offlineLayer,
  flushOutbox as flushOfflineOutbox,
  notesOnDeviceVersion,
  type OfflineLayer,
  type OfflineStorage,
  type OfflineTransport,
  startOffline as startOfflineLayer,
  stopOffline as stopOfflineLayer,
} from "./offline/index.ts"
import { type DeviceCopyOptions, pullOrKeep } from "./offline/device-copy.ts"
import { createDeviceMemory } from "./offline/device-memory.ts"
import { offlineNotes as notesOverLayer } from "./offline/notes-collection.ts"
import { offlineTags as tagsOverLayer } from "./offline/tags-collection.ts"
import { conflictsToReview, OfflineStatus as OfflineStatusLine } from "./offline/OfflineStatus.tsx"
import { benchmarkLocalData as benchmarkOverLayer } from "./offline/benchmark.ts"
import {
  browserDatabases,
  countQueueOnce,
  type QueueDatabases,
  sendQueueOnce,
  warnRefused,
} from "./offline/send-once.ts"
import type { UnsentView, UnsentWait } from "./offline/unsent.ts"
import { checkGuestWrites, watchUnsentSession } from "./offline/watch-unsent.ts"
import { clearBrowserStorage } from "./browser-storage.ts"
import type { RuntimeConfig } from "./runtime-config.ts"
import { canCallAs, createAppCallPort } from "./state/realtime-call.ts"
import { type SessionState, sessionState, type SessionUser } from "./state/session.ts"
import type { NoteItem } from "./state/notes.ts"
import type { TagItem } from "./state/tags.ts"

/**
 * The composition root (ADR 003): the one file that imports the WebSocket module
 * (`./realtime/`) and the local-data module (`./offline/`), and the one place that decides which of
 * them run. Stores and views import the ports below, never a module.
 *
 * Two switches from `/config.json` choose: `realtime` and `offline`, both on unless the file says
 * `false`. A product that never wants a module deletes its folder and its lines here;
 * `tests/realtime-removal.test.ts` and `tests/offline-removal.test.ts` fail when any other file
 * imports the folder. `docs/offline.md` lists the steps.
 */

/** Which optional modules run. */
export interface ModuleSwitches {
  /** The WebSocket module: hints the moment a change commits, and calls over the socket. */
  realtime: boolean
  /** The local-data module: the device copy and the queue of writes. */
  offline: boolean
}

const switches: ModuleSwitches = { realtime: true, offline: true }

/**
 * Whether the product keeps the notes example (`SPA_NOTES`, with the API's `NOTES`). Off, the app
 * shows no notes anywhere and the notes store keeps nothing on the device. Tags stay: a product
 * tags its own records, so their screens, device copy and queue work either way.
 */
let notes = true

/** Referral routes are opt-in, unlike notes and files. */
export let referralsOn = false

/**
 * Whether the server keeps files (`SPA_FILES`, which compose sets from the API's `FILES`). Off, the
 * app draws no control that uploads a file or asks for a data export, since each would only fail.
 */
let files = true

/**
 * Whether the server counts palette searches (`SPA_SEARCH_INSIGHTS`, from the API's
 * `SEARCH_INSIGHTS`). Off, the palette omits `onSearched` and sends no events.
 */
let searchInsights = true

/** How many of a group's newest notes the device keeps (`SPA_OFFLINE_WINDOW`); `0` is all. */
let offlineWindow = DEFAULT_OFFLINE_WINDOW

/**
 * Reads the switches from the runtime configuration. Called once, before the first render. A
 * switch is off only when the configuration says so (`runtime-config.ts` reads the file's text).
 */
export function configureModules(
  config: Pick<
    RuntimeConfig,
    "realtime" | "offline" | "notes" | "files" | "searchInsights" | "offlineWindow" | "referrals"
  >,
): void {
  switches.realtime = config.realtime !== false
  switches.offline = config.offline !== false
  notes = config.notes !== false
  referralsOn = config.referrals === true
  files = config.files !== false
  searchInsights = config.searchInsights !== false
  offlineWindow = config.offlineWindow ?? DEFAULT_OFFLINE_WINDOW
}

/** Whether the notes example is on: the one read of `SPA_NOTES` for the views. */
export function notesOn(): boolean {
  return notes
}

/** Whether files are on: the one read of `SPA_FILES` for the views. */
export function filesOn(): boolean {
  return files
}

/** Whether search insights are on: the one read of `SPA_SEARCH_INSIGHTS` for the views. */
export function searchInsightsOn(): boolean {
  return searchInsights
}

/** The switches as they are now. */
export function moduleSwitches(): Readonly<ModuleSwitches> {
  return switches
}

const deviceMemory = createDeviceMemory(() => switches.offline)

// --- Calls -------------------------------------------------------------------------------------

/** How often a visible page whose socket is not open checks for changes. */
export const POLL_INTERVAL_MS = 30_000

interface Session {
  userId: number
  operatorId?: number
  /**
   * The calls port of this user: HTTP always, the socket in front of it while the WebSocket module
   * runs and its socket is open.
   */
  port: CallPort
  /**
   * The same user's calls over HTTP alone, for {@link callQueryOverHttp} and
   * {@link callCommandOverHttp}.
   */
  httpPort: CallPort
  /** The timer and page events that trigger the pull while no socket is open. */
  runner: SyncRunner
  /** Whether the runner is started: it is while no socket is open. */
  polling: boolean
  /** Whether the next run of the runner is the full pull, not the cheap check. */
  full: boolean
  stopEvents: () => void
  /** What the session was started with: where a queue outside the layer is read from. */
  options: StartOptions
}

let session: Session | null = null
// App stops the session before wiping. With local data off there is no stored sign-in hint.
let queueOwner: number | undefined

/** The live marker can change before the app restarts the modules, even for the same user. */
function ownsDevice(opened: Session): boolean {
  return session === opened && opened.operatorId === undefined && !sessionState.value.viewAs
}

/** The signed-in session. Before sign-in every call fails as a dropped connection. */
function sessionOrThrow(): Session {
  if (!session) throw new ConnectionLostError(`nobody is signed in`)
  return session
}

/**
 * A command with an idempotency key, sent again with the same key when its outcome is unknown.
 * Every try goes through the port of the user who was signed in when the command started: when
 * somebody else signs in on this page during a wait between tries, the command is still sent as
 * its own user, and the server refuses it. While no socket is open no hint follows the write, so
 * the page checks for changes itself.
 */
export async function callCommand<T>(
  name: string,
  payload: unknown,
  options?: RetryOptions,
): Promise<T> {
  const started = sessionOrThrow()
  const result = await sendCommand<T>(started.port, name, payload, options)
  // A stopped runner (the socket is open, or the session ended) does nothing.
  void started.runner.kick()
  return result
}

/**
 * Like {@link callCommand}, but over HTTP alone: it never waits for the socket or sends a frame
 * over it. Use it for slow or paid commands that must not be resent over HTTP after a socket drop
 * mid-call. Every try still goes as the user who started it, and while no socket is open the page
 * checks for changes after the write.
 */
export async function callCommandOverHttp<T>(
  name: string,
  payload: unknown,
  options?: RetryOptions,
): Promise<T> {
  const started = sessionOrThrow()
  const result = await sendCommand<T>(started.httpPort, name, payload, options)
  // A stopped runner (the socket is open, or the session ended) does nothing.
  void started.runner.kick()
  return result
}

/** Whether a read can use the socket now without waiting for its first open. */
export const socketAvailable = socketCalls.isAvailable

/** A query, sent again when the server could not be reached, always as the user who asked. */
export async function callQuery<T>(
  name: string,
  payload?: unknown,
  options?: RetryOptions,
): Promise<T> {
  return await sendQuery<T>(sessionOrThrow().port, name, payload, options)
}

/**
 * Like {@link callQuery}, but over HTTP alone: it never waits for the socket or sends a frame over
 * it. Use it for slow or paid queries that must not be resent over HTTP after a socket drop
 * mid-call.
 */
export async function callQueryOverHttp<T>(
  name: string,
  payload?: unknown,
  options?: RetryOptions,
): Promise<T> {
  return await sendQuery<T>(sessionOrThrow().httpPort, name, payload, options)
}

/** Whether a call made now reaches the server as the signed-in user. */
export function canCall(): boolean {
  return session !== null && canCallAs(session.userId)
}

// --- Changes -----------------------------------------------------------------------------------

/** What triggers a read: the pull the socket's hints ask for, and the check the timer runs. */
export interface ChangeReads {
  /** The pull (ADR 002). `gap` names the group a hint was about; none means "read all". */
  pull(gap?: GapReport): void | Promise<void>
  /** `full` runs the pull; otherwise the cheap check (`createChangeCheck` in `state/pull.ts`). */
  check(full: boolean): Promise<void>
}

/**
 * How the local-data module reaches the server for `userId`: through that user's own port, and
 * only while they are the one signed in on this page, owe no second factor and the browser has a
 * network. So one person's queue is never sent as another.
 */
export function offlineTransportFor(userId: number, port: CallPort): OfflineTransport {
  return {
    calls: port,
    canSend: () => session?.userId === userId && ownsDevice(session) && canCallAs(userId),
  }
}

/** Options of {@link startModules}. */
export interface StartOptions {
  /** How often the page checks for changes while no socket is open. A test passes a short one. */
  pollIntervalMs?: number
  /** Where the local-data module keeps its data. Defaults to IndexedDB; a test passes memory. */
  storage?: OfflineStorage
  /**
   * The device's database list: for the queue left while the module is off, and for the databases
   * of a person still owed a deletion. A test passes one.
   */
  databases?: QueueDatabases
  /**
   * How long a sign-out waits for the device to read the queue before it asks with what it knows.
   * Defaults to {@link QUEUE_READ_DEADLINE_MS}; a test passes a short one.
   */
  queueReadDeadlineMs?: number
  /**
   * How long the start-up pull waits for the socket's first handshake outcome. Defaults to
   * `FIRST_SYNC_DEADLINE_MS` (`realtime/index.ts`); a test passes its own.
   */
  firstSyncDeadlineMs?: number
}

/** How long a sign-out waits for the device to read the queue. */
export const QUEUE_READ_DEADLINE_MS = 3_000

/**
 * Starts everything that talks to the server for a signed-in user: the calls port, the local-data
 * module, and what triggers the pull. An open socket triggers it with its hints and reconnects.
 * While no socket is open (the WebSocket module is off, or its socket is connecting, dropped or
 * blocked) the page triggers it itself: at the start, when the browser is back online, when the
 * tab is shown again, after its own write, and on a timer while the tab is visible. Calling it
 * again for the same user and operator does nothing. A support view uses only the server.
 */
export function startModules(userId: number, reads: ChangeReads, options: StartOptions = {}): void {
  const operatorId = sessionState.value.viewAs?.operatorId
  if (session?.userId === userId && session.operatorId === operatorId) return
  stopChanges()
  // A sign-in ends what a chosen sign-out decided: a later session end keeps the queue again.
  if (operatorId === undefined) {
    deviceMemory.clearChosenSignOut()
    queueOwner = userId
  }
  const port = createAppCallPort(
    switches.realtime ? { userId, socket: socketCalls, socketFirstOpen } : { userId },
  )
  const httpPort = createAppCallPort({ userId })
  // The start-up pull waits for the socket's first handshake outcome, so it reads after the server
  // adopted the socket and the transport's pulls of held cursors are skipped. It reports whether
  // it read, so a failed read runs those pulls instead: the runner stops once the socket opens.
  let startUp = switches.realtime
  const runner = createSyncRunner({
    flush: async () => {
      let startUpRead = (_ok: boolean) => {}
      if (startUp) {
        startUp = false
        startUpRead = await waitForFirstSync(options.firstSyncDeadlineMs)
      }
      const full = opened.full
      opened.full = false
      try {
        await reads.check(full)
        startUpRead(true)
      } catch (error) {
        startUpRead(false)
        // The retry must read what this run did not.
        opened.full ||= full
        throw error
      }
    },
    pollIntervalMs: options.pollIntervalMs ?? POLL_INTERVAL_MS,
  })
  const opened: Session = {
    userId,
    operatorId,
    port,
    httpPort,
    runner,
    polling: false,
    full: true,
    stopEvents: () => {},
    options,
  }
  session = opened
  let stopQueue = () => {}
  if (operatorId !== undefined) {
    // stopChanges leaves the previous layer running. Detach it without deleting its copies.
    void stopOfflineLayer()
  } else if (switches.offline) {
    const start = () => {
      // A queue kept when this person's session ended is theirs again: the layer opens and sends it.
      deviceMemory.claimKeptQueue(userId)
      startOfflineLayer(
        userId,
        offlineTransportFor(userId, port),
        options.storage,
        offlineWindow,
      )
    }
    // Copies an earlier page still owes a deletion are deleted before the layer opens, so none of
    // them can be shown. Until then, and for this visit when the device could not delete this
    // person's own, the stores talk to the server alone.
    const owed = deviceMemory.owedIds()
    const settled = deviceMemory.retryDeletions(options.storage, options.databases)
    if (owed.length === 0 && !deviceMemory.discarding(userId) && !deviceMemory.holding(userId)) {
      start()
    } else {
      void settled.then(async () => {
        if (deviceMemory.holding(userId)) {
          if (!ownsDevice(opened) || sessionState.value.user?.id !== userId) return
          try {
            const names = await (options.databases ?? browserDatabases).list()
            if (!names || await countQueueOnce({ userId, storage: options.storage }, names)) return
          } catch {
            return // An unreadable queue may still hold the only copy of a write.
          }
          deviceMemory.resolveQueue(userId, `empty`)
        }
        if (
          ownsDevice(opened) && !deviceMemory.owedIds().includes(userId) &&
          !deviceMemory.discarding(userId)
        ) start()
      })
    }
  } else {
    // What the module kept before it was switched off is deleted; nothing is opened on a device
    // that holds no trace of it. Only a queue with a known decision can replay automatically.
    void deviceMemory.retryDeletions(options.storage, options.databases)
    void forgetUser(options.storage)
    if (!deviceMemory.holding(userId)) stopQueue = sendLeftQueue(opened, options)
  }
  // The runner runs on these events too; marking the run first makes it the pull, not the check.
  // A hidden tab reads nothing, and an open socket brings the page up to date itself.
  const wake = () => {
    if (!opened.polling || document.visibilityState === `hidden`) return
    opened.full = true
    void runner.kick()
  }
  const stopNetwork = network.watch(globalThis)
  addEventListener(`online`, wake)
  document.addEventListener(`visibilitychange`, wake)
  opened.stopEvents = () => {
    stopQueue()
    removeEventListener(`online`, wake)
    stopNetwork()
    document.removeEventListener(`visibilitychange`, wake)
  }
  /** Starts the runner (it runs once at once, then on its timer), or stops it. */
  const poll = (on: boolean) => {
    if (session !== opened || opened.polling === on) return
    opened.polling = on
    if (on) runner.start()
    else runner.stop()
  }
  // The socket's hints replace the timer while it is open, and only then. It starts opening before
  // the first call is made: the calls port decides once, at its first call, whether to wait for
  // the first open, and must find it pending.
  if (switches.realtime) connectRealtime(userId, reads.pull, (open) => poll(!open))
  // The first run is the start-up pull.
  poll(true)
}

/**
 * The queue an earlier visit left while the local-data module is now off: sent once, at the start
 * and again whenever the browser comes back online, until the device holds none. Writes the server
 * refused are dropped. The warning names them only while this session owns the device.
 */
function sendLeftQueue(opened: Session, options: StartOptions): () => void {
  let done = false
  let running = false
  let hideTitles: (() => void) | undefined
  const run = async () => {
    if (done || running || !ownsDevice(opened) || deviceMemory.discarding(opened.userId)) return
    running = true
    try {
      const result = await sendQueueOnce({
        userId: opened.userId,
        transport: offlineTransportFor(opened.userId, opened.port),
        storage: options.storage,
        databases: options.databases,
      })
      done = result.done
      hideTitles = warnRefused(ownsDevice(opened) ? result.refused : result.refused.length)
    } catch (error) {
      // The queue stays on the device; the next start or reconnect tries again.
      console.warn(`The offline queue could not be sent. The next start tries again.`, error)
    } finally {
      running = false
    }
  }
  addEventListener(`online`, run)
  void run()
  return () => {
    removeEventListener(`online`, run)
    hideTitles?.()
  }
}

/**
 * Stops what triggers the pull and closes the calls port; the local-data module keeps running, so
 * the same user starting again finds their queue. The app calls it when the session changes.
 */
export function stopChanges(): void {
  const closing = session
  session = null
  closing?.runner.stop()
  closing?.stopEvents()
  disconnectRealtime()
}

/** Signing out: stops everything and drops the cursors and the device copy. */
export function forgetModules(): void {
  stopChanges()
  disconnectRealtime({ forget: true })
  const running = offlineLayer()
  if (!running) return void stopOfflineLayer()
  deviceMemory.trackLayerDeletion(running.userId, () => stopOfflineLayer({ forget: true }))
}

export { clearBrowserStorage }

/** Records that the page now holds a group up to `sequence`, so a later hint for it is a repeat. */
export function advanceGroupCursor(groupId: string, sequence: number): void {
  if (switches.realtime) advanceSocketCursor(groupId, sequence)
}

/** Whether the browser has a network: what a page with no socket shows as its connection. */
export const network = createOnlineStatus()

/**
 * What the connection indicator shows. A page with no socket shows the browser's network: its
 * calls go over HTTP, so it is online whenever the browser is.
 */
export function connectionDisplay(
  state: Pick<SessionState, "wsStatus" | "wsResume">,
): ReturnType<typeof socketDisplay> {
  if (switches.realtime) return socketDisplay(state)
  return network.online.value ? `open` : `closed`
}

/**
 * What the benchmark page measures of the local-data module, with the module's own code. A
 * product without the module has `benchmarkLocalData` `null`, which closes the page.
 */
export interface BenchmarkLocalData {
  /**
   * Deletes the user's copy of the group, then pulls it whole, asking `readPage` for each page of
   * `group.changes`, as a device that never opened it would. `onSave` gets how long the copy's
   * write took, and what it threw.
   */
  pullFresh(options: {
    userId: number
    groupId: string
    readPage: DeviceCopyOptions["fetch"]
    onSave: (ms: number, error?: unknown) => void
  }): Promise<void>
  /** The group's notes and tags from the saved copy, with no network. */
  readSaved(userId: number, groupId: string): Promise<{ notes: NoteItem[]; tags: TagItem[] }>
  /** Deletes the user's copy of the group. */
  dropCopy(userId: number, groupId: string): Promise<void>
}

// --- Local data --------------------------------------------------------------------------------

export { notesOnDeviceVersion }

/** The running layer, or `null` when the module is off or nobody is signed in. */
export function currentLayer(): OfflineLayer | null {
  return offlineLayer()
}

/** Brings the device copy of a group up to date; does nothing when no layer runs. */
export async function pullCopy(groupId: string): Promise<void> {
  const layer = offlineLayer()
  if (layer) await pullOrKeep(layer, groupId, false)
}

/**
 * Calls `listener` now, after every change to the notes queue (a sent write leaves it) and when
 * the layer starts or stops. Returns the function that stops the calls.
 */
export function watchNotesQueue(listener: () => void): () => void {
  return effect(() => {
    void activeLayer.value?.entries.value
    untracked(listener)
  })
}

/**
 * The queue watched for a sign-out, or `null` when nothing waits: no write is queued, or nobody is
 * signed in. Right after start it waits for the layer to read the queue an earlier visit left, and
 * with no layer open for the person (the module is off, or the layer waits for a deletion the
 * device owes, or the device refused it) it reads the queue from the device: either way a sign-out
 * never deletes unsent writes without asking. A deletion the device owes runs first: one an earlier,
 * chosen sign-out left deletes this person's queue, and asking about it, or sending it, while it
 * goes would race it. Each wait ends after `queueReadDeadlineMs`. A known queue that stalls still
 * prompts. With no layer or database list in time, sign-out goes on. The caller disposes the
 * watch when the dialog closes.
 */
export function watchUnsentChanges(): Promise<UnsentWait | null> {
  const opened = session
  if (!opened || !ownsDevice(opened)) return Promise.resolve(null)
  const { userId } = opened
  const held = deviceMemory.holding(userId)
  const isCurrent = () =>
    ownsDevice(opened) && !deviceMemory.discarding(userId) &&
    (!held || (sessionState.value.user?.id === userId && !sessionState.value.isMfaRequired))
  const canSend = () => isCurrent() && canCallAs(userId)
  return watchUnsentSession({
    userId,
    transport: { calls: opened.port, canSend },
    discard: held
      ? () => {
        if (isCurrent()) deviceMemory.resolveQueue(userId, `discard`)
      }
      : undefined,
    storage: opened.options.storage,
    databases: opened.options.databases,
    deadlineMs: opened.options.queueReadDeadlineMs ?? QUEUE_READ_DEADLINE_MS,
    online: network.online,
    canSend,
    isCurrent,
    forgetting: deviceMemory.whenForgettingSettled(),
  })
}

/**
 * Only `empty` permits moving a guest's groups. Inspecting starts no send and holds no
 * subscription, so cancelling needs no cleanup. Pass the original guest id again on confirmation.
 */
export async function checkGuestQueue(guestId: number, action: `inspect` | `send`) {
  const opened = session
  if (opened?.userId !== guestId || !ownsDevice(opened)) return `blocked` as const
  const { storage, databases, queueReadDeadlineMs } = opened.options
  return await checkGuestWrites({
    userId: guestId,
    storage,
    databases,
    deadlineMs: queueReadDeadlineMs ?? QUEUE_READ_DEADLINE_MS,
    forgetting: deviceMemory.whenForgettingSettled(),
    online: network.online,
    canSend: () => ownsDevice(opened) && canCallAs(guestId),
    isCurrent: () =>
      ownsDevice(opened) && sessionState.value.user?.id === guestId &&
      isGuest(sessionState.value.user) && !sessionState.value.isMfaRequired,
  }, action)
}

/**
 * "Review changes" in the sign-out dialog: the conflict chooser of `groupId` takes focus the next
 * time its notes page, or its tags page with the notes off, shows it, so a keyboard or
 * screen-reader user lands on what they came to resolve.
 */
export function reviewConflicts(groupId: string): void {
  conflictsToReview.value = groupId
}

export type { UnsentView, UnsentWait }

/** Sends the queued writes. Never rejects: what could not be sent stays queued. */
export function flushOutbox(): Promise<void> {
  return flushOfflineOutbox()
}

/**
 * The read copies of the offline-readable lists (ADR 003, level 2): `LocalReads` and
 * `createLocalReads` from `@spy4x/realtime/read-cache`, re-exported so the stores take this port
 * from the composition root.
 */
export { createLocalReads, type LocalReads }

/** Reads with no device behind them: every read goes to the server and nothing is kept. */
export const noLocalReads: LocalReads = createLocalReads(() => undefined)

/**
 * The read copies of the signed-in user. While the module is off, or nobody is signed in, it is
 * {@link noLocalReads}: nothing is written to the device.
 */
export const localReads: LocalReads = createLocalReads(() => offlineLayer()?.reads)

/**
 * The notes store's server dependencies with the device copy and the queue in front of them. With
 * the notes off, the store gets no layer: nothing of the notes is read from or kept on the device.
 */
export const offlineNotes: typeof notesOverLayer = (online, current) =>
  notesOverLayer(online, () => notes ? current() : null)

/**
 * The tags store's dependencies, as {@link offlineNotes}, but whatever the notes switch says: tags
 * outlive the notes, so their device copy and queue stay with the notes off.
 */
export const offlineTags: typeof tagsOverLayer = tagsOverLayer

/** The offline status line and the conflict screen. */
export const OfflineStatus = OfflineStatusLine

/** The local data the benchmark page measures (`BenchmarkLocalData`). */
export const benchmarkLocalData: BenchmarkLocalData | null = benchmarkOverLayer

/**
 * Remembers who is signed in for a start with no network; nothing while the module is off. When
 * the device remembers someone else, delete their copies and queues as on sign-out
 * ({@link wipeDevice}). Queues awaiting their owner's decision survive the switch.
 */
export function rememberUser(
  user: SessionUser,
  storage?: OfflineStorage,
  databases?: QueueDatabases,
): void {
  if (!sessionState.value.viewAs) deviceMemory.rememberUser(user, storage, databases)
}

/**
 * Drops the remembered user at once, and deletes what the device kept of the server's answers for
 * them and for anyone an earlier page still owes it. The queue of unsent writes stays.
 */
export function forgetUser(storage?: OfflineStorage): Promise<void> {
  return deviceMemory.forgetUser(storage)
}

/**
 * Signing out clears the app's browser data except queues awaiting their owner's decision.
 */
export function wipeDevice(storage?: OfflineStorage, databases?: QueueDatabases): Promise<void> {
  const owner = queueOwner
  queueOwner = undefined
  return deviceMemory.wipeDevice(storage, databases, owner)
}

/**
 * The page settled with nobody signed in although nobody chose to sign out: deletes everything
 * {@link wipeDevice} does but the queue of unsent writes of the person whose session it was.
 */
export function wipeDeviceKeepingQueue(
  storage?: OfflineStorage,
  databases?: QueueDatabases,
): Promise<void> {
  queueOwner = undefined
  return deviceMemory.wipeDeviceKeepingQueue(storage, databases)
}

/** The remembered user, or `null`: always `null` while the module is off. */
export function recallUser(): SessionUser | null {
  return deviceMemory.recallUser()
}
