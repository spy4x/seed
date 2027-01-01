import type { Context } from "hono"
import { type } from "arktype"
import { JSON_BODY_WRONG_TYPE, readJsonBody } from "@spy4x/server/http/bounded-body"
import type { APIContext } from "../../_types.ts"

/** Options for creating a route-local bounded JSON body reader. */
export interface AdminBodyReaderOptions<E extends Error> {
  maxBytes: number
  invalid: (message: string) => E
  tooLargeMessage?: string
}

/**
 * Creates a JSON body reader for an admin route module. Reads up to `maxBytes` bytes with a JSON
 * content-type requirement, maps 415/413/parse/schema failures through `invalid`, and returns the
 * validated value.
 */
export function createAdminBodyReader<E extends Error>(
  { maxBytes, invalid, tooLargeMessage }: AdminBodyReaderOptions<E>,
): <T>(c: Context<APIContext>, schema: (input: unknown) => T | type.errors) => Promise<T> {
  return async function readBody<T>(
    c: Context<APIContext>,
    schema: (input: unknown) => T | type.errors,
  ): Promise<T> {
    let refused: E | undefined
    let body: unknown
    try {
      body = await readJsonBody(c, {
        maxBytes,
        requireJsonContentType: true,
        toError: ({ status }) =>
          refused = invalid(
            status === 415
              ? JSON_BODY_WRONG_TYPE
              : status === 413 && tooLargeMessage
              ? tooLargeMessage
              : `Request body must be JSON`,
          ),
      })
    } catch (_error) {
      throw refused ?? invalid(`Request body must be JSON`)
    }
    const checked = schema(body)
    if (checked instanceof type.errors) throw invalid(checked.summary)
    return checked
  }
}
