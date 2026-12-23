/// <reference lib="deno.ns" />
/**
 * Holds two settings of `deno.jsonc` that keep a checkout clean and a check honest: the lockfile is
 * frozen, so an ad hoc command cannot rewrite `deno.lock`, and `fix` and `fix-n-check` run their
 * steps in sequence. Deno runs a task's `dependencies` in parallel, so the check read files the
 * formatter was still writing.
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

Deno.test(`deps:update lifts the freeze, so it can write deno.lock`, () => {
  expect(
    tasks[`deps:update`].command,
    `Add --frozen=false to the deps:update task in deno.jsonc.`,
  ).toContain(` --frozen=false`)
})

for (
  const [name, command] of [
    [`fix`, `deno task lint:fix && deno task fmt:fix`],
    [`fix-n-check`, `deno task fix && deno task check`],
  ]
) {
  Deno.test(`${name} runs its two steps one after the other`, () => {
    expect(
      tasks[name],
      `In deno.jsonc, make ${name} the command "${command}" with no "dependencies", which Deno runs in parallel.`,
    ).toEqual({ command, description: expect.any(String) })
  })
}
