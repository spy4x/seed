/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { integrationArgs, integrationRelatedFlags, READS, splitArgs } from "./test-integration.ts"
import { runsAll } from "./test.ts"

const BASE = [
  `test`,
  `--no-prompt`,
  `-E`,
  `-N`,
  `--allow-run=deno`,
  `--allow-write=/tmp`,
  `-R=./libs/server/db/migrations,./libs/server/db/schema.sql,./libs/server/blog/seed-posts`,
]
const FILE = `tests/integration/notes.integration.test.ts`
const RELATED = [`--related=libs/server/notes.ts`]

Deno.test("runs the whole integration folder when given no arguments", () => {
  expect(integrationArgs([])).toEqual([...BASE, `tests/integration`])
})

Deno.test("runs only the path it is given", () => {
  expect(integrationArgs([FILE])).toEqual([...BASE, FILE])
})

Deno.test("passes a flag alone to deno test and still runs the whole folder", () => {
  expect(integrationArgs([`--parallel`])).toEqual([...BASE, `--parallel`, `tests/integration`])
})

Deno.test("passes a flag through and runs only the path given with it", () => {
  expect(integrationArgs([FILE, `--filter=x`])).toEqual([...BASE, `--filter=x`, FILE])
})

Deno.test("keeps a flag's value given as the next argument with the flag, not as a path", () => {
  expect(integrationArgs([FILE, `--filter`, `some test name`])).toEqual([
    ...BASE,
    `--filter`,
    `some test name`,
    FILE,
  ])
  expect(integrationArgs([FILE, `--filter=some test name`])).toEqual([
    ...BASE,
    `--filter=some test name`,
    FILE,
  ])
  // A path after the flag and its value is still a path.
  expect(integrationArgs([`--filter`, `x`, FILE])).toEqual([...BASE, `--filter`, `x`, FILE])
  // A filter alone still runs the whole folder.
  expect(integrationArgs([`--filter`, `x`]))
    .toEqual([...BASE, `--filter`, `x`, `tests/integration`])
  // Deno reads the argument after `--ignore` as a path, and so does the task.
  expect(integrationArgs([`--ignore`, FILE])).toEqual([...BASE, `--ignore`, FILE])
  // Deno reads the argument after `--lock` as the lockfile, and so does the task.
  expect(integrationArgs([`--lock`, `x.lock`]))
    .toEqual([...BASE, `--lock`, `x.lock`, `tests/integration`])
})

Deno.test("limits the folder to the files a change reaches, never a path it is given", () => {
  expect(integrationArgs([], RELATED)).toEqual([...BASE, ...RELATED, `tests/integration`])
  expect(integrationArgs([FILE], RELATED)).toEqual([...BASE, FILE])
})

Deno.test("consumes --changed only as a task flag and respects explicit integration paths", () => {
  expect(splitArgs([`--changed`]).changed).toBe(true)
  expect(integrationArgs([`--changed`], RELATED)).toEqual([
    ...BASE,
    ...RELATED,
    `tests/integration`,
  ])
  expect(integrationArgs([`--changed`, FILE], RELATED)).toEqual([...BASE, FILE])
  expect(integrationArgs([`--filter`, `--changed`])).toEqual([
    ...BASE,
    `--filter`,
    `--changed`,
    `tests/integration`,
  ])
})

Deno.test("runs every integration test when a file they read from disk changes", async () => {
  for (const path of READS) expect(runsAll(path, READS)).toBe(true)
  const migration = `libs/server/db/migrations/2027_01_01_180000_probe.sql`
  expect(runsAll(migration)).toBe(false)
  const env: Record<string, string> = {
    CI_PIPELINE_EVENT: `pull_request`,
    CI_COMMIT_TARGET_BRANCH: `main`,
  }
  const result = await integrationRelatedFlags(
    false,
    (name) => env[name],
    () => Promise.resolve(`M\0apps/spa/src/views/notes.tsx\0A\0${migration}\0`),
  )
  expect(result.flags).toEqual([])
  expect(result.note).toContain(migration)
})
