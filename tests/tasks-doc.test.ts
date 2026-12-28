/// <reference lib="deno.ns" />
/**
 * Holds the table under "## Tasks" in `docs/development.md` to the root tasks of `deno.jsonc`:
 * every task has a row, and every row names a task. The page says it lists every task, and an agent
 * that reads it takes a task it leaves out for one that does not exist.
 */

import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { fromFileUrl } from "@std/path"

const ROOT = fromFileUrl(new URL(`../`, import.meta.url))

/** The names of the root tasks. */
async function rootTasks(): Promise<string[]> {
  const config = parse(await Deno.readTextFile(`${ROOT}deno.jsonc`)) as { tasks?: object }
  const tasks = Object.keys(config.tasks ?? {})
  if (!tasks.length) throw new Error(`deno.jsonc has no tasks`)
  return tasks
}

/** The backticked names in the first column of the table under "## Tasks". */
async function tableTasks(): Promise<string[]> {
  const text = await Deno.readTextFile(`${ROOT}docs/development.md`)
  const section = text.split(/^## /m).find((part) => part.startsWith(`Tasks\n`)) ?? ``
  const tasks = [...section.matchAll(/^\|([^|]*)\|/gm)].flatMap(([, cell]) =>
    [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1])
  )
  if (!tasks.length) throw new Error(`docs/development.md has no task table under "## Tasks"`)
  return tasks
}

Deno.test(`tasks doc: the table has a row for every root task`, async () => {
  const table = new Set(await tableTasks())
  const missing = (await rootTasks()).filter((task) => !table.has(task))
  expect(
    missing,
    `Every task in deno.jsonc needs a row in the table under "## Tasks" of docs/development.md (tests/tasks-doc.test.ts); name each task below in the first column.`,
  ).toEqual([])
})

Deno.test(`tasks doc: every task the table names exists`, async () => {
  const tasks = new Set(await rootTasks())
  const unknown = (await tableTasks()).filter((task) => !tasks.has(task))
  expect(
    unknown,
    `Every name in the first column of the table under "## Tasks" of docs/development.md must be a task in deno.jsonc (tests/tasks-doc.test.ts); fix or remove each one below.`,
  ).toEqual([])
})
