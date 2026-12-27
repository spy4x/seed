/// <reference lib="deno.ns" />
/**
 * Runs fake test groups through `capture()`: real `deno eval` children that die, hang or leave a
 * process behind.
 */
import { expect } from "@std/expect"
import { capture } from "./test.ts"
import { stoppedOf } from "./test-stopped.ts"

/** `capture()` of a child that runs `code`. */
const fake = (code: string, deadline?: number) => capture([`eval`, code], deadline)

/** The "Stopped:" text for a fake group that runs `code`. */
const stopped = async (code: string) => stoppedOf(await fake(code), [`eval`], [`apps/a`])

const PASSED_LINE = `./a.test.ts => first ok ... ok (3ms)`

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
    10_000,
  )
  expect(run).toMatchObject({ success: false, timedOut: true, signal: `SIGTERM` })
  expect(run.output).toContain(`before`)
  expect(stoppedOf(run, [`eval`], [`apps/a`])).toContain(`Stopped: apps/a: hit the 15 min deadline`)
})

Deno.test(`a process holding an ended group's pipe is waited on only to the deadline`, async () => {
  // The grandchild prints `late` after 40 s and ends; output without it was returned before that.
  const late = `await new Promise((r) => setTimeout(r, 40_000)); console.log("late")`
  const run = await fake(
    `new Deno.Command("deno", { args: ["eval", ${JSON.stringify(late)}] }).spawn().unref()\n` +
      `console.log("parent")`,
    10_000,
  )
  expect(run).toMatchObject({ success: true, code: 0, timedOut: false, output: `parent\n` })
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
