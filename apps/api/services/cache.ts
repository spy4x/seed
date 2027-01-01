import { logger } from "./log.ts"
import { RedisKvStore } from "@spy4x/server/kv"
import type { Type } from "arktype"
import { User } from "@domain/identity"
import { config } from "../services/config.ts"

import { buildMethods as buildMethodsBase } from "@spy4x/platform/cache"
import { ONE_MONTH_IN_SECONDS } from "@spy4x/platform/universal/time-constants"
import { createCacheService } from "./cache-service.ts"

// `RedisKvStore` requires a non-empty key prefix. "api" is this app's own namespace: every key
// this cache writes reads `api:<prefix>_<id>`. A rollback to unprefixed keys: docs/handoff.md,
// trap 11.
/** The API's one Valkey connection, shared by the cache and the auth rate limits. */
export const kv = await RedisKvStore.connect(config.kv.hostname, config.kv.port, "api", {
  password: config.kv.password,
})
logger.info(`✅ Connected to KV`)
const cacheService = createCacheService(kv)

/**
 * Dedicated key prefix for the Telegram bot, disjoint from `api:` so `failOpen`'s `kv.reset()`
 * (`SCAN MATCH api:*`) never wipes `telegram:update:<id>` dedup keys across restarts or errors.
 */
export const TELEGRAM_KV_PREFIX = `api-telegram`

/** Opens the Telegram bot's Valkey store under {@link TELEGRAM_KV_PREFIX}. */
export function connectTelegramKv(): Promise<RedisKvStore> {
  return RedisKvStore.connect(config.kv.hostname, config.kv.port, TELEGRAM_KV_PREFIX, {
    password: config.kv.password,
  })
}

function buildMethods<T>(prefix: string, schema?: Type) {
  return buildMethodsBase<T>(cacheService, prefix, ONE_MONTH_IN_SECONDS, schema)
}

/** True when Valkey answers a command; false on any failure (the store bounds each command). */
export async function isCacheConnected(): Promise<boolean> {
  try {
    await kv.clientId()
    return true
  } catch {
    return false
  }
}

export class PublicAPICache {
  user = buildMethods<User>(`user`)
}

export const publicAPICache = new PublicAPICache()
