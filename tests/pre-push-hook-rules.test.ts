/// <reference lib="deno.ns" />
/**
 * Tests for what `.githooks/pre-push` runs beyond the changed files: the full check for the paths
 * `infra/scripts/test.ts` says run every test, and the scoped check's `rules` part, the tests
 * directly under `tests/` but a few slow ones.
 */
import { expect } from "@std/expect"
import {
  call,
  commitFiles,
  FORMAT_CHECK,
  FULL_CHECK,
  onMain,
  pushFiles,
  SCOPED_CHECK,
  testRun,
  typeCheck,
  withRepo,
} from "./pre-push-hook-fixture.ts"

/** The `rules` part's run of the test files `files`. */
const rulesRun = (...files: string[]) => call(`test --no-check ${files.join(` `)}`)

/** The hook's line naming the path that made it run the full check. */
const because = (path: string) => `pre-push: ${path} changed, so the full check runs.`

for (
  const path of [
    `libs/server/db/schema.sql`,
    `package.json`,
    `infra/scripts/test.ts`,
    `e2e/fixtures/a.ts`,
  ]
) {
  Deno.test(`a change to ${path} runs the full check`, () =>
    withRepo(async (repo) => {
      const push = await pushFiles(repo, [path])
      expect(push.output).toContain(because(path))
      expect(await repo.calls()).toEqual(FULL_CHECK)
    }))
}

Deno.test(`a migration edit does not trigger the full check`, () =>
  withRepo(async (repo) => {
    const path = `libs/server/db/migrations/2027_01_01_180000_probe.sql`
    const push = await pushFiles(repo, [path])
    expect(push.output).not.toContain(because(path))
    expect(await repo.calls()).not.toEqual(FULL_CHECK)
  }))

Deno.test(`a deleted file in RUN_ALL runs the full check`, () =>
  withRepo(async (repo) => {
    const path = `libs/server/db/schema.sql`
    await onMain(repo, [path])
    await repo.git([`switch`, `-qc`, `feature`])
    await repo.git([`rm`, `-q`, path])
    await repo.git([`commit`, `-qm`, `delete`])
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.output).toContain(because(path))
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`one pushed branch with a RUN_ALL file runs the full check for the whole push`, () =>
  withRepo(async (repo) => {
    const path = `libs/server/db/schema.sql`
    await repo.git([`switch`, `-qc`, `data`])
    await commitFiles(repo, [path])
    await repo.git([`switch`, `-qc`, `code`, `main`])
    await commitFiles(repo, [`src/x.ts`])
    const push = await repo.git([`push`, `origin`, `code`, `data`], 0)
    expect(push.output).toContain(because(path))
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a runner that cannot answer runs the full check`, () =>
  withRepo(async (repo) => {
    repo.failRunner()
    const push = await pushFiles(repo, [`src/x.ts`])
    expect(push.output).toContain(
      `pre-push: infra/scripts/test.ts could not name the paths that run every test, ` +
        `so the full check runs.`,
    )
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a scoped push also runs the tests under tests/, last and without a type check`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/a.test.ts`, `tests/b.test.ts`, `src/y.ts`, `src/y.test.ts`])
    const push = await pushFiles(repo, [`src/y.ts`])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`src/y.ts`),
      testRun(`src/y.test.ts`),
      rulesRun(`tests/a.test.ts`, `tests/b.test.ts`),
    ])
  }))

Deno.test(`the slow script tests and the tests in folders of tests/ are not rules`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [
      `tests/a.test.ts`,
      `tests/db-reset-main.test.ts`,
      `tests/e2e-local-install.test.ts`,
      `tests/pre-push-hook.test.ts`,
      `tests/pre-push-hook-types.test.ts`,
      `tests/files/c.test.ts`,
      `tests/integration/d.test.ts`,
    ])
    await pushFiles(repo, [`src/x.ts`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`src/x.ts`),
      rulesRun(`tests/a.test.ts`),
    ])
  }))

Deno.test(`a changed test under tests/ runs once, as a changed test`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/a.test.ts`, `tests/b.test.ts`])
    await pushFiles(repo, [`tests/a.test.ts`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`tests/a.test.ts`),
      testRun(`tests/a.test.ts`),
      rulesRun(`tests/b.test.ts`),
    ])
  }))

Deno.test(`a red rules part refuses the push and names the failed test`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/a.test.ts`])
    const at = `./tests/a.test.ts:10:6`
    repo.red(
      `test`,
      [
        `./tests/a.test.ts => passing ... ok (1ms)`,
        `Error: boom`,
        `./tests/a.test.ts => too long ... FAILED (5ms)`,
        `too long => ${at}`,
      ].join(`\n`),
    )
    const push = await pushFiles(repo, [`src/x.ts`])
    expect(push.code).not.toBe(0)
    const refusal = push.output.slice(push.output.indexOf(`Push refused`))
    expect(refusal).toContain(`Push refused: check is red in: rules.`)
    expect(refusal).toContain(`too long => ${at}`)
    expect(refusal).not.toContain(`Error: boom`)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`an internal Markdown push asks the runner nothing and runs no rules`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/a.test.ts`])
    await pushFiles(repo, [`docs/x.md`])
    expect(await repo.runnerCalls()).toEqual([])
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
  }))

for (const path of [`docs/nested/new.md`, `src/changed.ts`, `deno.lock`]) {
  Deno.test(`a failed early check stops the push of ${path} before any other check`, () =>
    withRepo(async (repo) => {
      repo.red(`early-guards`, `docs/nested/new.md:2`)
      const push = await pushFiles(repo, [path])
      expect(push.code).not.toBe(0)
      expect(push.output).toContain(`docs/nested/new.md:2`)
      expect(await repo.installs()).toEqual([])
      expect(await repo.calls()).toEqual([])
    }))
}

Deno.test(`a previous full pass cannot hide an early failure after a fetch`, () =>
  withRepo(async (repo) => {
    expect((await pushFiles(repo, [`deno.lock`])).code).toBe(0)
    await repo.git([`update-ref`, `refs/remotes/origin/main`, `HEAD`])
    repo.red(`early-guards`, `sorts before`)
    const push = await repo.git([`push`, `origin`, `HEAD:again`], 0)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`sorts before`)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`the real early check refuses a legacy migration name and a long guide line`, () =>
  withRepo(async (repo) => {
    for (const name of [`early-guards.ts`, `git-at.ts`]) {
      const path = `infra/scripts/${name}`
      await Deno.copyFile(new URL(`../${path}`, import.meta.url), `${repo.work}/${path}`)
    }
    const migrations = `libs/server/db/migrations`
    await onMain(repo, [`${migrations}/2026_10_28_0001_latest.sql`])
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`${migrations}/2026_10_27_0001_new.sql`, `docs/sub/guide.md`])
    await Deno.writeTextFile(`${repo.work}/docs/sub/guide.md`, `# Title\n${"a ".repeat(50)}b`)
    const push = await repo.git([`push`, `origin`, `feature`])
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(
      `2026_10_27_0001_new.sql is not named YYYY_MM_DD_HHMMSS_words_in_snake_case.sql or .no_transaction.sql.`,
    )
    expect(push.output).toContain(`docs/sub/guide.md:2`)
    expect(await repo.installs()).toEqual([])
  }))
