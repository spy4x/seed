import {
  createKeysetCursorCodec,
  type KeysetCursorCodec,
  type KeysetCursorCodecOptions,
  KeysetCursorError,
  type updatedAtIdPageKey,
} from "@spy4x/platform/keyset-cursor"
import type { Type } from "arktype"

/** What `createKeysetCursorCodec` takes, plus the error a refused cursor becomes. */
export interface ListCursorOptions<F extends string, S extends Type<object>>
  extends KeysetCursorCodecOptions<F, S> {
  /** Builds the feature's error (such as `INVALID_CURSOR`); called once per refused cursor. */
  invalid: () => Error
}

/**
 * A list's paging cursor: a keyset cursor bound to the purpose and the scope fields it was issued
 * for, so a cursor copied to another account or group is refused. `encode` is the platform
 * codec's. `decode` throws `invalid()` for every cursor the codec refuses (another scope or
 * purpose, a tampered cursor, a page key that fails the schema) and rethrows anything else
 * untouched, such as the `TypeError` of a missing scope value, which is a caller's bug.
 *
 * @throws {TokenError} When the secret is shorter than 32 printable characters.
 * @throws {TypeError} When the purpose is empty, or a scope field name is empty or repeated.
 */
export async function createListCursor<
  F extends string,
  S extends Type<object> = typeof updatedAtIdPageKey,
>(options: ListCursorOptions<F, S>): Promise<KeysetCursorCodec<F, S>> {
  const { invalid, ...codecOptions } = options
  const codec = await createKeysetCursorCodec(codecOptions)
  return {
    encode: codec.encode,
    async decode(cursor, scope) {
      try {
        return await codec.decode(cursor, scope)
      } catch (error) {
        if (error instanceof KeysetCursorError) throw invalid()
        throw error
      }
    },
  }
}
