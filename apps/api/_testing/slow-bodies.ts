/** A request body a test sends piece by piece: the server has begun to read it once `read` resolves. */
export interface SlowBody {
  body: ReadableStream<Uint8Array<ArrayBuffer>>
  /** Resolves when the first piece is read; never, when the body is left unread. */
  read: Promise<void>
  /** Whether any piece was read. */
  wasRead(): boolean
  /** Sends the rest and ends the body. */
  finish(): void
  /** Breaks the body, as a client that went away does. */
  fail(error: Error): void
}

/**
 * A body that sends the first half of `bytes`, then waits for `finish` or `fail`, or ends well by
 * itself after `finishAfterMs`: a route that gives up sooner did so at its own deadline.
 */
export function slowBody(bytes: Uint8Array<ArrayBuffer>, finishAfterMs?: number): SlowBody {
  const { promise: read, resolve } = Promise.withResolvers<void>()
  const rest = Promise.withResolvers<void>()
  const half = Math.floor(bytes.length / 2)
  const timer = finishAfterMs && setTimeout(rest.resolve, finishAfterMs)
  let pulls = 0
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      if (++pulls === 1) {
        controller.enqueue(bytes.slice(0, half))
        return resolve()
      }
      await rest.promise
      controller.enqueue(bytes.slice(half))
      controller.close()
    },
    // Settles the wait, so a read the server gave up on leaves nothing pending.
    cancel() {
      clearTimeout(timer)
      rest.resolve()
    },
  }, { highWaterMark: 0 })
  return { body, read, wasRead: () => pulls > 0, finish: rest.resolve, fail: rest.reject }
}
