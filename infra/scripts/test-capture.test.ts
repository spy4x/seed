/// <reference lib="deno.ns" />
/**
 * Runs fake test groups through `capture()`: real `deno eval` children that die, hang or leave a
 * process behind.
 */
import { expect } from "@std/expect"
import { assertSpyCall, stub } from "@std/testing/mock"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { capture, stopMarked } from "./test-capture.ts"
import { stoppedOf } from "./test-stopped.ts"

/** `capture()` of a child that runs `code`, with half a second between the two stop signals. */
const fake = (code: string, deadline?: number, stop?: AbortSignal) =>
  capture([`eval`, code], deadline, stop, 500)

/** The deadline of the runs that reach theirs. It passes on a fake clock, so none waits it out. */
const DEADLINE = 10_000

/** The "Stopped:" text for a fake group that runs `code`. */
const stopped = async (code: string) => stoppedOf(await fake(code), [`eval`], [`apps/a`])

/** Which of `pids` still run, by asking the kernel. It then kills them, so no fixture outlives it. */
async function leftOf(pids: number[]): Promise<number[]> {
  const code = `console.log(JSON.stringify(${JSON.stringify(pids)}.filter((pid) => {
    try {
      if (/\\) Z /.test(Deno.readTextFileSync("/proc/" + pid + "/stat"))) return false
      Deno.kill(pid, "SIGKILL")
      return true
    } catch { return false }
  })))`
  const { stdout } = await new Deno.Command(`deno`, { args: [`eval`, code] }).output()
  return JSON.parse(new TextDecoder().decode(stdout))
}

/** The process ids a fake group printed as `pid <n>`. */
const pidsIn = (output: string) =>
  Array.from(output.matchAll(/^pid (\d+)$/gm), ([, pid]) => Number(pid))

/** Code that starts `code` as a process of its own, which holds this one's output. */
const spawns = (code: string, options = ``) =>
  `new Deno.Command("deno", { args: ["eval", ${
    JSON.stringify(code)
  }], ${options} }).spawn().unref()\n`

/**
 * Code that leaves a file named `prefix` and its process id in the folder `ready`, which says how
 * far the fake processes of a run got.
 */
const says = (ready: string, prefix = ``) =>
  `Deno.mkdirSync("${ready}", { recursive: true })
  Deno.writeTextFileSync("${ready}/${prefix}" + Deno.pid, "")\n`

/** Code that prints its id, says so in `ready`, and ends by itself after 40 s if nothing stops it. */
const livesOn = (ready: string) =>
  `console.log("pid " + Deno.pid)
  ${says(ready)}await new Promise((r) => setTimeout(r, 40_000))`

const readyFolder = () => `/tmp/seed-capture-${uuidV7()}`

/**
 * Resolves once `ready` holds `count` files and each process of an `ending-` file has ended, or
 * after 30 s, and removes the folder. It runs as a process of its own, as this file may not.
 */
async function reached(ready: string, count: number): Promise<void> {
  const code = `const end = Date.now() + 30_000
    const ended = (name) => {
      if (!name.startsWith("ending-")) return true
      try {
        return /\\) Z /.test(Deno.readTextFileSync("/proc/" + name.slice(7) + "/stat"))
      } catch { return true }
    }
    Deno.mkdirSync("${ready}", { recursive: true })
    while (Date.now() < end) {
      const names = Array.from(Deno.readDirSync("${ready}"), (entry) => entry.name)
      if (names.length >= ${count} && names.every(ended)) break
      await new Promise((r) => setTimeout(r, 10))
    }
    Deno.removeSync("${ready}", { recursive: true })`
  await new Deno.Command(`deno`, { args: [`eval`, code] }).output()
}

/**
 * `fake()` whose deadline passes only once the fake processes {@link reached} `count`: the clock of
 * `AbortSignal.timeout` is faked, so a busy machine cannot end the run before they printed.
 */
async function toDeadline(code: string, ready: string, count: number, stop?: AbortSignal) {
  const deadline = new AbortController()
  using timeout = stub(AbortSignal, `timeout`, () => deadline.signal)
  const running = fake(code, DEADLINE, stop)
  await reached(ready, count)
  deadline.abort(new DOMException(`the deadline passed`, `TimeoutError`))
  const run = await running
  assertSpyCall(timeout, 0, { args: [DEADLINE] })
  return run
}

const PASSED_LINE = `./a.test.ts => first ok ... ok (3ms)`

for (const signal of [`SIGTERM`, `SIGKILL`]) {
  for (const state of [`still marked`, `reused`, `unreadable`]) {
    Deno.test(`group cleanup before ${signal} when a discovered PID is ${state}`, async () => {
      const mark = `SEED_TEST_GROUP_${uuidV7().replaceAll(`-`, `_`)}`
      const sent: string[] = []
      const round = signal === `SIGTERM` ? 0 : 50
      let look = 0
      let discovered = false
      await stopMarked(mark, {
        // PID 22 keeps the group alive until PID 11 appears on the target round.
        pids: () => look < round ? [22] : look === round ? [11, 22] : [],
        environ(pid) {
          if (pid === 11) {
            if (discovered && state === `reused`) return `OTHER_${mark}=1\0`
            if (discovered && state === `unreadable`) throw new Error(`gone`)
            discovered = true
          }
          return `${mark}=1\0`
        },
        kill(pid, sig) {
          sent.push(`${pid} ${sig}`)
          if (pid === 11) throw new Error(`exited before delivery`)
        },
        wait() {
          look++
          return Promise.resolve()
        },
      })
      expect(discovered).toBe(true)
      expect(sent).toEqual([
        ...(signal === `SIGKILL` ? [`22 SIGTERM`] : []),
        ...(state === `still marked` ? [`11 ${signal}`] : []),
        `22 ${signal}`,
      ])
    })
  }
}

Deno.test(`unit groups limit parallel test files to four`, async () => {
  const run = await fake(`console.log(Deno.env.get("DENO_JOBS"))`)
  expect(run.output.trim()).toBe(`4`)
})

Deno.test(`a group that kills itself is named with its signal and last test line`, async () => {
  const run = await fake(`console.log("${PASSED_LINE}"); Deno.kill(Deno.pid, "SIGKILL")`)
  expect(run.success).toBe(false)
  expect(run.signal).toBe(`SIGKILL`)
  expect(stoppedOf(run, [`eval`], [`apps/a`, `apps/b`])).toBe(
    `Stopped: apps/a apps/b: killed by SIGKILL\n` +
      `Stopped: the last test line Deno printed: ${PASSED_LINE}`,
  )
})

Deno.test(`a group that exits without a summary is named with its exit code`, async () => {
  expect(await stopped(`Deno.exit(3)`)).toBe(
    `Stopped: apps/a: exit code 3 without a summary\n` +
      `Stopped: no test had started, from what Deno printed`,
  )
})

Deno.test(`a group that fails with its summary, or passes, is not called stopped`, async () => {
  expect(await stopped(`console.log("FAILED | 0 passed | 1 failed (1s)"); Deno.exit(1)`))
    .toBeUndefined()
  expect(await stopped(``)).toBeUndefined()
})

Deno.test(`a type error, which prints on stderr alone, is kept and named`, async () => {
  const run = await capture([`eval`, `--check`, `--ext=ts`, `const a: number = "x"`])
  expect(run.output).toContain(`TS2322`)
  expect(stoppedOf(run, [`eval`], [`apps/a`])).toContain(`exit code 1 without a summary`)
})

Deno.test(`a group still running at its deadline is killed and keeps what it printed`, async () => {
  // Ends on its own after 40 s, so a runner that no longer kills it fails here and does not hang.
  const ready = readyFolder()
  const run = await toDeadline(
    `console.log("before"); ${says(ready)}await new Promise((r) => setTimeout(r, 40_000))`,
    ready,
    1,
  )
  expect(run).toMatchObject({ success: false, timedOut: true, signal: `SIGTERM` })
  expect(run.output).toContain(`before`)
  expect(stoppedOf(run, [`eval`], [`apps/a`])).toContain(`Stopped: apps/a: hit the 25 min deadline`)
})

Deno.test(`a group that hits its deadline leaves none of its processes running`, async () => {
  // A stranger that no group started, and a worker that ignores the polite signal.
  const stranger = new Deno.Command(`deno`, {
    args: [`eval`, `await new Promise((r) => setTimeout(r, 60_000))`],
  }).spawn()
  const ready = readyFolder()
  const grandchild = spawns(`Deno.addSignalListener("SIGTERM", () => {}); ${livesOn(ready)}`)
  const run = await toDeadline(
    spawns(grandchild + livesOn(ready)) + livesOn(ready),
    ready,
    3,
  )
  const pids = pidsIn(run.output)
  const left = await leftOf(pids)
  const strangers = await leftOf([stranger.pid])
  await stranger.status
  expect(run).toMatchObject({ success: false, timedOut: true, signal: `SIGTERM` })
  expect(pids).toHaveLength(3)
  expect(left).toEqual([])
  expect(strangers).toEqual([stranger.pid])
})

Deno.test(`a process holding an ended group's pipe is stopped at the deadline`, async () => {
  // In a session of its own, which a signal to the group's process group would miss.
  const ready = readyFolder()
  // The deadline passes once the detached child printed and its parent has ended.
  const run = await toDeadline(
    `${spawns(livesOn(ready), `detached: true`)}console.log("parent")\n${says(ready, `ending-`)}`,
    ready,
    2,
  )
  const pids = pidsIn(run.output)
  const left = await leftOf(pids)
  expect(run).toMatchObject({ success: true, code: 0, timedOut: false })
  expect(run.output).toContain(`parent\n`)
  expect(pids).toHaveLength(1)
  expect(left).toEqual([])
})

Deno.test(`the stop helper refuses a name that is no test group's`, async () => {
  // A name of this test's own, so a helper that accepts it stops only the stranger.
  const other = `SEED_OTHER_${uuidV7().replaceAll(`-`, `_`)}`
  const stranger = new Deno.Command(`deno`, {
    args: [`eval`, `await new Promise((r) => setTimeout(r, 60_000))`],
    env: { [other]: `1` },
  }).spawn()
  const helper = import.meta.resolve(`./test-capture.ts`)
  const { success, stderr } = await new Deno.Command(`deno`, {
    args: [`run`, `--quiet`, `-A`, helper, other],
  }).output()
  const strangers = await leftOf([stranger.pid])
  await stranger.status
  expect(success).toBe(false)
  expect(new TextDecoder().decode(stderr)).toContain(`not a test group's variable: ${other}`)
  expect(strangers).toEqual([stranger.pid])
})

Deno.test(`a character split across two writes survives`, async () => {
  const run = await fake(
    `const bytes = new TextEncoder().encode("é\\n")
    Deno.stdout.writeSync(bytes.slice(0, 1))
    await new Promise((r) => setTimeout(r, 300))
    Deno.stdout.writeSync(bytes.slice(1))`,
  )
  expect(run.output).toBe(`é\n`)
})

Deno.test(`a group that prints megabytes and exits loses none of it`, async () => {
  const run = await fake(`console.log("x".repeat(3_000_000)); console.error("end")`)
  expect(run.output.length).toBe(3_000_005)
  expect(run.output.endsWith(`x\nend\n`)).toBe(true)
})

Deno.test(`capture aborted by external stop signal stops child and grandchild ignoring SIGTERM`, async () => {
  const stop = new AbortController()
  const ready = readyFolder()
  const grandchild = spawns(`Deno.addSignalListener("SIGTERM", () => {}); ${livesOn(ready)}`)
  const running = fake(
    spawns(grandchild + livesOn(ready)) + livesOn(ready),
    60_000,
    stop.signal,
  )
  // The signal waits for all three to have printed their ids.
  await reached(ready, 3)
  stop.abort()
  const run = await running
  const pids = pidsIn(run.output)
  const left = await leftOf(pids)
  expect(run).toMatchObject({ success: false, timedOut: false })
  expect(pids).toHaveLength(3)
  expect(left).toEqual([])
})

Deno.test(`capture with an already-aborted stop signal never spawns a child`, async () => {
  const stop = new AbortController()
  stop.abort()
  const run = await fake(`console.log("pid " + Deno.pid)`, 30_000, stop.signal)
  expect(pidsIn(run.output)).toEqual([])
  expect(run).toMatchObject({ success: false, timedOut: false, code: -1, signal: null })
})

Deno.test(`capture deadline still reports timedOut when an external stop signal is not aborted`, async () => {
  const stop = new AbortController()
  const ready = readyFolder()
  const run = await toDeadline(
    spawns(livesOn(ready)) + livesOn(ready),
    ready,
    2,
    stop.signal,
  )
  const pids = pidsIn(run.output)
  const left = await leftOf(pids)
  expect(run).toMatchObject({ success: false, timedOut: true, signal: `SIGTERM` })
  expect(pids).toHaveLength(2)
  expect(left).toEqual([])
})
