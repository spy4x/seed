import type { Context, Env } from "hono"
import type { GroupExportResult } from "@domain/groups"

/**
 * Streams an export `file` as an attachment: the answer of the session's export route and the
 * token API's alike.
 */
export async function exportFileResponse<E extends Env>(
  c: Context<E>,
  file: GroupExportResult,
): Promise<Response> {
  const encoder = new TextEncoder()
  const bytes = (piece: string | Uint8Array) =>
    typeof piece === "string" ? encoder.encode(piece) : piece
  const iterator = file.chunks[Symbol.asyncIterator]()
  // The first piece is read before the answer starts: a read that fails at once is a 500, not
  // a 200 with half a file. A failure after it can only cut the download short, and a file cut
  // short is not valid JSON, so an import refuses it, and a ZIP cut short has no directory.
  const first = await iterator.next()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (first.done) controller.close()
      else controller.enqueue(bytes(first.value))
    },
    async pull(controller) {
      const next = await iterator.next()
      if (next.done) controller.close()
      else controller.enqueue(bytes(next.value))
    },
    // The person stopped the download: the cursor closes.
    async cancel() {
      await iterator.return?.()
    },
  })
  return c.body(body, 200, {
    "content-type": file.contentType,
    "content-disposition": `attachment; filename="${file.fileName}"`,
    "cache-control": "no-store",
  })
}
