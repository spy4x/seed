import type { Hono } from "hono"
import { freePlanAllowsNothing } from "@domain/billing"
import type { Sql } from "@spy4x/server/db"
import { createRedisRateLimitStore, type RedisKvStore } from "@spy4x/server/kv"
import type { APIContext } from "../_types.ts"
import type { AppDbBase } from "../services/db-base.ts"
import {
  EMAIL_CODE_STORE,
  emailCodeBudgetKey,
  SIGN_IN_CODE_STORE,
  SIGN_UP_CODE_STORE,
  signInCodeBudgetKeys,
  signUpCodeBudgetKeys,
} from "../middlewares/auth-rate-limits.ts"

/** What the development-only `/test` route needs from `index.ts`. */
export interface DevRouteMount {
  isDev: boolean
  expectedOrigin: string
  db: Pick<AppDbBase, "authStore">
  sql: Sql
  kv: RedisKvStore
  billingOn: boolean
  closeSockets: (userId: number) => number
}

/**
 * Mounts `/test` when running in development. Imports `./dev.ts` dynamically inside the guard so
 * development routes are never loaded in production.
 */
export async function mountDevRoute(app: Hono<APIContext>, options: DevRouteMount): Promise<void> {
  if (!options.isDev) return
  const { createDevRoute } = await import("./dev.ts")
  const { kv } = options
  app.route(
    "/test",
    createDevRoute({
      isDev: options.isDev,
      expectedOrigin: options.expectedOrigin,
      db: options.db,
      sql: options.sql,
      billingOn: options.billingOn,
      freePlanAllowsNothing: freePlanAllowsNothing(),
      closeSockets: options.closeSockets,
      forgetCodeBudget: async (email, client) => {
        await createRedisRateLimitStore(kv, { keyPrefix: EMAIL_CODE_STORE })
          .delete(await emailCodeBudgetKey(email))
        const signUp = createRedisRateLimitStore(kv, { keyPrefix: SIGN_UP_CODE_STORE })
        const keys = await signUpCodeBudgetKeys(email, client)
        await signUp.delete(keys.address)
        await signUp.delete(keys.client)
        const signInCodes = createRedisRateLimitStore(kv, { keyPrefix: SIGN_IN_CODE_STORE })
        const codeKeys = await signInCodeBudgetKeys(email, client)
        await signInCodes.delete(codeKeys.address)
        await signInCodes.delete(codeKeys.client)
      },
    }),
  )
}
