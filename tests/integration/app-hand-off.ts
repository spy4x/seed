import { createAppHandOffStore } from "../../apps/api/services/oauth-app-hand-off.ts"

/**
 * The Android app's sign-in hand-off over a memory `set` and `take` instead of Valkey, as
 * `createOAuthRoute` takes it. `clock` is the time its codes expire by; the system's by default.
 */
export function memoryAppHandOff(clock?: { now(): number }) {
  const values = new Map<string, string>()
  return createAppHandOffStore({
    set: (key: string, value: string) => Promise.resolve(void values.set(key, value)),
    take(key: string) {
      const value = values.get(key) ?? null
      values.delete(key)
      return Promise.resolve(value)
    },
  }, clock)
}
