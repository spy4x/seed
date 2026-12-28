import type { Context, Env, Hono, MiddlewareHandler } from "hono"
import type { Actor } from "@domain/identity"
import { InFlightLimit } from "@spy4x/platform/universal/concurrency"
import { type ManagedSocket, RealtimeRequestError, SocketState } from "@spy4x/realtime"
import type { Operations } from "@spy4x/realtime/operations"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"
import { signUpClient } from "./auth-rate-limits.ts"
import type { OperationCaller } from "./operation-rate-limits.ts"

/** How many large answers may be open at once, and for how long. */
export interface OpenReadsSettings {
  /** One person's, from every device, session, token and socket together. */
  perPerson: number
  /** Every guest's behind one client address, on top of each guest's own `perPerson`. */
  perGuestAddress: number
  /** Every guest's together, so guests alone never take the whole `total`. */
  guests: number
  /** Everybody's together: about what the API's default memory limit holds. */
  total: number
  /** How long a page has to reach the client. The web app itself waits 15 seconds for one. */
  pageMs: number
  /** How long an export has to reach the client: it is streamed, and may be a large file. */
  fileMs: number
}

/** The limits, each above what the web app opens: one page of changes at a time per browser. */
export const OPEN_READS: Readonly<OpenReadsSettings> = {
  perPerson: 4,
  perGuestAddress: 8,
  guests: 12,
  total: 24,
  pageMs: 60_000,
  fileMs: 10 * 60_000,
}

/** The operations whose answer can pass 1 MiB. Add a new list of long texts here. */
export const LARGE_OPERATIONS: readonly string[] = [`group.changes`, `note.list`, `note.move`]

/** One post's videos in the admin area. Each answer carries a video's review, up to 4 MiB. */
const POST_VIDEOS = `/admin/blog/posts/:id/videos`

/** Where every operation is called over HTTP. */
const CALL = `/call/`

interface LargeRoute {
  method: string
  path: string
  time: `pageMs` | `fileMs`
  /** Which of the route's requests count; every one when it is left out. */
  isLarge?(url: string): boolean
}

/** The routes whose answer can pass 1 MiB, under `/api` and `/api/v1` alike. */
const LARGE_ROUTES: LargeRoute[] = [
  { method: `GET`, path: `/groups/:groupId/changes`, time: `pageMs` },
  { method: `GET`, path: `/groups/:groupId/notes`, time: `pageMs` },
  { method: `POST`, path: `/groups/:groupId/notes/move`, time: `pageMs` },
  { method: `GET`, path: `/groups/:groupId/imports/:importId`, time: `pageMs` },
  { method: `POST`, path: `/groups/:groupId/imports/:importId/check`, time: `pageMs` },
  { method: `GET`, path: `/groups/:groupId/export`, time: `fileMs` },
  { method: `POST`, path: `${CALL}*`, time: `pageMs`, isLarge: isLargeCall },
  { method: `GET`, path: `/admin/audit/export.csv`, time: `fileMs` },
  { method: `GET`, path: `/admin/users/export.csv`, time: `fileMs` },
  { method: `POST`, path: `/admin/newsletter/subscribers/export`, time: `fileMs` },
  { method: `GET`, path: `/admin/feedback`, time: `pageMs` },
  { method: `GET`, path: `/admin/catalog`, time: `pageMs` },
  { method: `GET`, path: `/admin/blog/posts`, time: `pageMs` },
  { method: `POST`, path: `/admin/blog/preview`, time: `pageMs` },
  { method: `GET`, path: `/admin/blog/comments`, time: `pageMs` },
  { method: `GET`, path: POST_VIDEOS, time: `pageMs` },
  { method: `PUT`, path: `${POST_VIDEOS}/:kind`, time: `pageMs` },
  { method: `POST`, path: `${POST_VIDEOS}/:kind/approve`, time: `pageMs` },
  { method: `POST`, path: `${POST_VIDEOS}/:kind/withdraw`, time: `pageMs` },
  { method: `PUT`, path: `${POST_VIDEOS}/:kind/:part{changes|captions|thumbnail}`, time: `pageMs` },
  { method: `DELETE`, path: `${POST_VIDEOS}/:kind/changes`, time: `pageMs` },
  {
    method: `POST`,
    path: `${POST_VIDEOS}/:kind/thumbnail-candidates/:name/choose`,
    time: `pageMs`,
  },
]

/** Whether `url` calls a large operation. The name is read as the call route reads it. */
function isLargeCall(url: string): boolean {
  const { pathname } = new URL(url)
  try {
    const name = decodeURIComponent(pathname.slice(pathname.indexOf(CALL) + CALL.length))
    return LARGE_OPERATIONS.includes(name)
  } catch {
    // Badly encoded: the call route finds no operation by that name.
    return false
  }
}

const REFUSAL_MESSAGE = `Too many large reads are open. Wait a moment`

/** How much of an answer is handed over at a time, so the count sees how far the client read. */
const PIECE_BYTES = 64 * 1024

/** Who a large answer is for. */
export interface Reader {
  userId: number
  /** The client address, when the person is a guest. */
  guestClient?: string
}

/** The person signed in on the request, for {@link OpenReads.guard}. */
export function sessionReader(c: Context<APIContext>): Reader | null {
  const user = c.get(`auth`)?.user
  return user
    ? { userId: user.id, guestClient: user.guestSince ? signUpClient(c) : undefined }
    : null
}

/** A large answer on a socket whose frame may still wait in memory. */
interface SocketAnswer {
  socket: ManagedSocket
  release: () => void
}

/**
 * Counts the large answers that are open, per person and in total, and refuses one more as
 * `rate_limited`. An answer is built whole in memory and stays there until the client has read it,
 * so it counts from before it is built until it was handed to the client, the client left, or its
 * time ran out. The count lives in memory because one process serves the API, and what it guards
 * is that process's own memory.
 */
export class OpenReads {
  readonly #settings: OpenReadsSettings
  readonly #people: InFlightLimit
  readonly #guests: InFlightLimit
  readonly #callers = new WeakMap<Actor, OperationCaller>()
  readonly #requests = new WeakMap<Request, () => void>()
  readonly #unsent = new Set<SocketAnswer>()

  constructor(settings: Partial<OpenReadsSettings> = {}) {
    this.#settings = { ...OPEN_READS, ...settings }
    const { perPerson, perGuestAddress, guests, total } = this.#settings
    this.#people = new InFlightLimit({ perKey: perPerson, total })
    this.#guests = new InFlightLimit({ perKey: perGuestAddress, total: guests })
  }

  /** How many large answers are open now. */
  get size(): number {
    this.#freeSent()
    return this.#people.size
  }

  /**
   * Puts the limit in front of the large routes of `app`. Call it before they are mounted and after
   * whatever finds the person. `readerOf` answers `null` for a request with no person, which passes:
   * the route refuses it.
   */
  guard<E extends Env>(app: Hono<E>, readerOf: (c: Context<E>) => Reader | null): void {
    for (const { method, path, time, isLarge } of LARGE_ROUTES) {
      const limit: MiddlewareHandler<E> = async (c, next) => {
        const reader = readerOf(c)
        if (!reader || isLarge?.(c.req.url) === false) return await next()
        const refusal = this.open(c, reader)
        if (refusal) return refusal
        c.res = await this.serve(c, async () => {
          await next()
          return c.res
        }, this.#settings[time])
      }
      app.on(method, path, limit)
    }
  }

  /**
   * Counts the large answer the request `c` is about to build, or answers the refusal. It runs
   * inside {@link serve}, which ends the count.
   */
  open(c: Context, reader: Reader): Response | null {
    const release = this.#enter(reader)
    if (release) {
      this.#requests.set(c.req.raw, release)
      return null
    }
    c.header(`Retry-After`, `1`)
    return errorResponse(c, `rate_limited`, { message: REFUSAL_MESSAGE })
  }

  /**
   * The answer of `run`, which ends the count {@link open} started for the request `c`, if any, once
   * its body was handed over.
   */
  async serve(
    c: Context,
    run: () => Promise<Response>,
    timeMs = this.#settings.pageMs,
  ): Promise<Response> {
    let body: ReadableStream<Uint8Array> | null = null
    try {
      const response = await run()
      const release = this.#requests.get(c.req.raw)
      if (!release || !response.body) return response
      if (c.req.method === `HEAD`) {
        // Hono answers a HEAD without the body and never reads it.
        await response.body.cancel()
        return new Response(null, response)
      }
      body = countedBody(response.body, timeMs, release)
      return new Response(body, response)
    } finally {
      if (!body) this.#requests.get(c.req.raw)?.()
    }
  }

  /** Tells the count who sent the call `actor` was built for, as the operation budget is told. */
  identify(actor: Actor, caller: OperationCaller): Actor {
    this.#callers.set(actor, caller)
    return actor
  }

  /**
   * `operations` for the socket, with the large ones counted. `/api/call` serves the same table
   * without this: its answers are counted as responses.
   *
   * A socket tells how much of what it was given still waits, so an answer counts until nothing
   * does. It has no deadline: closing a socket whose client does not read frees nothing, because the
   * runtime keeps the frame until the connection itself ends. The count says so rather than call the
   * memory free, so such an answer keeps its place until the client reads it or is gone.
   */
  limit(operations: Operations<Actor>): Operations<Actor> {
    return Object.fromEntries(
      Object.entries(operations).map(([name, operation]) => [
        name,
        !LARGE_OPERATIONS.includes(name) ? operation : {
          kind: operation.kind,
          handle: async (call) => {
            const caller = this.#callers.get(call.actor)
            const release = this.#enter({
              userId: call.actor.userId,
              guestClient: caller?.guest ? caller.client : undefined,
            })
            if (!release) throw new RealtimeRequestError(`rate_limited`, REFUSAL_MESSAGE)
            try {
              return await operation.handle(call)
            } finally {
              // The frame is sent in the microtasks after this one, so a timer runs after it.
              setTimeout(() => {
                if (caller?.socket) this.#unsent.add({ socket: caller.socket, release })
                else release()
                this.#freeSent()
              }, 0)
            }
          },
        },
      ]),
    )
  }

  /** A place for one more large answer to `reader`, as the function that gives it back. */
  #enter({ userId, guestClient }: Reader): (() => void) | null {
    this.#freeSent()
    const own = this.#people.tryEnter(String(userId))
    if (!own || guestClient === undefined) return own
    const shared = this.#guests.tryEnter(guestClient)
    if (!shared) {
      own()
      return null
    }
    return () => {
      own()
      shared()
    }
  }

  /**
   * Gives back the places of the socket answers that left. No event tells when a socket has sent
   * its frames, so this runs whenever the count is about to be used. A closing socket reports that
   * nothing waits while its frame is still in memory, so only an open or a closed one is believed.
   */
  #freeSent(): void {
    for (const answer of this.#unsent) {
      const { state, bufferedAmount } = answer.socket
      if (state !== SocketState.Closed && (state !== SocketState.Open || bufferedAmount)) continue
      this.#unsent.delete(answer)
      answer.release()
    }
  }
}

/**
 * `source` handed on in small pieces, only as the client takes them. `release` runs once: when the
 * last piece was taken, when reading fails, when the client leaves, or after `timeMs`. The deadline
 * drops what is left of the answer and breaks the response off, so a client that comes back to it
 * sees a failed download and not a short one.
 */
function countedBody(
  source: ReadableStream<Uint8Array>,
  timeMs: number,
  release: () => void,
): ReadableStream<Uint8Array> {
  const reader = source.getReader()
  let rest = new Uint8Array()
  let deadline: ReturnType<typeof setTimeout>
  const end = () => {
    clearTimeout(deadline)
    rest = new Uint8Array()
    release()
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      deadline = setTimeout(() => {
        end()
        controller.error(new Error(`The client did not read the answer within ${timeMs} ms`))
        reader.cancel().catch(() => {})
      }, timeMs)
    },
    async pull(controller) {
      try {
        while (rest.length === 0) {
          const { done, value } = await reader.read()
          if (done) {
            end()
            controller.close()
            return
          }
          rest = value as Uint8Array<ArrayBuffer>
        }
      } catch (error) {
        end()
        throw error
      }
      controller.enqueue(rest.subarray(0, PIECE_BYTES))
      rest = rest.subarray(PIECE_BYTES)
    },
    async cancel(reason) {
      end()
      await reader.cancel(reason)
    },
  }, { highWaterMark: 0 })
}
