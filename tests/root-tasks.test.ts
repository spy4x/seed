/// <reference lib="deno.ns" />
/**
 * Holds two settings of `deno.jsonc` that keep a checkout clean and a check honest: the lockfile is
 * frozen, so an ad hoc command cannot rewrite `deno.lock`, and `fix` and `fix-n-check` run their
 * steps in sequence. Deno runs a task's `dependencies` in parallel, so the check read files the
 * formatter was still writing. The sequence tests run the real two tasks in a temp folder, over
 * stubs that print when they start and end.
 */

import { expect } from "@std/expect"
import { parse } from "@std/jsonc"

interface Task {
  command?: string
  dependencies?: string[]
}

const config = parse(await Deno.readTextFile(new URL(`../deno.jsonc`, import.meta.url))) as unknown
const { lock, tasks } = config as { lock?: { frozen?: boolean }; tasks: Record<string, Task> }

Deno.test(`deno.lock is frozen, so a command cannot rewrite it unasked`, () => {
  expect(
    lock?.frozen,
    `Set "lock": { "frozen": true } in deno.jsonc; a deliberate change passes --frozen=false.`,
  ).toBe(true)
})

Deno.test(`deps:update updates packages and lifts the freeze, so it can write deno.lock`, () => {
  expect(
    tasks[`deps:update`].command?.split(/\s+/),
    `The deps:update task in deno.jsonc runs "deno outdated" with -u and --frozen=false.`,
  ).toEqual(expect.arrayContaining([`outdated`, `-u`, `--frozen=false`]))
})

const CHAIN =
  `In deno.jsonc, chain the steps of fix and fix-n-check with "&&" and use no "dependencies", which Deno runs in parallel.`

/** A task that prints when it starts and ends, slow enough for a parallel one to start between. */
const stub = (name: string) => `echo ${name} start && sleep 0.5 && echo ${name} end`

/** Runs the real `fix` or `fix-n-check` over stub steps and returns the lines the stubs printed. */
async function runTask(name: string, lintFix = stub(`lint:fix`)) {
  const cwd = await Deno.makeTempDir()
  try {
    const stubbed = {
      fix: tasks[`fix`],
      "fix-n-check": tasks[`fix-n-check`],
      "lint:fix": lintFix,
      "fmt:fix": stub(`fmt:fix`),
      check: stub(`check`),
    }
    await Deno.writeTextFile(`${cwd}/deno.json`, JSON.stringify({ tasks: stubbed }))
    const { success, stdout } = await new Deno.Command(`deno`, {
      cwd,
      args: [`task`, name],
      env: { NO_COLOR: `1` },
    }).output()
    return { success, lines: new TextDecoder().decode(stdout).trim().split(`\n`) }
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
}

for (
  const [name, steps] of [
    [`fix`, [`lint:fix`, `fmt:fix`]],
    [`fix-n-check`, [`lint:fix`, `fmt:fix`, `check`]],
  ] as const
) {
  Deno.test(`${name} runs its steps one after the other`, async () => {
    const { success, lines } = await runTask(name)
    expect(lines, CHAIN).toEqual(steps.flatMap((step) => [`${step} start`, `${step} end`]))
    expect(success, CHAIN).toBe(true)
  })

  Deno.test(`${name} stops at a failing step`, async () => {
    const { success, lines } = await runTask(name, `echo lint:fix start && exit 3`)
    expect(lines, CHAIN).toEqual([`lint:fix start`])
    expect(success, CHAIN).toBe(false)
  })
}
