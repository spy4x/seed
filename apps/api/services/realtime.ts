import {
  AggregateNotifier,
  type Clock,
  ConnectionRegistry,
  type ConnectionRegistryOptions,
  createHint,
  createSystemClock,
  type ManagedSocket,
  NotifyStatus,
  RealtimeRequestError,
  type TimerHandle,
} from "@spy4x/realtime"
import { createOperationDispatcher, type Operations } from "@spy4x/realtime/operations"
import { GROUP_AGGREGATE, GroupBusyError, GroupError, GROUPS_RECOVERY_ID } from "@domain/groups"
import {
  AccessError,
  type Actor,
  guestRefusal,
  GuestRefusalError,
  PictureError,
  userChangeGroupId,
} from "@domain/identity"
import { AttachmentError } from "@domain/attachments"
import { NoteError, NoteVersionConflictError } from "@domain/notes"
import { TagError, TagVersionConflictError } from "@domain/tags"
import { PlanError, toPlanRefusal } from "@domain/billing"
import { FeedbackError } from "@domain/feedback"
import { IdempotencyError } from "@spy4x/server/idempotency"
import { FilesOffError } from "@server/files/files.ts"
import { PushRegistrationLimitError } from "@server/push/push-token-store.ts"
import { actorFromAuth, type Connection, rememberConnection } from "../cqrs/actor.ts"
import type { OperationCaller } from "../middlewares/operation-rate-limits.ts"
import type { AppAuthState } from "./sign-in.ts"

/** WebSocket close code "policy violation": the session may no longer use the connection. */
export const POLICY_CLOSE_CODE = 1008

/** The aggregate name of the hints sent by {@link Realtime.notifyUserChange}. */
export const USER_AGGREGATE = "user"

const REVOKED_REASON = "session is no longer valid"

export interface RealtimeOptions {
  /** The session and user as they are now, or `null` when the session may no longer act. */
  entitledSession(sessionId: number): Promise<AppAuthState | null>
  /**
   * The users a group's change is pushed to: those who can see the group now. It is called for
   * every hint and must read the database, never a list kept from earlier, so someone who lost
   * access stops getting the group's hints.
   */
  memberUserIds(groupId: string): Promise<readonly number[]>
  /** The table the socket serves: the call route's, with the large answers counted. */
  operations: Operations<Actor>
  /** Tells the operation budget and the open reads limit who sent each call. */
  identify?(actor: Actor, caller: OperationCaller): Actor
  /** Called with every failure the socket hides from the client. */
  log(...data: unknown[]): void
  clock?: Clock
  registry?: Partial<ConnectionRegistryOptions>
}

interface LiveSocket {
  sessionId: number
  userId: number
  /** The client address the upgrade came from, as `signUpClient` reads it. */
  client?: string
  /** The address and browser the upgrade came from, for the audit of what the socket changes. */
  connection?: Connection
  socket: ManagedSocket
  /** The operator, when the socket's session is a read-only "view as" session: read at attach. */
  viewAs?: { operatorId: number }
}

/**
 * Turns an error a handler threw into the typed error the client sees, or `null` for one the client
 * must not be told about (it is answered `internal` and logged instead).
 *
 * The domain code travels as the error's `reason` (docs/api-errors.md), so the client can tell "id
 * already in use" from any other conflict without parsing prose, and a screen translates it. It
 * stays in `details.code` too, which the library's retry and `classifyByCode` read.
 */
export function toRequestError(error: unknown): RealtimeRequestError | null {
  if (error instanceof RealtimeRequestError) return error
  if (error instanceof GroupBusyError) return new RealtimeRequestError(`timeout`, error.message)
  if (error instanceof GroupError) {
    return new RealtimeRequestError(GROUP_ERROR_CODES[error.code], error.message, {
      code: error.code,
    }, { reason: error.code, fields: error.fields })
  }
  if (error instanceof NoteError) {
    // A version conflict names the version the note is at now, so the client can reread it.
    const details = error instanceof NoteVersionConflictError
      ? { code: error.code, currentVersion: error.currentVersion }
      : { code: error.code }
    return new RealtimeRequestError(NOTE_ERROR_CODES[error.code], error.message, details, {
      reason: error.code,
      fields: error.fields,
    })
  }
  if (error instanceof TagError) {
    const details = error instanceof TagVersionConflictError
      ? { code: error.code, currentVersion: error.currentVersion }
      : { code: error.code }
    return new RealtimeRequestError(TAG_ERROR_CODES[error.code], error.message, details, {
      reason: error.code,
      fields: error.fields,
    })
  }
  if (error instanceof AttachmentError) {
    return new RealtimeRequestError(ATTACHMENT_ERROR_CODES[error.code], error.message, {
      code: error.code,
      limit: error.limit,
    }, { reason: error.code })
  }
  if (error instanceof PictureError) {
    return new RealtimeRequestError(PICTURE_ERROR_CODES[error.code], error.message, {
      code: error.code,
    }, { reason: error.code, fields: error.fields })
  }
  if (error instanceof FeedbackError) {
    return new RealtimeRequestError(FEEDBACK_ERROR_CODES[error.code], error.message, {
      code: error.code,
    }, { reason: error.code, fields: error.fields })
  }
  if (error instanceof FilesOffError) {
    // Not `internal`: a client retries that, and asking again will not turn the files on.
    return new RealtimeRequestError("conflict", error.message, { code: error.code }, {
      reason: error.code,
    })
  }
  if (error instanceof PlanError) {
    // The socket's codes are closed, so a plan refusal is `forbidden` and names itself in details.
    return new RealtimeRequestError("forbidden", error.message, toPlanRefusal(error), {
      reason: error.code,
    })
  }
  if (error instanceof GuestRefusalError) {
    const { error: refusal } = guestRefusal(error.action)
    return new RealtimeRequestError(refusal.code, refusal.message, refusal.details, refusal)
  }
  if (error instanceof PushRegistrationLimitError) {
    return new RealtimeRequestError("rate_limited", error.message)
  }
  if (error instanceof AccessError) {
    // A view-as session stays signed in: only the write is refused.
    const code = error.code === "VIEW_ONLY" ? "forbidden" : "unauthorized"
    return new RealtimeRequestError(code, error.message, { code: error.code }, {
      reason: error.code,
    })
  }
  if (error instanceof IdempotencyError) {
    // A command class name over the limit is a server bug, so it is answered as an unexpected error.
    if (error.code === "INVALID_COMMAND") return null
    const code = error.code === "INVALID_KEY" ? "bad_request" : "conflict"
    return new RealtimeRequestError(code, error.message, { code: error.code }, {
      reason: IDEMPOTENCY_REASONS[error.code],
    })
  }
  return null
}

/** The REST routes' names for the idempotency refusals, so both transports give one reason. */
const IDEMPOTENCY_REASONS = {
  INVALID_KEY: "IDEMPOTENCY_KEY_INVALID",
  KEY_REUSED: "IDEMPOTENCY_KEY_REUSED",
  IN_PROGRESS: "IDEMPOTENCY_IN_PROGRESS",
} as const

const GROUP_ERROR_CODES: Record<
  GroupError["code"],
  "bad_request" | "unauthorized" | "forbidden" | "not_found" | "conflict"
> = {
  // Plan refusals, so `forbidden` as a `PlanError` is.
  FREE_GROUP_LIMIT_REACHED: "forbidden",
  FREE_IMPORT_LIMIT_REACHED: "forbidden",
  GROUP_NOT_FOUND: "not_found",
  GROUP_SUBSCRIBED: "conflict",
  ID_ALREADY_EXISTS: "conflict",
  IMPORT_BUSY: "conflict",
  IMPORT_UPLOAD_FINISHED: "conflict",
  IMPORT_UPLOAD_INCOMPLETE: "conflict",
  INVALID_CURSOR: "bad_request",
  INVALID_REQUEST: "bad_request",
  LAST_GROUP: "conflict",
  LAST_OWNER: "conflict",
  MEMBER_NOT_FOUND: "not_found",
  NAME_MISMATCH: "bad_request",
  NOTHING_TO_MOVE: "conflict",
  PASSWORD_INVALID: "bad_request",
  PROVIDER_PROOF_REQUIRED: "bad_request",
  ROLE_INSUFFICIENT: "forbidden",
  SAME_GROUP: "bad_request",
  UPLOAD_NOT_FOUND: "not_found",
  USER_NOT_ACTIVE: "unauthorized",
}

const NOTE_ERROR_CODES: Record<
  NoteError["code"],
  "bad_request" | "forbidden" | "not_found" | "conflict" | "rate_limited"
> = {
  GROUP_NOT_FOUND: "not_found",
  ID_ALREADY_EXISTS: "conflict",
  INVALID_CURSOR: "bad_request",
  INVALID_REQUEST: "bad_request",
  NOTE_NOT_FOUND: "not_found",
  ROLE_INSUFFICIENT: "forbidden",
  SAME_GROUP: "bad_request",
  SEARCH_RATE_LIMITED: "rate_limited",
  SEARCH_TOO_SLOW: "bad_request",
  VERSION_CONFLICT: "conflict",
}

const ATTACHMENT_ERROR_CODES: Record<
  AttachmentError["code"],
  "bad_request" | "not_found" | "conflict" | "rate_limited"
> = {
  ATTACHMENT_NOT_FOUND: "not_found",
  FILE_CONTENT: "bad_request",
  FILE_MISSING: "bad_request",
  FILE_TOO_LARGE: "bad_request",
  FILE_TYPE: "bad_request",
  INVALID_REQUEST: "bad_request",
  RECORD_FULL: "conflict",
  UPLOADS_PENDING: "conflict",
  UPLOAD_BUDGET: "rate_limited",
  UPLOAD_NOT_FOUND: "not_found",
}

const FEEDBACK_ERROR_CODES: Record<
  FeedbackError["code"],
  "bad_request" | "not_found" | "conflict" | "rate_limited"
> = {
  INVALID_REQUEST: "bad_request",
  FEEDBACK_NOT_FOUND: "not_found",
  FEEDBACK_RATE_LIMITED: "rate_limited",
  FEEDBACK_NO_ADDRESS: "conflict",
  FEEDBACK_REPLY_ID_TAKEN: "conflict",
}

const PICTURE_ERROR_CODES: Record<
  PictureError["code"],
  "bad_request" | "not_found" | "conflict" | "rate_limited"
> = {
  FILE_CONTENT: "bad_request",
  FILE_MISSING: "bad_request",
  FILE_TOO_LARGE: "bad_request",
  FILE_TYPE: "bad_request",
  INVALID_REQUEST: "bad_request",
  PICTURE_NOT_FOUND: "not_found",
  UPLOADS_PENDING: "conflict",
  UPLOAD_BUDGET: "rate_limited",
  UPLOAD_NOT_FOUND: "not_found",
}

const TAG_ERROR_CODES: Record<
  TagError["code"],
  "bad_request" | "forbidden" | "not_found" | "conflict"
> = {
  GROUP_NOT_FOUND: "not_found",
  ID_ALREADY_EXISTS: "conflict",
  INVALID_REQUEST: "bad_request",
  ROLE_INSUFFICIENT: "forbidden",
  TAG_LIMIT_REACHED: "conflict",
  TAG_NAME_TAKEN: "conflict",
  TAG_NOT_FOUND: "not_found",
  VERSION_CONFLICT: "conflict",
}

/**
 * Users owed a recovery hint, sent in batches every 100 ms over up to three seconds, on one timer.
 * Adding again keeps those still waiting in place and puts served ones back at the end.
 */
class RecoveryQueue {
  readonly #pending = new Set<string>()
  #timer?: TimerHandle
  #batch = 0

  constructor(
    private readonly clock: Clock,
    private readonly send: (userId: string) => void,
  ) {}

  add(userIds: Iterable<string>): void {
    const pending = this.#pending
    for (const id of userIds) pending.add(id)
    this.#batch = Math.ceil(pending.size / 30)
    if (!pending.size || this.#timer) return

    const users = pending.values()
    const timer = this.clock.setInterval(() => {
      for (let i = 0; i < this.#batch; i++) {
        const { value: id, done } = users.next()
        if (done) break
        pending.delete(id)
        this.send(id)
      }
      if (!pending.size) {
        this.clock.clearInterval(timer)
        this.#timer = undefined
      }
    }, 100)
    this.#timer = timer
  }

  cancel(): void {
    if (this.#timer) this.clock.clearInterval(this.#timer)
    this.#pending.clear()
  }
}

/**
 * The template's side of the realtime socket, a thin adapter over `@spy4x/realtime`.
 *
 * The socket authenticates once, at the upgrade (`routes/ws.ts`), and this class remembers which
 * session each socket belongs to. From then on:
 *
 * - **Every request is authorized again.** The session is read from the database for each frame,
 *   the {@link Actor} is built from that fresh state, and the request is dispatched on the same
 *   command and query buses REST uses, where the session gate and the group checks run. A
 *   socket therefore cannot do anything its session could no longer do over REST.
 * - **A revoked session loses its sockets.** {@link revalidate} closes with the policy code every
 *   socket whose session was signed out, expired, lost its user, or owes a second factor. It runs
 *   when a user signs out, on a timer, and before any request is served.
 * - **A group change reaches its members.** {@link notifyGroupChange} sends a sequence-stamped
 *   `change.hint` to each member's sockets. The hint carries no data; a client that is behind pulls.
 *   Who is a member is read for every hint, so a person who lost access stops getting them.
 * - **A person who loses a group is told once, and keeps the socket.** {@link notifyAccessLoss}
 *   sends them the hint of the change that took the group away, so their page reads again and
 *   drops it. The socket stays open: it still serves their other groups, and every request on it
 *   is authorized again anyway.
 * - **A user's own change reaches their other tabs.** {@link notifyUserChange} sends a hint for the
 *   profile or push devices to every socket of that user.
 * - **A gap in Postgres notifications is made up.** {@link refreshInboxes} and {@link refreshGroups}
 *   tell every connected user's pages to read again, spread over a few seconds.
 */
export class Realtime {
  readonly registry: ConnectionRegistry
  readonly #options: RealtimeOptions
  readonly #clock: Clock
  readonly #live = new Map<string, LiveSocket>()
  readonly #notifier: AggregateNotifier
  readonly #inboxes: RecoveryQueue
  readonly #groups: RecoveryQueue

  constructor(options: RealtimeOptions) {
    this.#options = options
    this.#clock = options.clock ?? createSystemClock()
    this.#inboxes = new RecoveryQueue(this.#clock, (id) => this.notifyUserChange(Number(id)))
    this.#groups = new RecoveryQueue(this.#clock, (id) =>
      this.registry.sendToUser(
        id,
        createHint({
          groupId: GROUPS_RECOVERY_ID,
          aggregate: GROUP_AGGREGATE,
          sequence: this.#clock.now(),
        }),
      ))
    this.registry = new ConnectionRegistry({
      clock: this.#clock,
      onRequestError: (error, context) =>
        options.log(`error: socket request ${context.name} failed`, error),
      ...options.registry,
    })
    // The library's dispatcher is the socket adapter of the operations table. It refuses a request
    // whose session now belongs to anyone but the user the socket was attached for.
    this.registry.onRequest(createOperationDispatcher(options.operations, {
      authenticate: (context) => this.#actorOf(context.socketId),
      userIdOf: (actor) => actor.userId,
      mapError: toRequestError,
    }))
    this.registry.onClose((handle) => this.#live.delete(handle.id))
    // The client's handshake carries its cursors. The pull, not this answer, brings it up to date;
    // the acknowledgement only tells it the server heard.
    this.registry.onFrame(({ socketId, message }) => {
      if (message.kind === "client.sync" && message.id !== undefined) {
        this.registry.send(socketId, { kind: "server.ack", ackId: message.id })
      }
    })
    this.#notifier = new AggregateNotifier({
      fanout: this.registry,
      resolvers: new Map([[
        GROUP_AGGREGATE,
        async (change) => (await options.memberUserIds(change.groupId)).map(String),
      ]]),
      onUnknownAggregate: (change) => options.log("error: unhandled aggregate", change),
      onError: (change, error) => options.log("error: cannot resolve who to notify", change, error),
    })
  }

  /**
   * Adopts a socket that passed the upgrade checks. Returns `false` when the user already holds
   * the most sockets the registry allows; the socket is then closed. `client` is the address the
   * upgrade came from; a guest's calls spend that address's operation budget. `connection` is what
   * the commands sent on this socket record of their sender.
   */
  attach(
    socket: ManagedSocket,
    auth: AppAuthState,
    client?: string,
    connection?: Connection,
  ): boolean {
    const handle = this.registry.attach(String(auth.user.id), socket)
    if (!handle) return false
    this.#live.set(handle.id, {
      sessionId: auth.session.id,
      userId: auth.user.id,
      client,
      connection,
      socket,
      viewAs: auth.viewAs,
    })
    return true
  }

  /** How many sockets are open, for one user or for everyone. */
  count(userId?: number): number {
    return userId === undefined ? this.#live.size : this.registry.connectionsFor(String(userId))
  }

  /**
   * Closes every socket (of one user, or of all) whose session may no longer act. Returns how many
   * it closed. A failure to read a session leaves that socket open and is logged: closing on a
   * database blip would drop everyone at once, and the per-request check still guards each frame.
   */
  async revalidate(userId?: number): Promise<number> {
    let closed = 0
    const checked = new Map<number, Promise<AppAuthState | null>>()
    for (const live of this.#socketsOf(userId)) {
      let entitled = checked.get(live.sessionId)
      if (!entitled) {
        entitled = this.#options.entitledSession(live.sessionId)
        checked.set(live.sessionId, entitled)
      }
      try {
        if (await entitled === null) {
          live.socket.close(POLICY_CLOSE_CODE, REVOKED_REASON)
          closed++
        }
      } catch (error) {
        this.#options.log("error: cannot revalidate a socket's session", error)
      }
    }
    return closed
  }

  /**
   * Runs {@link revalidate} for everyone every `intervalMs`, skipping a tick while the last sweep
   * still runs, so a slow database never piles sweeps up. Returns a function that stops it.
   */
  startRevalidation(intervalMs: number): () => void {
    let running = false
    const timer = this.#clock.setInterval(() => {
      if (running) return
      running = true
      void this.revalidate().finally(() => running = false)
    }, intervalMs)
    return () => this.#clock.clearInterval(timer)
  }

  /**
   * Closes every socket of one user, whatever their session says. Returns how many it closed. The
   * policy code tells a client not to expect the session to work again; a development script
   * passes another code to look like a dropped connection.
   */
  closeUser(userId: number, reason: string, code = POLICY_CLOSE_CODE): number {
    let closed = 0
    for (const live of this.#socketsOf(userId)) {
      live.socket.close(code, reason)
      closed++
    }
    return closed
  }

  /** Sends a group's members the hint that it moved to `sequence`. */
  async notifyGroupChange(groupId: string, sequence: number): Promise<NotifyStatus> {
    const outcome = await this.#notifier.notify({ groupId, aggregate: GROUP_AGGREGATE, sequence })
    return outcome.status
  }

  /**
   * Sends the users whose access to a group the change at `sequence` took away the hint of that
   * change, so each of their pages reads again and no longer shows the group. Returns how many
   * sockets it reached. Only the change that removed access calls this; the group's later hints
   * go through {@link notifyGroupChange}, which no longer finds them.
   */
  notifyAccessLoss(groupId: string, sequence: number, userIds: readonly number[]): number {
    return this.registry.sendToUsers(
      userIds.map(String),
      createHint({ groupId, aggregate: GROUP_AGGREGATE, sequence }),
    )
  }

  /**
   * Sends every socket of one user the hint that their own profile or push devices changed, so a
   * second tab reads them again. Returns how many sockets it reached.
   *
   * The hint is stamped with the clock's time in milliseconds: it only has to grow across changes
   * and restarts, and it is never contiguous with the client's cursor, so each hint makes the page
   * read again, which is what a change to a single record needs.
   */
  notifyUserChange(userId: number): number {
    return this.registry.sendToUser(
      String(userId),
      createHint({
        groupId: userChangeGroupId(userId),
        aggregate: USER_AGGREGATE,
        sequence: this.#clock.now(),
      }),
    )
  }

  /**
   * Postgres does not replay missed notifications. Spread the open users' pulls over up to
   * three seconds. Another gap adds already served users back at the end without delaying
   * those still waiting. The registry delivers only to sockets still open at send time.
   */
  refreshInboxes(): void {
    this.#inboxes.add(this.registry.userIds())
  }

  /**
   * The same for the group listeners: each connected user's pages are told to read their groups
   * again. Membership is never consulted, because a person removed during the gap must hear it too,
   * and the hint names no group.
   */
  refreshGroups(): void {
    this.#groups.add(this.registry.userIds())
  }

  /**
   * A snapshot of one user's live sockets, found through the registry's per-user index instead of
   * a scan of every socket, or of everyone's when `userId` is omitted. A snapshot, because closing
   * a socket removes it from `#live` while the caller still iterates.
   */
  #socketsOf(userId?: number): LiveSocket[] {
    if (userId === undefined) return [...this.#live.values()]
    const sockets: LiveSocket[] = []
    for (const id of this.registry.socketIdsFor(String(userId))) {
      const live = this.#live.get(id)
      if (live) sockets.push(live)
    }
    return sockets
  }

  /** Closes every socket and stops the registry's timers. */
  shutdown(): void {
    this.#inboxes.cancel()
    this.#groups.cancel()
    this.registry.shutdown()
  }

  /**
   * The actor of a socket's session as it is now, or `null` when the session may no longer act.
   * A socket whose session ended is closed after the answer: closed first, it would drop the
   * `unauthorized` the client should read.
   */
  async #actorOf(socketId: string): Promise<Actor | null> {
    const live = this.#live.get(socketId)
    if (!live) return null
    const auth = await this.#options.entitledSession(live.sessionId)
    if (!auth) {
      this.#clock.setTimeout(() => live.socket.close(POLICY_CLOSE_CODE, REVOKED_REASON), 0)
      return null
    }
    const actor = actorFromAuth({ ...auth, viewAs: live.viewAs })
    if (live.connection) rememberConnection(actor, live.connection)
    if (live.client === undefined) return actor
    const guest = Boolean(auth.user.guestSince)
    const caller = { guest, client: live.client, socket: live.socket }
    return this.#options.identify?.(actor, caller) ?? actor
  }
}
