/// <reference lib="deno.ns" />
/**
 * Tests for `.githooks/pre-push` across its three modes (format, scoped and full), its refusal
 * output, install retries, heavy.sh slot handling, linked worktrees and passed-tree markers.
 */
import { expect } from "@std/expect"
import {
  call,
  change,
  commitFiles,
  FORMAT_CHECK,
  FROZEN_INSTALL,
  FULL_CHECK,
  HOST_DENO,
  onMain,
  PARTS,
  pushFiles,
  pushSameTree,
  type Repo,
  SCOPED_CHECK,
  testRun,
  typeCheck,
  withRepo,
} from "./pre-push-hook-fixture.ts"

Deno.test(`a red check refuses the push and the branch never reaches the remote`, () =>
  withRepo(async (repo) => {
    await change(repo)
    const push = await repo.git([`push`, `origin`, `feature`], 1)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: check is red in: ${PARTS.join(` `)}.`)
    expect(await repo.calls()).toEqual(FULL_CHECK)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`no free heavy.sh slot refuses the push without naming a part red`, () =>
  withRepo(async (repo) => {
    await change(repo)
    repo.limiterExits(75)
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: no heavy.sh slot came free`)
    expect(push.output).not.toContain(`red in:`)
    expect(push.output).not.toMatch(/^sed:/m)
    expect(push.output).not.toContain(`can't read`)
    expect(await repo.calls()).toEqual([])
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`parts that leave no exit code are counted red, as when the limiter ran nothing`, () =>
  withRepo(async (repo) => {
    await change(repo)
    repo.limiterExits(0)
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: check is red in: ${PARTS.join(` `)}.`)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a failed unit test is named in the refusal, past passing tests that log errors`, () =>
  withRepo(async (repo) => {
    await change(repo)
    const name = `i18n: every English key is named somewhere in the code`
    const at = `./tests/i18n.test.ts:10:6`
    const passing = Array.from({ length: 1000 }, (_, i) => [
      `./tests/a.test.ts => test ${i} ... \x1b[32mok\x1b[0m \x1b[90m(1ms)\x1b[0m`,
      ...(i % 10 ? [] : [`Error: boom ${i}`, `    at file:///w/tests/a.test.ts:${i}:1`]),
    ]).flat()
    const failure = [
      `./tests/i18n.test.ts => ${name} ... \x1b[31mFAILED\x1b[0m \x1b[90m(5ms)\x1b[0m`,
      ` \x1b[1m\x1b[41mERRORS\x1b[0m `,
      `${name} => ${at}`,
      `\x1b[31merror\x1b[0m: AssertionError: a key is never named`,
      ...Array.from({ length: 30 }, (_, i) => `    at file:///w/tests/i18n.test.ts:${i}:3`),
      ` \x1b[1m\x1b[41mFAILURES\x1b[0m `,
      `${name} => ${at}`,
      `\x1b[31mFAILED\x1b[0m | 1000 passed | 1 failed (9s)`,
      `\x1b[31merror\x1b[0m: Test failed`,
      `Failed: deno test --parallel tests/i18n.test.ts`,
      `test: FAILED | 1000 passed (0 steps) | 1 failed | 1 of 38 groups failed | 183s`,
    ]
    repo.red(`test:runtime`, [...passing, ...failure].join(`\n`))
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).not.toBe(0)
    const refusal = push.output.slice(push.output.indexOf(`Push refused`))
    expect(refusal).toContain(`Push refused: check is red in: test:runtime.`)
    expect(refusal).toContain(`${name} ... FAILED`)
    expect(refusal).toContain(`${name} => ${at}`)
    expect(refusal).toContain(`Failed: deno test --parallel tests/i18n.test.ts`)
    expect(refusal).not.toMatch(/=> test \d/)
    expect(refusal).not.toContain(`Error: boom`)
    expect(refusal).not.toContain(`\x1b`)
    expect(await repo.calls()).toEqual(FULL_CHECK)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

for (
  const [task, output, shown] of [
    // On stderr, as deno lint prints it.
    [`lint:check`, `error[no-unused-vars]: \`x\` is never used\n  --> /w/a.ts:1:7`, `/w/a.ts:1:7`],
    [`fmt:check`, `from /w/a.ts:\n1 | -a\nerror: Found 1 not formatted file`, `not formatted`],
    [`ts:check`, `TS2322 [ERROR]: Type mismatch\n    at /w/a.ts:2:3`, `/w/a.ts:2:3`],
    // When output matches no failure pattern, the refusal falls back to its last lines.
    [
      `test:runtime`,
      `No test group covers foo.test.ts; the groups are in infra/scripts/test.ts.`,
      `foo.test.ts`,
    ],
  ]
) {
  Deno.test(`a red ${task} alone is named after the refusal with what it printed (${shown})`, () =>
    withRepo(async (repo) => {
      await change(repo)
      repo.red(task, output)
      const push = await repo.git([`push`, `origin`, `feature`], 0)
      expect(push.code).not.toBe(0)
      const refusal = push.output.slice(push.output.indexOf(`Push refused`))
      expect(refusal).toContain(`Push refused: check is red in: ${task}.`)
      expect(refusal).toContain(shown)
      expect(await repo.remoteSha(`feature`)).toBe(``)
    }))
}

Deno.test(`a stale deno.lock refuses the push before the check runs`, () =>
  withRepo(async (repo) => {
    await change(repo)
    repo.staleLock()
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: deno install --frozen failed`)
    expect(push.output).toContain(`network or a stale deno.lock`)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL, FROZEN_INSTALL, FROZEN_INSTALL])
    expect(await repo.sleeps()).toEqual([`10`, `30`])
    expect(await repo.calls()).toEqual([])
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a frozen install that fails once and then succeeds lets the push go on, as CI does`, () =>
  withRepo(async (repo) => {
    await change(repo)
    repo.failInstall(1)
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL, FROZEN_INSTALL])
    expect(await repo.sleeps()).toEqual([`10`])
    expect(await repo.calls()).toEqual(FULL_CHECK)
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
  }))

Deno.test(`a frozen install that fails twice is tried a third time after 30 more seconds`, () =>
  withRepo(async (repo) => {
    await change(repo)
    repo.failInstall(2)
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL, FROZEN_INSTALL, FROZEN_INSTALL])
    expect(await repo.sleeps()).toEqual([`10`, `30`])
  }))

Deno.test({
  name: `a stalled install is killed at its five-minute deadline and tried again`,
  // It kills the install with the real `timeout`, which a host such as macOS lacks.
  ignore: Deno.build.os !== `linux`,
  fn: () =>
    withRepo(async (repo) => {
      await change(repo)
      repo.stallInstall(1)
      const push = await repo.git([`push`, `origin`, `feature`], 0)
      expect(await repo.installs()).toEqual([FROZEN_INSTALL, FROZEN_INSTALL])
      // `--foreground` keeps the install in the push's process group, so Ctrl-C reaches it.
      expect(await repo.limits()).toEqual([`--foreground 300`, `--foreground 300`])
      expect(await repo.sleeps()).toEqual([`10`])
      expect(push.code).toBe(0)
    }),
})

Deno.test(`on a host without timeout the push installs with no deadline and goes through`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`compose.yml`])
    await repo.withoutTimeout()
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.output).not.toContain(`not found`)
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL])
    expect(await repo.limits()).toEqual([])
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
  }))

Deno.test(`the full check installs with a frozen lockfile first, as CI does`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL])
    expect(await repo.sleeps()).toEqual([])
  }))

Deno.test(`a docs-only push runs no install, even with a stale deno.lock`, () =>
  withRepo(async (repo) => {
    repo.staleLock()
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([])
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
  }))

Deno.test(`a green check lets the push through`, () =>
  withRepo(async (repo) => {
    await change(repo)
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.code).toBe(0)
    expect(push.output).not.toContain(`Push refused`)
    expect(await repo.calls()).toEqual(FULL_CHECK)
    expect(await repo.remoteSha(`feature`)).toBe(
      (await repo.git([`rev-parse`, `HEAD`])).output.trim(),
    )
  }))

Deno.test(`the full check's parts all run in one heavy.sh slot`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 0)
    expect(await repo.slots()).toBe(1)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`the check runs in CI's locale, en_US.UTF-8`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

// Git sets GIT_DIR for a hook run from a linked worktree, the way agents push. Left set, a test
// that runs git in a temp repository of its own rewrites this worktree's index instead.
Deno.test(`a push from a linked worktree runs the check without git's GIT_DIR`, () =>
  withRepo(async (repo) => {
    const linked = `${repo.work}-linked`
    await repo.git([`worktree`, `add`, `-q`, `-b`, `feature`, linked])
    await Deno.writeTextFile(`${linked}/a.txt`, `two\n`)
    await repo.git([`commit`, `-qam`, `two`], 0, linked)
    const push = await repo.git([`push`, `origin`, `feature`], 0, linked)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(SCOPED_CHECK)
  }))

/** Asserts the check's `git init` left the pushing repository a work tree with a clean index. */
async function expectIntact(repo: Repo, cwd: string) {
  expect((await repo.git([`-C`, cwd, `config`, `core.bare`])).output.trim()).toBe(`false`)
  expect((await repo.git([`-C`, cwd, `status`, `--porcelain`])).output).toBe(``)
}

Deno.test(`the check's git init leaves the main checkout alone when pushing from a worktree`, () =>
  withRepo(async (repo) => {
    const tree = `${repo.work}-tree`
    await repo.git([`worktree`, `add`, `-q`, `-b`, `feature`, tree])
    await Deno.writeTextFile(`${tree}/a.txt`, `two\n`)
    await repo.git([`-C`, tree, `commit`, `-qam`, `two`])
    const push = await repo.git([`-C`, tree, `push`, `origin`, `feature`], 0)
    expect(push.code).toBe(0)
    await expectIntact(repo, repo.work)
    await expectIntact(repo, tree)
  }))

Deno.test(`deleting a branch skips the check`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 0)
    const push = await repo.git([`push`, `origin`, `--delete`, `feature`], 1)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a branch with no change against origin/main skips the check`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `claim`])
    await repo.git([`commit`, `-q`, `--allow-empty`, `-m`, `claim`])
    const push = await repo.git([`push`, `origin`, `claim`], 1)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([])
  }))

Deno.test(`without origin/main the check runs, even for a branch with no change`, () =>
  withRepo(async (repo) => {
    await repo.git([`update-ref`, `-d`, `refs/remotes/origin/main`])
    await repo.git([`switch`, `-qc`, `claim`])
    await repo.git([`commit`, `-q`, `--allow-empty`, `-m`, `claim`])
    const push = await repo.git([`push`, `origin`, `claim`], 1)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`root Markdown alone runs the format check and lets the push through`, () =>
  withRepo(async (repo) => {
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
  }))

Deno.test(`Markdown in docs, any README and i18n's own folder runs only the format check`, () =>
  withRepo(async (repo) => {
    const push = await pushFiles(repo, [
      `docs/a/b.md`,
      `apps/x/README.md`,
      `i18n/TRANSLATING.md`,
      `i18n/deep/README.md`,
    ])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
  }))

Deno.test(`a red format check refuses the push and the branch never reaches the remote`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`NOTES.md`])
    const push = await repo.git([`push`, `origin`, `feature`], 1)
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: format check is red. Run \`deno task fmt:fix\``)
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a blog post runs the scoped check, because tests parse it`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`libs/server/blog/seed-posts/x.md`])
    expect(await repo.calls()).toEqual(SCOPED_CHECK)
  }))

Deno.test(`Markdown deeper inside i18n runs the scoped check`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`i18n/deep/x.md`])
    expect(await repo.calls()).toEqual(SCOPED_CHECK)
  }))

Deno.test(`a YAML file runs the scoped check, with no type check or test for it`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`.woodpecker/ci.yml`])
    expect(await repo.calls()).toEqual(SCOPED_CHECK)
  }))

Deno.test(`Markdown together with a code file runs the scoped check`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`NOTES.md`, `code.ts`])
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, typeCheck(`code.ts`)])
  }))

Deno.test(`renaming a code file to Markdown runs the scoped check`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `feature`])
    await repo.git([`mv`, `a.txt`, `a.md`])
    await repo.git([`commit`, `-qm`, `rename`])
    await repo.git([`push`, `origin`, `feature`], 0)
    expect(await repo.calls()).toEqual(SCOPED_CHECK)
  }))

Deno.test(`a changed source file runs the scoped check: whole-repo parts, its type check, its test`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`lib/a.ts`, `lib/a.test.ts`])
    const push = await pushFiles(repo, [`lib/a.ts`])
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`lib/a.ts`),
      testRun(`lib/a.test.ts`),
    ])
    expect(await repo.slots()).toBe(0)
  }))

Deno.test(`a green scoped check lets the push through, names FULL_CHECK=1, records no tree`, () =>
  withRepo(async (repo) => {
    const push = await pushFiles(repo, [`code.ts`])
    expect(push.code).toBe(0)
    expect(push.output).toContain(
      `CI runs the rest. \`FULL_CHECK=1 git push\` runs the full check.`,
    )
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
    const again = await pushSameTree(repo)
    expect(again.code).not.toBe(0)
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`code.ts`),
      ...SCOPED_CHECK,
      typeCheck(`code.ts`),
    ])
  }))

Deno.test(`a changed source file without a test file next to it runs no test part`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`lib/b.ts`, `lib/a.test.ts`])
    await pushFiles(repo, [`lib/b.ts`])
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, typeCheck(`lib/b.ts`)])
  }))

Deno.test(`a changed test file runs once, even when its source changed too`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`lib/a.ts`, `lib/a.test.ts`, `lib/c.test.ts`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`lib/a.test.ts`, `lib/a.ts`, `lib/c.test.ts`),
      testRun(`lib/a.test.ts`, `lib/c.test.ts`),
    ])
  }))

Deno.test(`a deleted source file runs its test file and is not type-checked`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`lib/a.ts`, `lib/a.test.ts`])
    await repo.git([`switch`, `-qc`, `feature`])
    await repo.git([`rm`, `-q`, `lib/a.ts`])
    await repo.git([`commit`, `-qm`, `delete`])
    await repo.git([`push`, `origin`, `feature`], 0)
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, testRun(`lib/a.test.ts`)])
  }))

Deno.test(`a changed .tsx source file runs the .test.tsx file next to it`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`ui/view.tsx`, `ui/view.test.tsx`])
    await pushFiles(repo, [`ui/view.tsx`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`ui/view.tsx`),
      testRun(`ui/view.test.tsx`),
    ])
  }))

// MPA dynamic routes use brackets like `[code].ts`; shell globbing would expand them to `c.ts`.
Deno.test(`bracketed route paths are passed literally without glob expansion`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`apps/mpa/routes/s/c.ts`, `apps/mpa/routes/s/[code].ts`])
    await pushFiles(repo, [`apps/mpa/routes/s/[code].ts`])
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, typeCheck(`apps/mpa/routes/s/[code].ts`)])
  }))

// `deno task test` refuses them: their own tasks run them, against services or ffmpeg.
Deno.test(`integration, file-store and video-cut-flow test files are type-checked but not run`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [
      `infra/scripts/video-cut-flow.test.ts`,
      `tests/files/a.test.ts`,
      `tests/integration/b.integration.test.ts`,
    ])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(
        `infra/scripts/video-cut-flow.test.ts`,
        `tests/files/a.test.ts`,
        `tests/integration/b.integration.test.ts`,
      ),
    ])
  }))

for (const file of [`deno.lock`, `deno.jsonc`, `apps/api/deno.json`]) {
  Deno.test(`a change to ${file} runs the full check`, () =>
    withRepo(async (repo) => {
      await pushFiles(repo, [file])
      expect(await repo.calls()).toEqual(FULL_CHECK)
    }))
}

Deno.test(`a path git quotes runs the full check`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`café.ts`])
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`FULL_CHECK=1 turns a one-file change into the full check and records its tree`, () =>
  withRepo(async (repo) => {
    repo.fullCheck()
    const push = await pushFiles(repo, [`code.ts`])
    expect(push.code).toBe(0)
    expect(await repo.slots()).toBe(1)
    const again = await pushSameTree(repo)
    expect(again.code).toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

// One flag for "run everything", whatever the push changes.
Deno.test(`FULL_CHECK=1 turns a docs-only push into the full check`, () =>
  withRepo(async (repo) => {
    repo.fullCheck()
    await pushFiles(repo, [`NOTES.md`])
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a red test in the scoped check refuses the push and names the test last`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`lib/a.ts`, `lib/a.test.ts`])
    const name = `a sums two numbers`
    repo.red(
      `test`,
      [
        `./lib/a.test.ts => ${name} ... FAILED (2ms)`,
        `${name} => ./lib/a.test.ts:3:6`,
        `FAILED | 0 passed | 1 failed (1s)`,
      ].join(`\n`),
    )
    const push = await pushFiles(repo, [`lib/a.ts`])
    expect(push.code).not.toBe(0)
    const refusal = push.output.slice(push.output.indexOf(`Push refused`))
    expect(refusal).toContain(`Push refused: check is red in: test.`)
    expect(refusal.trim().split(`\n`).slice(-3).join(`\n`)).toContain(`${name} => ./lib/a.test.ts`)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a red type check in the scoped check refuses the push and names the error`, () =>
  withRepo(async (repo) => {
    repo.red(`check`, `TS2322 [ERROR]: Type mismatch\n    at /w/lib/b.ts:2:3`)
    const push = await pushFiles(repo, [`lib/b.ts`])
    expect(push.code).not.toBe(0)
    const refusal = push.output.slice(push.output.indexOf(`Push refused`))
    expect(refusal).toContain(`Push refused: check is red in: ts:check.`)
    expect(refusal).toContain(`/w/lib/b.ts:2:3`)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a branch with no history shared with origin/main runs the full check`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-q`, `--orphan`, `lonely`])
    await commitFiles(repo, [`NOTES.md`])
    await repo.git([`push`, `origin`, `lonely`], 0)
    // Its tree has no infra/scripts/heavy.sh, so the parts run without a slot.
    expect(await repo.calls()).toEqual(PARTS.map((task) => call(task)))
    expect(await repo.slots()).toBe(0)
  }))

// Three refs, so the code ref is neither the first nor the last the hook reads.
Deno.test(`a push of docs and code refs runs the scoped check once`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `a-docs`])
    await commitFiles(repo, [`NOTES.md`])
    await repo.git([`branch`, `c-docs`])
    await repo.git([`switch`, `-qc`, `b-code`, `main`])
    await commitFiles(repo, [`code.ts`])
    const push = await repo.git([`push`, `origin`, `a-docs`, `b-code`, `c-docs`], 0)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, typeCheck(`code.ts`)])
  }))

// The full check outranks the scoped one, whichever ref comes first.
Deno.test(`a push of code and lockfile refs runs the full check once`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `a-code`])
    await commitFiles(repo, [`code.ts`])
    await repo.git([`switch`, `-qc`, `b-lock`, `main`])
    await commitFiles(repo, [`deno.lock`])
    await repo.git([`switch`, `-qc`, `c-code`, `a-code`])
    const push = await repo.git([`push`, `origin`, `a-code`, `b-lock`, `c-code`], 0)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a tree that passed the full check runs nothing when pushed on another branch`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`deno.lock`])
    const push = await pushSameTree(repo)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a tree that passed in a linked worktree runs nothing from the main checkout`, () =>
  withRepo(async (repo) => {
    const linked = `${repo.work}-linked`
    await repo.git([`worktree`, `add`, `-q`, `-b`, `feature`, linked])
    await Deno.writeTextFile(`${linked}/deno.lock`, `two\n`)
    await repo.git([`add`, `deno.lock`], 0, linked)
    await repo.git([`commit`, `-qm`, `two`], 0, linked)
    await repo.git([`push`, `origin`, `feature`], 0, linked)
    await repo.git([`branch`, `again`, `feature`])
    const push = await repo.git([`push`, `origin`, `again`], 1)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a red full check records nothing, so the next push of that tree checks again`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 1)
    const push = await repo.git([`push`, `origin`, `feature`], 1)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`a modified tracked file records nothing`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await Deno.writeTextFile(`${repo.work}/a.txt`, `uncommitted\n`)
    await repo.git([`push`, `origin`, `feature`], 0)
    const push = await pushSameTree(repo)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`an untracked file records nothing`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await Deno.writeTextFile(`${repo.work}/untracked.ts`, `export {}\n`)
    await repo.git([`push`, `origin`, `feature`], 0)
    const push = await pushSameTree(repo)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`an untracked file hidden by status.showUntrackedFiles records nothing`, () =>
  withRepo(async (repo) => {
    await repo.git([`config`, `status.showUntrackedFiles`, `no`])
    await change(repo)
    await Deno.writeTextFile(`${repo.work}/untracked.ts`, `export {}\n`)
    await repo.git([`push`, `origin`, `feature`], 0)
    const push = await pushSameTree(repo)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`a file edited while the check runs records nothing`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`push`, `origin`, `feature`], 0, repo.work, `${repo.work}/a.txt`)
    await repo.git([`checkout`, `-q`, `--`, `a.txt`])
    const push = await pushSameTree(repo)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`a green format check records nothing, so the same tree is format-checked again`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`NOTES.md`])
    const push = await pushSameTree(repo)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([FORMAT_CHECK, FORMAT_CHECK])
  }))

// The hook checks the working tree, so a green run says nothing about another branch's commit.
Deno.test(`pushing a branch that is not checked out records only the checked-out tree`, () =>
  withRepo(async (repo) => {
    await change(repo)
    await repo.git([`switch`, `-q`, `main`])
    await repo.git([`push`, `origin`, `feature`], 0)
    await repo.git([`branch`, `again`, `feature`])
    const push = await repo.git([`push`, `origin`, `again`], 1)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`a pushed blob, which has no tree, still runs the full check`, () =>
  withRepo(async (repo) => {
    await pushFiles(repo, [`deno.lock`])
    const blob = (await repo.git([`rev-parse`, `HEAD:a.txt`])).output.trim()
    const push = await repo.git([`push`, `origin`, `${blob}:refs/tags/blob`], 1)
    expect(push.code).not.toBe(0)
    expect(await repo.calls()).toEqual([...FULL_CHECK, ...FULL_CHECK])
  }))

Deno.test(`a green full check deletes markers older than 14 days and keeps newer ones`, () =>
  withRepo(async (repo) => {
    const dir = `${repo.work}/.git/pre-push-passed`
    await Deno.mkdir(dir)
    await Deno.writeTextFile(`${dir}/old`, ``)
    await Deno.writeTextFile(`${dir}/just-over`, ``)
    await Deno.writeTextFile(`${dir}/recent`, ``)
    const day = 24 * 60 * 60
    const now = Math.floor(Date.now() / 1000)
    await Deno.utime(`${dir}/old`, now - 16 * day, now - 16 * day)
    await Deno.utime(`${dir}/just-over`, now - 14.5 * day, now - 14.5 * day)
    await Deno.utime(`${dir}/recent`, now - 13.5 * day, now - 13.5 * day)
    await pushFiles(repo, [`deno.lock`])
    const left = await Array.fromAsync(Deno.readDir(dir), (entry) => entry.name)
    expect(left).toContain(`recent`)
    expect(left).not.toContain(`old`)
    expect(left).not.toContain(`just-over`)
    expect(left).toHaveLength(2)
  }))

Deno.test(`a marker that cannot be written never refuses the push`, () =>
  withRepo(async (repo) => {
    await Deno.writeTextFile(`${repo.work}/.git/pre-push-passed`, `a file, not a folder\n`)
    const push = await pushFiles(repo, [`deno.lock`])
    expect(push.code).toBe(0)
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
  }))

/**
 * Commits `infra/envs/.env.example` on main, holding `DENO_VERSION=<version>` among other lines
 * when a version is given, and makes that commit origin/main.
 */
async function pinDeno(repo: Repo, version?: string) {
  const pin = version ? `DENO_VERSION=${version}\n` : ``
  await Deno.mkdir(`${repo.work}/infra/envs`, { recursive: true })
  await Deno.writeTextFile(`${repo.work}/infra/envs/.env.example`, `A=1\n${pin}B=2\n`)
  await repo.git([`add`, `.`])
  await repo.git([`commit`, `-qm`, `pin`])
  await repo.git([`update-ref`, `refs/remotes/origin/main`, `HEAD`])
}

/** The fake deno's `upgrade` calls, one line each. */
const upgrades = async (repo: Repo) =>
  (await repo.calls()).filter((line) => line.startsWith(`upgrade`))

/** `calls` as the fake logs them when the pinned 2.9.7 makes them. */
const onPinned = (calls: string[]) => calls.map((line) => `pinned 2.9.7: ${line}`)

const HOST_LINE = `pre-push: the check runs on Deno ${HOST_DENO}.`
const PINNED_LINE = `pre-push: the check runs on Deno 2.9.7` +
  ` (the repository pins 2.9.7 (DENO_VERSION), this host has ${HOST_DENO}).`

Deno.test(`a host Deno equal to DENO_VERSION downloads nothing and is named`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, HOST_DENO)
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
    expect(push.output).toContain(HOST_LINE)
  }))

for (const [repository, example] of [[`no .env.example`, false], [`no DENO_VERSION`, true]]) {
  Deno.test(`a repository with ${repository} runs the check on the host Deno and names it`, () =>
    withRepo(async (repo) => {
      if (example) await pinDeno(repo)
      const push = await pushFiles(repo, [`NOTES.md`])
      expect(push.code).toBe(0)
      expect(await repo.calls()).toEqual([FORMAT_CHECK])
      expect(push.output).toContain(HOST_LINE)
    }))
}

Deno.test(`a DENO_VERSION that is not a version never becomes a path`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `../2.9.7`)
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([FORMAT_CHECK])
    expect(push.output).toContain(HOST_LINE)
  }))

Deno.test(`a host Deno other than DENO_VERSION downloads the pinned one and checks on it`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    const [upgrade, ...rest] = await repo.calls()
    expect(upgrade).toContain(
      `upgrade --quiet --version 2.9.7 --output ${repo.cache}/deno-pinned/2.9.7/deno.`,
    )
    expect(rest).toEqual(onPinned([FORMAT_CHECK]))
    expect(push.output).toContain(PINNED_LINE)
    const cached = await Array.fromAsync(
      Deno.readDir(`${repo.cache}/deno-pinned/2.9.7`),
      (entry) => entry.name,
    )
    expect(cached).toEqual([`deno`])
  }))

Deno.test(`a pinned Deno already in the cache is used without a second download`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    await pushFiles(repo, [`NOTES.md`])
    await repo.git([`switch`, `-qc`, `again`])
    await commitFiles(repo, [`MORE.md`])
    const push = await repo.git([`push`, `origin`, `again`], 0)
    expect(push.code).toBe(0)
    expect(await upgrades(repo)).toHaveLength(1)
    expect((await repo.calls()).slice(1)).toEqual(onPinned([FORMAT_CHECK, FORMAT_CHECK]))
    expect(push.output).toContain(PINNED_LINE)
  }))

Deno.test(`without XDG_CACHE_HOME the pinned Deno is kept under ~/.cache`, () =>
  withRepo(async (repo) => {
    const cache = repo.homeCache()
    await pinDeno(repo, `2.9.7`)
    await pushFiles(repo, [`NOTES.md`])
    const cached = await Deno.stat(`${cache}/deno-pinned/2.9.7/deno`).catch(() => null)
    expect(cached?.isFile).toBe(true)
  }))

Deno.test(`a failed download checks on the host Deno, says why and leaves no temp file`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    repo.failUpgrade()
    const push = await pushFiles(repo, [`NOTES.md`])
    expect(push.code).toBe(0)
    expect(await upgrades(repo)).toHaveLength(1)
    expect((await repo.calls()).slice(1)).toEqual([FORMAT_CHECK])
    expect(push.output).toContain(
      `pre-push: the check runs on Deno ${HOST_DENO} (the repository pins 2.9.7 (DENO_VERSION),` +
        ` but its download failed, so a red format or lint check may come from that difference).`,
    )
    const cached = await Array.fromAsync(Deno.readDir(`${repo.cache}/deno-pinned/2.9.7`))
    expect(cached).toEqual([])
  }))

Deno.test(`the full check installs and runs every part on the pinned Deno, in the slot`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    await pushFiles(repo, [`deno.lock`])
    expect(await repo.installs()).toEqual(onPinned([FROZEN_INSTALL]))
    expect((await repo.calls()).slice(1)).toEqual(onPinned(FULL_CHECK))
    expect(await repo.slots()).toBe(1)
  }))

Deno.test(`the scoped check installs and runs every part on the pinned Deno`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    await onMain(repo, [`lib/a.ts`, `lib/a.test.ts`])
    await pushFiles(repo, [`lib/a.ts`])
    expect(await repo.installs()).toEqual(onPinned([FROZEN_INSTALL]))
    expect((await repo.calls()).slice(1)).toEqual(
      onPinned([...SCOPED_CHECK, typeCheck(`lib/a.ts`), testRun(`lib/a.test.ts`)]),
    )
  }))

Deno.test(`a push that needs no check downloads no Deno and prints no version`, () =>
  withRepo(async (repo) => {
    await pinDeno(repo, `2.9.7`)
    await repo.git([`switch`, `-qc`, `claim`])
    await repo.git([`commit`, `-q`, `--allow-empty`, `-m`, `claim`])
    const push = await repo.git([`push`, `origin`, `claim`], 0)
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([])
    expect(push.output).not.toContain(`pre-push:`)
  }))

// A failed redirection on the shell's `:` builtin ends the hook, past any `|| true`.
Deno.test(`a read-only marker folder never refuses the push`, () =>
  withRepo(async (repo) => {
    await Deno.mkdir(`${repo.work}/.git/pre-push-passed`, { mode: 0o555 })
    const push = await pushFiles(repo, [`deno.lock`])
    expect(push.code).toBe(0)
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
  }))
