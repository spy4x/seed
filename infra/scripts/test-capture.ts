/// <reference lib="deno.ns" />
/**
 * Runs one test group of `test.ts` and, at its deadline or stop signal, stops every process it
 * started.
 */
import { runCommand } from "@spy4x/platform/server/run-command"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DEADLINE_MS, type Run } from "./test-stopped.ts"

/**
 * The locale every test run gets, whatever the machine's, so a test that formats through the
 * default locale sees the same result everywhere. CI's image sets no locale: `Intl` formats as
 * `en-US` there already, and this only turns its `navigator.language` from `en-US-u-va-posix`
 * into `en-US`. The image lacks this locale, so a shell a test starts may warn about it on stderr.
 */
export const LOCALE_ENV = { LANG: `en_US.UTF-8`, LC_ALL: `en_US.UTF-8` }
export const UNIT_ENV = { ...LOCALE_ENV, DENO_JOBS: `4` }

/** How long a process has to end after `SIGTERM` before it is sent `SIGKILL`. */
const GRACE_MS = 5_000

/** The variable `capture()` names a run's processes with. */
const MARK = /^SEED_TEST_GROUP_[0-9a-f]{8}(_[0-9a-f]{4}){3}_[0-9a-f]{12}$/

const processes = {
  pids: () => Array.from(Deno.readDirSync(`/proc`), ({ name }) => Number(name)).filter(Boolean),
  environ: (pid: number) => Deno.readTextFileSync(`/proc/${pid}/environ`),
  kill: Deno.kill,
  wait: () => new Promise<void>((done) => setTimeout(done, 100)),
}

/**
 * Sends `SIGTERM` to every process that has `mark`, and `SIGKILL` to those still running after
 * `graceMs`. It looks again until none is left, because one can start another between two looks.
 */
export async function stopMarked(
  mark: string,
  proc = processes,
  graceMs = GRACE_MS,
): Promise<void> {
  // Any other variable, such as `CI`, could be set to 1 in a process no test group started.
  if (!MARK.test(mark)) throw new Error(`not a test group's variable: ${mark}`)
  function hasMark(pid: number) {
    try {
      return proc.environ(pid).split(`\0`).includes(`${mark}=1`)
    } catch {
      return false // It has ended, or it belongs to another user.
    }
  }
  const asked = new Set<number>()
  // One look each 100 ms: the grace period, then five seconds of `SIGKILL`.
  const grace = graceMs / 100
  for (let look = 0; look < grace + 50; look++) {
    const pids = proc.pids().filter(hasMark)
    if (!pids.length) return
    for (const pid of pids) {
      if (look < grace && asked.has(pid)) continue
      // A PID can be reused during the scan. Rechecking narrows the race with kill.
      if (!hasMark(pid)) continue
      asked.add(pid)
      try {
        proc.kill(pid, look < grace ? `SIGTERM` : `SIGKILL`)
      } catch {
        // It has ended.
      }
    }
    await proc.wait()
  }
  throw new Error(`still running after SIGKILL: ${proc.pids().filter(hasMark).join(`, `)}`)
}

/** A unique environment variable name that marks every process one test run starts. */
export function groupMark(): string {
  return `SEED_TEST_GROUP_${uuidV7().replaceAll(`-`, `_`)}`
}

/**
 * Stops every process carrying `mark` via a separate full-permission process, because reading
 * `/proc` and killing by id need more permissions than `test.ts` gets.
 */
export async function stopGroup(mark: string, label: string, graceMs = GRACE_MS): Promise<void> {
  const args = [import.meta.url, mark, String(graceMs)]
  const stop = await runCommand([`deno`, `run`, `--quiet`, `-A`, ...args])
  if (!stop.success) {
    console.error(`Could not stop every process of ${label}: ${stop.stderr}`)
  }
}

/**
 * Runs `deno <args>`, stops it at `deadline` milliseconds or when `stop` aborts, and returns how
 * it ended and what it printed, which a killed run keeps. A run that ended while a process it
 * started holds its output is returned at the deadline too, with its own exit status. A run still
 * going after two minutes is named once.
 *
 * When stopped by deadline or `stop`, every process the run started is stopped, also one whose
 * parent has ended. They are found in `/proc` by a variable only this run's processes inherit, so
 * one that was given an empty environment is missed, and so are all of them on a system without
 * `/proc`. A process group would not do: `Ctrl+C` in a terminal does not reach one, and Deno
 * signals one only with the whole `--allow-run`.
 */
export async function capture(
  args: string[],
  deadline = DEADLINE_MS,
  stop?: AbortSignal,
  graceMs = GRACE_MS,
): Promise<Run> {
  if (stop?.aborted) {
    return { success: false, output: ``, code: -1, signal: null, timedOut: false }
  }
  const slow = setTimeout(
    () => console.log(`Still running after 2 min: deno ${args.join(` `)}`),
    120_000,
  )
  const mark = groupMark()
  const timeout = AbortSignal.timeout(deadline)
  const abort = stop ? AbortSignal.any([timeout, stop]) : timeout
  const { success, code, signal = null, stdout, stderr } = await runCommand([`deno`, ...args], {
    env: { ...UNIT_ENV, [mark]: `1` },
    signal: abort,
  })
  clearTimeout(slow)
  if (abort.aborted) {
    await stopGroup(mark, `deno ${args.join(` `)}`, graceMs)
  }
  // A killed run can end in the middle of a line, which stderr must not continue.
  const output = (stdout && !stdout.endsWith(`\n`) ? `${stdout}\n` : stdout) + stderr
  return { success, output, code, signal, timedOut: timeout.aborted && !success }
}

if (import.meta.main) {
  await stopMarked(Deno.args[0], processes, Deno.args[1] ? Number(Deno.args[1]) : GRACE_MS)
}
