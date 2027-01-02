/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  integrationArgs,
  integrationRelatedFlags,
  READS,
  RUNS_ALL,
  splitArgs,
} from "./test-integration.ts"
import { READERS, runsAll } from "./test-readers.ts"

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

/** The flags a pull request that changes `path` gives the integration tests. */
const flagsFor = async (path: string) =>
  (await integrationRelatedFlags(
    false,
    (name) => name === `CI_PIPELINE_EVENT` ? `pull_request` : `main`,
    () => Promise.resolve(`M\0${path}\0`),
  )).flags

Deno.test("runs every integration test when the database's structure changes", async () => {
  const migration = `libs/server/db/migrations/2027_01_01_180000_probe.sql`
  expect(runsAll(migration)).toBe(false)
  for (const path of [migration, `libs/server/db/schema.sql`]) {
    const result = await integrationRelatedFlags(
      false,
      (name) => name === `CI_PIPELINE_EVENT` ? `pull_request` : `main`,
      () => Promise.resolve(`M\0apps/spa/src/views/notes.tsx\0A\0${path}\0`),
    )
    expect(result.flags).toEqual([])
    expect(result.note).toContain(path)
  }
})

Deno.test("runs the integration tests that read the blog posts when one changes", async () => {
  expect(await flagsFor(`libs/server/blog/seed-posts/x.md`))
    .toContain(`--related=tests/integration/demo-seed.integration.test.ts`)
})

Deno.test("every path the integration tests read runs them all or has a list of readers", () => {
  const unlisted = READS.filter((path) =>
    !RUNS_ALL.includes(path) &&
    !READERS.some(({ pattern, integration }) => integration?.length && pattern.test(`${path}/x.md`))
  )
  expect(unlisted).toEqual([])
})
