/// <reference lib="deno.ns" />
/**
 * Serializes deploys first on this machine, then on the server across all clients.
 *
 * @module
 */

import { join } from "@std/path"
import { normalize } from "@std/path/posix"
import { retry } from "@std/async/retry"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { FileLock, LockUnavailableError } from "@spy4x/platform/server/file-lock"
import { shellQuote } from "@spy4x/platform/universal/shell"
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
 * Keep descriptor 9 locked in one SSH session until the client closes stdin. Descriptor 8
 * protects each remote command, including an rsync receiver that outlives its client. Drain
 * any such command before announcing readiness. A late command checks the original session's
 * descriptor under that same step lock before it can touch staging.
 */
export async function withServerLock(
  { server, path }: DeployTarget,
  body: (guard: () => string) => Promise<number>,
): Promise<number> {
  const lock = shellQuote(`${path}.deploy.lock`)
  const step = shellQuote(`${path}.step.lock`)
  const acquire = (fd: number) =>
    `if ! flock -n ${fd}; then echo 'Waiting for the server deploy lock (up to 30 minutes)' >&2; flock -w 1800 ${fd}; fi`
  const script = [
    `exec 9>>${lock}`,
    acquire(9),
    `exec 8>>${step}`,
    acquire(8),
    "exec 8>&-",
    'echo "ready $$"',
    "read -r release",
  ].join(" && ")
  const session = new Deno.Command("ssh", {
    args: ["-T", server, script],
    stdin: "piped",
    stdout: "piped",
    stderr: "inherit",
  }).spawn()
  const failure = new Error(
    "Could not hold the server deploy lock. Check SSH, flock and directory permissions.",
  )
  const input = session.stdin.getWriter()
  try {
    let line = ""
    for await (const chunk of session.stdout.pipeThrough(new TextDecoderStream())) {
      line += chunk
      if (line.includes("\n")) break
    }
    const pid = /^ready (\d+)\n$/.exec(line)?.[1]
    if (!pid) throw failure
    let lost = false
    session.status.then(() => lost = true)
    const code = await body(() => {
      if (lost) throw failure
      return `exec 8>>${step} && flock -n 8 && test /proc/${pid}/fd/9 -ef ${lock}`
    })
    await input.write(new TextEncoder().encode("release\n")).catch(() => {
      throw failure
    })
    if (!(await session.status).success) throw failure
    return code
  } finally {
    await input.close().catch(() => {})
    await session.status
  }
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
  // Set at the first refusal, and by the clock: a loaded machine makes the attempts late.
  let deadline = Infinity
  await retry(async () => {
    const taken = await lock.tryAcquire()
    // After the attempt, so one that ends past the deadline never runs `body`.
    if (performance.now() >= deadline) {
      await lock.release()
      throw new Error(
        `Another deploy has held ${path} for ${minutes} minutes. ` +
          `Check for a hung \`deno task deploy\` process.`,
      )
    }
    if (taken) return
    if (deadline === Infinity) {
      log(
        `Another deploy of this app is running, waiting for it to finish ` +
          `(up to ${minutes} minutes).`,
      )
      deadline = performance.now() + waitMs
    }
    throw new LockUnavailableError(path)
  }, {
    maxAttempts: Number.MAX_SAFE_INTEGER,
    minTimeout: intervalMs,
    maxTimeout: intervalMs,
    multiplier: 1,
    jitter: 0,
    isRetriable: (err) => err instanceof LockUnavailableError,
  })
  try {
    return await body()
  } finally {
    await lock.release()
  }
}
