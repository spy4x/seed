/// <reference lib="deno.ns" />
/**
 * Lets one deploy of an app run at a time on this machine, for this user: a second one waits for
 * the running one to finish. Another machine or user is not covered.
 *
 * The lock is the kernel's (flock), so it frees itself when its process dies, however it dies. A
 * deploy killed with SIGKILL can still leave its ssh child working on the server; that is accepted.
 *
 * @module
 */

import { join } from "@std/path"
import { normalize } from "@std/path/posix"
import { retry } from "@std/async/retry"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { FileLock, LockUnavailableError } from "@spy4x/platform/server/file-lock"
import { log } from "./+lib.ts"

/** The server and app directory one deploy writes to. */
export interface DeployTarget {
  server: string
  path: string
}

/**
 * The lock file of `target`. It lives in the user's state folder, not in the checkout, because two
 * worktrees of one app deploy to the same directory on the server. `./app` and `app` are one lock.
 */
export function deployLockPath(home: string, target: DeployTarget): string {
  const name = encodeURIComponent(`${target.server}:${normalize(target.path)}`)
  return join(home, ".local/state/seed-deploy", `${name}.lock`)
}

/**
 * Runs `body` while holding the lock file at `path`, waiting first when another deploy holds it.
 *
 * @param timing How long to wait in all and between attempts; a test passes a short one.
 * @throws {Error} Naming the lock file when it stayed held for `waitMs`; anything else the lock or
 *   `body` throws is passed on.
 */
export async function withDeployLock<T>(
  path: string,
  body: () => Promise<T>,
  { waitMs, intervalMs } = { waitMs: 30 * 60_000, intervalMs: 2_000 },
): Promise<T> {
  const lock = new FileLock({ fs: denoFileSystem, path })
  const minutes = waitMs / 60_000
  const deadline = performance.now() + waitMs
  let announced = false
  await retry(() => {
    // By the clock, not by attempts: a loaded machine makes the attempts late.
    if (announced && performance.now() >= deadline) {
      throw new Error(
        `Another deploy has held ${path} for ${minutes} minutes. ` +
          `Check for a hung \`deno task deploy\` process.`,
      )
    }
    return lock.acquire()
  }, {
    maxAttempts: Number.MAX_SAFE_INTEGER,
    minTimeout: intervalMs,
    maxTimeout: intervalMs,
    multiplier: 1,
    jitter: 0,
    isRetriable: (err) => {
      if (!(err instanceof LockUnavailableError)) return false
      if (!announced) {
        log(
          `Another deploy of this app is running, waiting for it to finish ` +
            `(up to ${minutes} minutes).`,
        )
      }
      announced = true
      return true
    },
  })
  try {
    return await body()
  } finally {
    await lock.release()
  }
}
