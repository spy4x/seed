import {
  adaptWebSocket,
  type BackoffConfig,
  ClientTransport,
  ConnectionLostError,
  createJsonCodec,
  createSystemClock,
  type GapReport,
  type MessageCodec,
  PersistentCursorStore,
  type SocketFactory,
  TransportStatus,
} from "@spy4x/realtime"
import { type AvailableCallPort, createSocketCallPort } from "@spy4x/realtime/calls"
import { watchPageResume } from "@spy4x/realtime/page-lifecycle"
import { browserStorage, memoryStorage } from "@spy4x/platform/browser/storage"
import { SOCKET_USER_PROTOCOL, userChangeGroupId } from "@domain/identity"
import { apiFetch } from "../state/api.ts"
import { asUser } from "../state/realtime-call.ts"
import { clearSession, type SessionState, sessionState } from "../state/session.ts"

/**
 * The WebSocket module: the socket, its reconnects, the hints it receives and the calls it carries.
 * Only `apps/spa/src/modules.ts` imports this folder (`tests/realtime-removal.test.ts`); a product
 * that never wants the socket deletes the folder and its lines there (`docs/offline.md`).
 */

type ConnectionStatus = "idle" | "connecting" | "open" | "closed"

const STATUS_TEXT: Record<TransportStatus, ConnectionStatus> = {
  [TransportStatus.Idle]: "idle",
  [TransportStatus.Connecting]: "connecting",
  [TransportStatus.Open]: "open",
  [TransportStatus.Reconnecting]: "closed",
  [TransportStatus.Stopped]: "closed",
}

/**
 * Reconnect backoff for tests. An e2e spec sets `globalThis.__REALTIME_BACKOFF__` before the app
 * script runs (Playwright's `addInitScript`) to make the retry timer slower than the spec's
 * window, so only an explicit `resume()` can reconnect inside it. Production sets nothing and
 * keeps the transport's default.
 */
function testBackoff() {
  return (globalThis as { __REALTIME_BACKOFF__?: Partial<BackoffConfig> }).__REALTIME_BACKOFF__
}

/** How long after the app returns a reconnect is expected without a word to the person. */
export const RESUME_QUIET_MS = 2_000

/**
 * What the connection indicator shows. The socket's own status says "closed" for a moment every
 * time the phone puts the app in the background, which is expected and not worth a warning: while
 * the page has just returned, a socket that is not open yet shows as it was ("Online"), and only
 * a reconnect that takes longer than {@link RESUME_QUIET_MS} shows "Reconnecting…".
 */
export function connectionDisplay(
  state: Pick<SessionState, "wsStatus" | "wsResume">,
): "idle" | "connecting" | "open" | "closed" | "reconnecting" {
  if (state.wsStatus === "open" || state.wsStatus === "idle") return state.wsStatus
  if (state.wsResume === "quiet") return "open"
  if (state.wsResume === "slow") return "reconnecting"
  return state.wsStatus
}

/**
 * Checked before every reconnect. A session that ended (signed out elsewhere, expired, or owing
 * its second factor) stops the reconnect and signs the page out; a network error or a server error
 * says nothing about the session, so the transport keeps trying.
 */
export function sessionGate(userId: number) {
  return async (): Promise<{ allowed: boolean; reason?: string }> => {
    const connection = current
    const { viewAs } = sessionState.value
    // Name the user explicitly so a late 401 cannot sign out a replacement session in apiAsUser.
    const me = await apiFetch<{ id?: number; viewAs?: SessionState["viewAs"] }>("/api/auth/me", {
      headers: asUser(userId),
    }).catch(() => null)
    const session = sessionState.value
    if (connection !== current || session.user?.id !== userId || session.viewAs !== viewAs) {
      return { allowed: false, reason: "The session changed" }
    }
    if (!me || (!me.ok && me.status !== 401 && me.status !== 403)) return { allowed: true }
    // Offline writes belong to the same user and operator, even when the viewed profile matches.
    if (
      me.ok && me.status !== 202 && me.data?.id === userId &&
      me.data.viewAs?.operatorId === viewAs?.operatorId
    ) {
      if (me.data.viewAs?.operatorName !== viewAs?.operatorName) {
        sessionState.value = { ...session, viewAs: me.data.viewAs }
      }
      return { allowed: true }
    }
    clearSession()
    return { allowed: false, reason: "The session ended" }
  }
}

/** How long after one look for a newer app the next may start, so a stream of frames sends one. */
export const UPDATE_CHECK_GAP_MS = 60_000

/**
 * The codec the socket uses, which calls `onUndecodable` for every frame it cannot read. A frame
 * this page cannot read means the server speaks a newer protocol: it was deployed after this page
 * loaded. The transport drops such a frame, so a call it answers would only time out.
 */
export function versionAwareCodec(inner: MessageCodec, onUndecodable: () => void): MessageCodec {
  return {
    encode: (message) => inner.encode(message),
    decode: (raw) => {
      const result = inner.decode(raw)
      if (!result.ok) onUndecodable()
      return result
    },
  }
}

/**
 * Asks the browser to fetch the service worker again, at most once per {@link UPDATE_CHECK_GAP_MS}.
 * The deployed worker differs from this page's, so it installs and waits, and `SWUpdater` shows its
 * "A new version is ready" prompt. A page with no service worker has nothing to update.
 */
export function updateCheck(
  update: () => Promise<unknown> = async () =>
    await (await globalThis.navigator?.serviceWorker?.getRegistration())?.update(),
  now: () => number = Date.now,
): () => void {
  let last = -Infinity
  return () => {
    if (now() - last < UPDATE_CHECK_GAP_MS) return
    last = now()
    update().catch(() => {})
  }
}

const checkForNewVersion = updateCheck()

interface Connection {
  userId: number
  operatorId?: number
  transport: ClientTransport
  /** The calls the open socket carries. */
  calls: AvailableCallPort
  /**
   * Settles once the first socket has opened or failed: `null` from then on. The composed port
   * makes a call at start-up wait for it ({@link socketFirstOpen}), so the page's first reads go
   * over the socket it is opening and not over HTTP beside it.
   */
  firstOpen: Promise<void> | null
  /**
   * Settles at the first socket's first handshake outcome (acknowledged or degraded), when that
   * socket closes first, or when the transport stops: `null` from then on. The start-up pull
   * waits for it ({@link waitForFirstSync}).
   */
  firstSync: Promise<void> | null
  /** Whether the start-up pull is waiting for {@link Connection.firstSync}. */
  startUpWaiting: boolean
  /** Hears whether the start-up read succeeded ({@link waitForFirstSync}). */
  startUpRead: (ok: boolean) => void
  cursors: PersistentCursorStore
  stopStatus: () => void
  stopWatching: () => void
  /** The timer that ends the quiet period after the page returned. */
  quietTimer: ReturnType<typeof setTimeout> | null
}

let current: Connection | null = null

function socketUrl(): string {
  const protocol = location.protocol === "https:" ? "wss" : "ws"
  return `${protocol}://${location.host}/api/ws`
}

/**
 * Opens the socket as `userId`. A browser cannot set a header on a socket, so the user this page
 * was started for travels as the subprotocol `user.<id>`: the server refuses the upgrade when the
 * session cookie now belongs to somebody else (`apps/api/services/socket-route.ts`).
 */
function socketFactoryFor(userId: number): SocketFactory {
  return (url) => adaptWebSocket(new WebSocket(url, [`${SOCKET_USER_PROTOCOL}${userId}`]))
}

/**
 * Opens the socket for a signed-in user and keeps it open. `pull` is the REST read that brings the
 * page up to date: the transport calls it for every group this browser holds a cursor for after
 * the first handshake outcome and after every reconnect, and for every hint that is news.
 * `onOpenChange` hears whether the socket is open, every time its status changes.
 * Calling it again for the same user and operator does nothing.
 */
export function connectRealtime(
  userId: number,
  pull: (gap?: GapReport) => void | Promise<void>,
  onOpenChange?: (open: boolean) => void,
) {
  const operatorId = sessionState.value.viewAs?.operatorId
  if (current?.userId === userId && current.operatorId === operatorId) return
  disconnectRealtime()
  // Support can resume across socket retries, but leaves no group history on the device.
  const cursors = new PersistentCursorStore({
    storage: operatorId === undefined ? browserStorage() : memoryStorage(),
    namespace: `realtime:user:${userId}`,
    clock: createSystemClock(),
  })
  // The socket receives hints only once the server has adopted it, so a change made after the
  // start-up read and before that moment reaches this page by no hint. The transport covers that
  // gap: after the first handshake outcome it pulls the groups this browser holds cursors for. The
  // app's start-up pull waits for that outcome instead ({@link waitForFirstSync}), so it reads
  // after the adoption and those pulls are skipped: one read at start-up, not one per cursor.
  // A hint's gap always has `received > since`; the user's own group is not in the full pull.
  // The skipped gaps are kept until the start-up read settles (`null` from then on), and pulled if
  // it failed.
  let skipHeld = false
  let skipped: GapReport[] | null = []
  const transport = new ClientTransport({
    url: socketUrl(),
    socketFactory: socketFactoryFor(userId),
    codec: versionAwareCodec(createJsonCodec(), checkForNewVersion),
    clock: createSystemClock(),
    cursors,
    pull: (gap) => {
      if (!skipHeld || gap?.since !== gap?.received || gap?.groupId === userChangeGroupId(userId)) {
        return pull(gap)
      }
      skipped?.push(gap)
    },
    gate: sessionGate(userId),
    backoff: testBackoff(),
  })
  let settleFirstOpen = () => {}
  const firstOpen = new Promise<void>((resolve) => settleFirstOpen = resolve)
  let firstSyncSettled = false
  let settleFirstSync = () => {}
  const firstSync = new Promise<void>((resolve) => settleFirstSync = resolve)
  /** The first outcome, `open` when the socket that had it is still open. */
  const firstOutcome = (open: boolean) => {
    if (firstSyncSettled) return
    firstSyncSettled = true
    skipHeld = open && opened.startUpWaiting
    opened.firstSync = null
    settleFirstSync()
  }
  transport.onHandshakeAcknowledged(() => firstOutcome(true))
  transport.onSyncDegraded(() => firstOutcome(transport.status === TransportStatus.Open))
  /**
   * The start-up read settled. When it read, the held pulls stay skipped, even those still queued.
   * When it failed, the skip ends and the gaps it skipped are pulled. Either way none are kept.
   */
  const startUpRead = async (ok: boolean) => {
    const gaps = skipped ?? []
    skipped = null
    if (ok) return
    skipHeld = false
    for (const gap of gaps) {
      // A failed pull does not stop the next gap, as in the transport. The transport already
      // recorded a sync when it skipped these gaps; a reconnect pulls every held cursor anyway.
      await Promise.resolve().then(() => pull(gap)).catch(() => {})
    }
  }
  const stopStatus = transport.onStatus((snapshot) => {
    const wsStatus = STATUS_TEXT[snapshot.status]
    // A socket that is not open ends the skip: the reconnect pulls every held cursor itself. An
    // error reported while open emits an open status again, which keeps it.
    if (wsStatus !== "open") {
      skipHeld = false
      if (skipped) skipped = []
    }
    if (wsStatus === "closed") firstOutcome(false)
    if (wsStatus === "open" || wsStatus === "closed") settleFirstOpen()
    if (wsStatus === "open") clearResumeNotice()
    sessionState.value = { ...sessionState.value, wsStatus }
    onOpenChange?.(wsStatus === "open")
  })
  // The app came back (shown again, back online, restored from the back-forward cache): do not
  // wait for the next reconnect timer. Only a page that was hidden stays quiet about the gap for a
  // moment, because a socket lost in the background is expected; a network that just returned is
  // not news the person should be told is fine.
  let wasHidden = document.visibilityState === "hidden"
  const trackHidden = () => {
    if (document.visibilityState === "hidden") wasHidden = true
  }
  document.addEventListener("visibilitychange", trackHidden)
  const stopResume = watchPageResume(() => {
    transport.resume()
    const returned = wasHidden
    if (document.visibilityState === "visible") wasHidden = false
    if (!returned || sessionState.value.wsStatus === "open" || !current) return
    // Visibility, online and pageshow often fire together: one quiet period, not three.
    if (current.quietTimer) return
    sessionState.value = { ...sessionState.value, wsResume: "quiet" }
    current.quietTimer = setTimeout(() => {
      if (current) current.quietTimer = null
      if (sessionState.value.wsStatus !== "open") {
        sessionState.value = { ...sessionState.value, wsResume: "slow" }
      }
    }, RESUME_QUIET_MS)
  })
  const stopWatching = () => {
    stopResume()
    document.removeEventListener("visibilitychange", trackHidden)
  }
  current = {
    userId,
    operatorId,
    transport,
    calls: createSocketCallPort(transport),
    firstOpen,
    firstSync,
    startUpWaiting: false,
    startUpRead: (ok) => void startUpRead(ok),
    cursors,
    stopStatus: () => {
      stopStatus()
      settleFirstOpen()
      firstOutcome(false)
    },
    stopWatching,
    quietTimer: null,
  }
  const opened = current
  void firstOpen.then(() => opened.firstOpen = null)
  sessionState.value = { ...sessionState.value, wsStatus: "connecting" }
  transport.connect()
}

/** Closes the socket. `forget` also drops the cursors, as signing out must. */
export function disconnectRealtime({ forget = false } = {}): void {
  if (!current) return
  const { transport, cursors, stopStatus, stopWatching } = current
  clearResumeNotice()
  current = null
  stopStatus()
  stopWatching()
  transport.stop()
  if (forget) cursors.clear()
  sessionState.value = { ...sessionState.value, wsStatus: "idle", wsResume: "none" }
}

/** Ends the quiet period and its timer, as an open socket or a disconnect does. */
function clearResumeNotice(): void {
  if (current?.quietTimer) clearTimeout(current.quietTimer)
  if (current) current.quietTimer = null
  if (sessionState.value.wsResume !== "none") {
    sessionState.value = { ...sessionState.value, wsResume: "none" }
  }
}

/** Records that the page now holds a group up to `sequence`, so a later hint for it is a repeat. */
export function advanceGroupCursor(groupId: string, sequence: number): void {
  current?.cursors.advanceTo(groupId, sequence)
}

function openCalls(): AvailableCallPort {
  if (!current) throw new ConnectionLostError("the socket is not open")
  return current.calls
}

/**
 * The calls port of the socket, for the composed port in `modules.ts`: available while the socket
 * is open. Without an open socket every call fails as a dropped connection, which the composed
 * port answers by sending the call over HTTP.
 */
export const socketCalls: AvailableCallPort = {
  isAvailable: () => current?.calls.isAvailable() ?? false,
  command: async (name, payload, options) => await openCalls().command(name, payload, options),
  query: async (name, payload, options) => await openCalls().query(name, payload, options),
}

/**
 * The first open of the socket while it is still pending, for the composed port's `firstOpenWait`
 * (`@spy4x/realtime/calls`): a call made meanwhile waits for it, for as long as the library allows.
 */
export function socketFirstOpen(): Promise<void> | null {
  return current?.firstOpen ?? null
}

/** How long the start-up pull waits for the first handshake outcome before it reads anyway. */
export const FIRST_SYNC_DEADLINE_MS = 2_000

/**
 * Waits, at most `deadlineMs`, for the first handshake outcome of the socket (see
 * {@link connectRealtime}): the start-up pull calls it before it reads. An outcome that comes
 * while it waits skips the transport's pulls of held cursors, which this read covers. Resolves to
 * the way to report whether that read succeeded: when it failed, the skipped pulls run.
 */
export async function waitForFirstSync(
  deadlineMs = FIRST_SYNC_DEADLINE_MS,
): Promise<(ok: boolean) => void> {
  const connection = current
  if (!connection?.firstSync) return () => {}
  connection.startUpWaiting = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<void>((resolve) => timer = setTimeout(resolve, deadlineMs))
  await Promise.race([connection.firstSync, deadline])
  clearTimeout(timer)
  connection.startUpWaiting = false
  return connection.startUpRead
}
