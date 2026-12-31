/**
 * The id this browser registers its push subscription under, and whether the browser still holds
 * that subscription. The profile marks the listed device with this id "This device", and hides
 * "Add this device" while it is listed and subscribed.
 *
 * @module
 */

import { browserStorage } from "@spy4x/platform/browser/storage"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { isNativeApp } from "../native-app.ts"

/** Not in `KEPT_KEYS` (`browser-storage.ts`): a sign-out forgets it, as it removes the row. */
export const PUSH_DEVICE_KEY = `push:device-id`

const browser = browserStorage()

/** This browser's push device id, or `null` before it registered one. */
export function currentPushDevice(storage: KeyValueStore = browser): string | null {
  return storage.getItem(PUSH_DEVICE_KEY)
}

/**
 * This browser's push device id, made and kept on the first registration and reused after it, so
 * registering again replaces the device's row instead of adding a second one.
 */
export function pushDeviceId(storage: KeyValueStore = browser): string {
  const stored = currentPushDevice(storage)
  if (stored) return stored
  const id = uuidV7()
  storage.setItem(PUSH_DEVICE_KEY, id)
  return id
}

/**
 * Whether this page can receive push: not inside the iOS or Android app, whose webviews have no
 * push, and with both a service worker and a push manager.
 */
export function canReceivePush(
  userAgent: string = globalThis.navigator?.userAgent ?? ``,
  container: ServiceWorkerContainer | null | undefined = globalThis.navigator?.serviceWorker,
  scope: object = globalThis,
): boolean {
  return !isNativeApp(userAgent) && Boolean(container) && `PushManager` in scope
}

/**
 * Whether this browser's service worker holds a push subscription. Asks the registration there is,
 * never `ready`, which waits forever without one; `false` on any refusal.
 */
export async function hasPushSubscription(
  container: ServiceWorkerContainer | undefined = globalThis.navigator?.serviceWorker,
): Promise<boolean> {
  try {
    const registration = await container?.getRegistration()
    return Boolean(await registration?.pushManager.getSubscription())
  } catch (_refused) {
    return false
  }
}
