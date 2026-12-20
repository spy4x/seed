import {
  clearShellRuntimeEntries,
  type ShellEntryCacheStorage,
} from "@spy4x/platform/browser/offline-shell"
import { shellOptions } from "./sw-options.ts"

/** What {@link clearWorkerCache} reads of the page's global scope; `window` fits. */
interface WorkerCacheScope {
  caches?: ShellEntryCacheStorage & { keys: () => Promise<readonly string[]> }
  location: { origin: string }
  navigator: { serviceWorker?: unknown }
}

/**
 * Deletes every entry of the service worker's caches (`shell-<build>`, see {@link shellOptions})
 * that is not part of the app shell, for a sign-out: an older worker stored every same-origin
 * response, a person's attachment images included. A browser without service workers (and a unit
 * test under Deno) has no such cache, so nothing is read there. A failure is logged, never
 * thrown: the sign-out goes on.
 */
export async function clearWorkerCache(scope: WorkerCacheScope = globalThis): Promise<void> {
  const { caches } = scope
  if (!scope.navigator.serviceWorker || !caches) return
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith(`shell-`)) continue
      const options = shellOptions(name.slice(`shell-`.length))
      await clearShellRuntimeEntries({ caches, location: scope.location }, options)
    }
  } catch (error) {
    console.warn(`Could not clear the service worker's cache on sign-out`, error)
  }
}
