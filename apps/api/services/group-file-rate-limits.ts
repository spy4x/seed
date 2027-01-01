import { createRedisRateLimitStore } from "@spy4x/server/kv"
import { createGroupFileRateLimits } from "../features/groups/file-rate-limits.ts"
import { kv } from "./cache.ts"

/**
 * The group export and import limits, built once: the session's export route (`index.ts`) and the
 * token API's (`services/token-api.ts`) spend the same per-person export budget.
 */
export const groupFileRateLimits = createGroupFileRateLimits({
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
})
