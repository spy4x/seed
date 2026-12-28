import type { OAuthFlowKv } from "@spy4x/server/auth/oauth"

/** A KV whose `take` returns and deletes in one step. Expiry is left to the challenge itself. */
export function memoryFlowKv(): OAuthFlowKv {
  const values = new Map<string, string>()
  return {
    set: (key, value) => (values.set(key, value), Promise.resolve()),
    take: (key) => {
      const value = values.get(key) ?? null
      values.delete(key)
      return Promise.resolve(value)
    },
  }
}
