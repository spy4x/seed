import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { config } from "./config.ts"
import { createPushTokenStore } from "@server/push/push-token-store.ts"
import { sql } from "./db.ts"
import { logger } from "./log.ts"
import { readWebPushService, type WebPushService } from "@server/push/web-push-service.ts"

let service: Promise<WebPushService> | undefined

/**
 * The API's one Web Push service, built on first use from the VAPID keys file. `index.ts` awaits it
 * at start-up so a missing file stops the API there, and the push handlers share the instance.
 */
export function getWebPush(): Promise<WebPushService> {
  service ??= readWebPushService(
    runtimeFileSystem,
    config.vapidKeysPath,
    { subject: `mailto:${config.devEmail}` },
    createPushTokenStore(sql),
    logger,
  )
  return service
}
