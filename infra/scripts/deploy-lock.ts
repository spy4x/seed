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
import { retry, RetryError } from "@std/async/retry"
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
 * worktrees of one app deploy to the same directory on the server.
 */
export function deployLockPath(home: string, target: DeployTarget): string {
  const name = encodeURIComponent(`${target.server}:${target.path}`)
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
  let announced = false
  try {
    await retry(() => lock.acquire(), {
      maxAttempts: Math.ceil(waitMs / intervalMs) + 1,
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
  } catch (err) {
    if (!(err instanceof RetryError)) throw err
    throw new Error(
      `Another deploy has held ${path} for ${minutes} minutes. ` +
        `Check for a hung \`deno task deploy\` process.`,
      { cause: err },
    )
  }
  try {
    return await body()
  } finally {
    await lock.release()
  }
}
