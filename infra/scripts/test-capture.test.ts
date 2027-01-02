/// <reference lib="deno.ns" />
/**
 * Runs fake test groups through `capture()`: real `deno eval` children that die, hang or leave a
 * process behind.
 */
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { capture, stopMarked } from "./test-capture.ts"
import { stoppedOf } from "./test-stopped.ts"

/** `capture()` of a child that runs `code`, with half a second between the two stop signals. */
const fake = (code: string, deadline?: number, stop?: AbortSignal) =>
  capture([`eval`, code], deadline, stop, 500)

/** A deadline long enough for the fake processes to start and print, on a busy machine too. */
const DEADLINE = 2_000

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

/** Code that prints its process id and ends by itself after 40 s, should nothing stop it. */
const LIVES_ON = `console.log("pid " + Deno.pid); await new Promise((r) => setTimeout(r, 40_000))`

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
  const run = await fake(
    `console.log("before"); await new Promise((r) => setTimeout(r, 40_000))`,
    DEADLINE,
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
  const grandchild = spawns(`Deno.addSignalListener("SIGTERM", () => {}); ${LIVES_ON}`)
  const run = await fake(spawns(grandchild + LIVES_ON) + LIVES_ON, DEADLINE + 1_000)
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
  const run = await fake(
    `${spawns(LIVES_ON, `detached: true`)}console.log("parent")`,
    DEADLINE,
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
  // Each of the three leaves a file once it printed its id, and the signal waits for all three.
  const ready = `/tmp/seed-capture-${uuidV7()}`
  const livesOn = `Deno.mkdirSync("${ready}", { recursive: true })
    console.log("pid " + Deno.pid)
    Deno.writeTextFileSync("${ready}/" + Deno.pid, "")
    await new Promise((r) => setTimeout(r, 40_000))`
  const grandchild = spawns(`Deno.addSignalListener("SIGTERM", () => {}); ${livesOn}`)
  const running = fake(spawns(grandchild + livesOn) + livesOn, 60_000, stop.signal)
  // A process of its own reads the folder, as this file may not. It gives up after 30 s.
  await new Deno.Command(`deno`, {
    args: [
      `eval`,
      `const end = Date.now() + 30_000
      Deno.mkdirSync("${ready}", { recursive: true })
      while ([...Deno.readDirSync("${ready}")].length < 3 && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 10))
      }`,
    ],
  }).output()
  stop.abort()
  const run = await running
  await new Deno.Command(`deno`, {
    args: [`eval`, `Deno.removeSync("${ready}", { recursive: true })`],
  }).output()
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
  const run = await fake(spawns(LIVES_ON) + LIVES_ON, DEADLINE, stop.signal)
  const pids = pidsIn(run.output)
  const left = await leftOf(pids)
  expect(run).toMatchObject({ success: false, timedOut: true, signal: `SIGTERM` })
  expect(pids).toHaveLength(2)
  expect(left).toEqual([])
})
