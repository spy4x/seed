import type { Context } from "hono"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import { GROUP_IMPORT_PART_BYTES, GroupError } from "@domain/groups"
import type { APIContext } from "../_types.ts"

/**
 * One part of a large file, as `PUT .../parts/:part` sends it: its number from 0 and its raw bytes.
 * The deadline is inside the proxy's 60 s, and a slow link may pause.
 */
export async function readImportPart(
  c: Context<APIContext>,
  deadlineMs: number,
): Promise<{ part: number; bytes: Uint8Array }> {
  const part = c.req.param("part") ?? ""
  if (!/^\d+$/.test(part) || !Number.isSafeInteger(Number(part) * GROUP_IMPORT_PART_BYTES)) {
    throw new GroupError("INVALID_REQUEST", "The part must be a number from 0")
  }
  if (c.req.header("content-type") !== "application/octet-stream") {
    throw new GroupError("INVALID_REQUEST", "Send the part as application/octet-stream")
  }
  try {
    const bytes = await readBoundedBody(c.req.raw, {
      maxBytes: GROUP_IMPORT_PART_BYTES,
      timeoutMs: 55_000,
      deadlineMs: Math.min(deadlineMs, 55_000),
    })
    return { part: Number(part), bytes }
  } catch (_error) {
    throw new GroupError("INVALID_REQUEST", "The part is too long or did not arrive whole")
  }
}
