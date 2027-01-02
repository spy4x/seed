/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  changesOf,
  filesLine,
  filesRun,
  groupOf,
  GROUPS,
  relatedFlags,
  reportOf,
  selectable,
  summaryOf,
  tableFaults,
  testArgs,
  testFiles,
  totalsOf,
  ungrouped,
} from "./test.ts"
import { runAllReason, runsAll } from "./test-readers.ts"
import { failuresOf } from "./test-failures.ts"
import { type Run, stoppedOf } from "./test-stopped.ts"

const PR = { CI_PIPELINE_EVENT: `pull_request`, CI_COMMIT_TARGET_BRANCH: `main` }

/** Calls `relatedFlags` with `env` and a git whose `diff` prints `diff`, or that throws. */
async function related(
  env: Record<string, string | undefined>,
  git: { diff: string | Error },
): Promise<{ flags: string[]; note?: string; calls: string[][] }> {
  const calls: string[][] = []
  const result = await relatedFlags(false, (name) => env[name], (args) => {
    calls.push(args)
    const output = git.diff
    return output instanceof Error ? Promise.reject(output) : Promise.resolve(output)
  })
  return { ...result, calls }
}

Deno.test("runs every test when a change is one the import graph cannot see", () => {
  for (
    const path of [
      `deno.lock`,
      `deno.jsonc`,
      `apps/api/deno.json`,
      `package.json`,
      `linked.txt`,
      `.woodpecker/ci.yml`,
      `.woodpecker/scripts/a.sh`,
      `libs/server/blog/seed-posts/en/hello.md`,
      `libs/server/blog/seed-posts/covers/hello.svg`,
      `infra/scripts/db-migrate.ts`,
      `infra/scripts/test.ts`,
      `infra/scripts/test-integration.ts`,
      `infra/scripts/test-locks.ts`,
    ]
  ) {
    const view = { path: `apps/spa/src/views/notes.tsx`, deleted: false }
    expect(runAllReason([view, { path, deleted: false }])).toContain(path)
  }
  expect(runAllReason([{ path: `apps/spa/src/views/notes.tsx`, deleted: false }])).toBeUndefined()
  expect(
    runAllReason([{
      path: `libs/server/db/migrations/2027_01_01_180000_probe.sql`,
      deleted: false,
    }]),
  ).toBeUndefined()
})

/** Paths whose readers are known, so a change to one runs only those on a pull request. */
const SCOPED = [
  `libs/server/blog/seed-posts/hello.md`,
  `.woodpecker/release.yml`,
  `libs/server/db/schema.sql`,
  `e2e/fixtures/app.ts`,
  `apps/mpa/testdata/post-figures/a.json`,
]

for (const path of SCOPED) {
  Deno.test(`${path} runs every test when deleted, not when edited`, () => {
    const view = { path: `apps/spa/src/views/notes.tsx`, deleted: false }
    expect(runAllReason([view, { path, deleted: false }])).toBeUndefined()
    expect(runAllReason([view, { path, deleted: true }])).toBe(`${path} was deleted or renamed`)
  })
}

Deno.test("an edited blog post runs its unit and integration readers", async () => {
  const path = `libs/server/blog/seed-posts/hello.md`
  const { flags, note } = await related(PR, { diff: `M\0${path}\0` })
  expect(note).toBe(`only the tests that import or read the 1 changed files run`)
  expect(flags).toContain(`--related=${path}`)
  expect(flags).toContain(`--related=libs/server/blog/seed-posts.test.ts`)
  expect(flags).toContain(`--related=tests/integration/demo-seed.integration.test.ts`)
  expect(flags).not.toContain(`--related=tests/ci-images.test.ts`)
})

Deno.test("an edited CI file runs the unit tests that read CI files", async () => {
  const { flags } = await related(PR, {
    diff: `M\0.woodpecker/release.yml\0M\0.woodpecker/wip.yml\0`,
  })
  expect(flags.filter((flag) => flag === `--related=tests/ci-images.test.ts`)).toHaveLength(1)
  expect(flags.filter((flag) => flag.includes(`tests/integration/`))).toEqual([])
})

Deno.test("runs every test when no changed file is left to trace", () => {
  expect(runAllReason([])).toBe(`no changed file is left to trace`)
  expect(runAllReason([{ path: `libs/ui/old.tsx`, deleted: true }])).toBe(
    `no changed file is left to trace`,
  )
})

Deno.test("batches source scans with only scoped reads and runs a requested file alone", () => {
  const file = `tests/ui-boundary.test.ts`
  const scans = groupOf(file)!
  const scoped = GROUPS.filter((group) =>
    group.paths[0].startsWith(`tests`) && !selectable(group) && group.flags.length === 1 &&
    group.flags[0].startsWith(`--allow-read=`) && group.flags[0] !== `--allow-read=.`
  )
  expect(scoped).toEqual([scans])
  expect(scans.flags).toHaveLength(1)
  expect(scans.flags[0]).toMatch(/^--allow-read=/)
  const reads = scans.flags[0].slice(`--allow-read=`.length).split(`,`)
  expect(reads.filter((path) => path.startsWith(`infra/envs`))).toEqual([`infra/envs/.env.example`])
  for (const path of [`.`, `infra`, `infra/configs`]) expect(reads).not.toContain(path)
  const args = testArgs(scans, [file])
  expect(args.filter((arg) => !arg.startsWith(`--ignore=`))).toEqual([
    `test`,
    `--no-prompt`,
    `--parallel`,
    ...scans.flags,
    file,
  ])
})

Deno.test("limits only the groups whose files depend on nothing but their imports", () => {
  // Every other group reads the source tree from disk or runs a program, so it always runs whole.
  // The manifests trigger a full run on change; the blog posts and CI files have a list of readers.
  expect(GROUPS.filter(selectable).flatMap((group) => group.paths)).toEqual([
    ...GROUPS[0].paths,
    ...groupOf(`apps/spa/src/offline/index.test.ts`)!.paths,
    `tests/dependency-age.test.ts`,
    `tests/ci-images.test.ts`,
    `tests/ci-lane.test.ts`,
    `tests/ci-stage-install.test.ts`,
    `tests/stack-database.test.ts`,
    `tests/load/group-plan.test.ts`,
  ])
  const related = [`--related=libs/ui/notes.tsx`]
  expect(testArgs(GROUPS[0], GROUPS[0].paths, [], related)).toContain(related[0])
  const scan = groupOf(`tests/ui-boundary.test.ts`)!
  expect(testArgs(scan, scan.paths, [], related)).not.toContain(related[0])
})

Deno.test("limits a group only when each path it reads runs every test or has readers", () => {
  const reads = (path: string) => selectable({ flags: [`--allow-read=${path}`], paths: [] })
  for (const path of [`deno.lock`, `deno.jsonc`, `.woodpecker`, `libs/server/blog/seed-posts`]) {
    expect(reads(path)).toBe(true)
  }
  for (
    const path of [
      `libs/server/db/migrations`,
      `libs/server/db/schema.sql`,
      `e2e/fixtures`,
      `apps/mpa/testdata`,
      `apps/mpa`,
      `deno.lock,libs/server/db/schema.sql`,
    ]
  ) expect(reads(path)).toBe(false)
})

Deno.test("gives the app and timing groups their own lock names, still selectable", () => {
  const preload = `--preload=infra/scripts/test-locks.ts`
  expect(testArgs(GROUPS[0])).toContain(preload)
  expect(testArgs(groupOf(`apps/spa/src/offline/index.test.ts`)!)).toContain(preload)
  expect(runsAll(`infra/scripts/test-locks.ts`)).toBe(true)
  // A preload the import graph cannot see, and whose change runs no full run, keeps a group whole.
  expect(selectable({ flags: [`--preload=infra/scripts/other.ts`], paths: [] })).toBe(false)
})

Deno.test("reads changed and deleted files from git's name-status output", () => {
  expect(changesOf(`M\0apps/a.ts\0D\0libs/b.ts\0A\0c d.ts\0`)).toEqual([
    { path: `apps/a.ts`, deleted: false },
    { path: `libs/b.ts`, deleted: true },
    { path: `c d.ts`, deleted: false },
  ])
  expect(changesOf(``)).toEqual([])
})

Deno.test("local selection traces staged, unstaged and untracked source files together", async () => {
  const status = `M  libs/a.ts\0 M apps/b.tsx\0?? libs/new file.ts\0A  libs/c.ts\0`
  const { flags } = await relatedFlags(true, () => undefined, (args) => {
    expect(args).toEqual([
      `status`,
      `--porcelain=v1`,
      `-z`,
      `--no-renames`,
      `--untracked-files=all`,
    ])
    return Promise.resolve(status)
  })
  expect(flags).toEqual([
    `--related=libs/a.ts`,
    `--related=apps/b.tsx`,
    `--related=libs/new file.ts`,
    `--related=libs/c.ts`,
  ])
})

Deno.test("local selection runs everything for unknown, deleted or indirect inputs", async () => {
  for (
    const entry of [
      `D  libs/a.ts`,
      ` D libs/a.ts`,
      `UU libs/a.ts`,
      `?? data.bin`,
      ` M deno.jsonc`,
      `M  deno.lock`,
      `?? libs/server/db/schema.sql`,
    ]
  ) {
    const status = ` M apps/b.tsx\0${entry}\0`
    const result = await relatedFlags(true, () => undefined, () => Promise.resolve(status))
    expect(result.flags).toEqual([])
    expect(result.note).toContain(entry.slice(3))
  }
})

Deno.test("local selection runs everything when Git fails or the checkout is clean", async () => {
  for (const run of [() => Promise.resolve(``), () => Promise.reject(new Error(`no git`))]) {
    const result = await relatedFlags(true, () => undefined, run)
    expect(result.flags).toEqual([])
    expect(result.note).toContain(`every test runs`)
  }
})

Deno.test("tests only what a pull request's changes reach, since its merge base", async () => {
  const { flags, note, calls } = await related(PR, {
    diff: `M\0apps/spa/src/views/a.tsx\0D\0libs/ui/old.tsx\0`,
  })
  // A deleted file is no module to trace; the files that imported it changed too.
  expect(flags).toEqual([`--related=apps/spa/src/views/a.tsx`])
  expect(note).toBe(`only the tests that import or read the 2 changed files run`)
  expect(calls).toEqual([
    [`diff`, `--name-status`, `--no-renames`, `-z`, `refs/remotes/origin/main...HEAD`],
  ])
})

Deno.test(`#1731 ignores a workflow added on main after a UI branch forked`, async () => {
  const ui = `M\0libs/ui/notes.tsx\0`
  const result = await relatedFlags(
    false,
    (name) => PR[name as keyof typeof PR],
    (args) =>
      Promise.resolve(
        args.includes(`refs/remotes/origin/main...HEAD`) ? ui : `D\0.woodpecker/ci.yml\0${ui}`,
      ),
  )
  expect(result.flags).toEqual([`--related=libs/ui/notes.tsx`])
})

Deno.test("tests everything without asking git when the run is not a pull request's", async () => {
  for (
    const env of [
      {},
      { CI_PIPELINE_EVENT: `push`, CI_COMMIT_TARGET_BRANCH: `main` },
      { CI_PIPELINE_EVENT: `cron`, CI_COMMIT_TARGET_BRANCH: `main` },
      { CI_PIPELINE_EVENT: `tag`, CI_COMMIT_TARGET_BRANCH: `main` },
      { CI_PIPELINE_EVENT: `pull_request` },
    ]
  ) {
    expect(await related(env, { diff: `M\0apps/a.ts\0` })).toEqual({ flags: [], calls: [] })
  }
})

Deno.test("selects the tests on a title edit as on a push to the pull request", async () => {
  const { flags } = await related({ ...PR, CI_PIPELINE_EVENT: `pull_request_metadata` }, {
    diff: `M\0apps/a.ts\0`,
  })
  expect(flags).toEqual([`--related=apps/a.ts`])
})

Deno.test("fails a pull request's run when git cannot list its changes", async () => {
  for (
    const [git, cause] of [
      [{ diff: new Error(`git diff failed: bad ref`) }, `git diff failed: bad ref`],
    ] as const
  ) {
    await expect(related(PR, git)).rejects.toThrow(
      `cannot find the files this pull request changed: ${cause}`,
    )
  }
})

Deno.test("tests everything, without failing, when nothing is left to trace", async () => {
  const diff = `M\0apps/a.ts\0`
  for (
    const [git, note] of [
      [{ diff: `` }, `no changed file is left to trace`],
      [{ diff: `M\0deno.lock\0${diff}` }, `deno.lock changed, which the import graph cannot see`],
    ] as const
  ) expect(await related(PR, git)).toMatchObject({ flags: [], note: `every test runs: ${note}` })
})

Deno.test("counts each test file that ran once, and the ones skipped", () => {
  const output = [
    `\x1b[0m\x1b[38;5;245mrunning 2 tests from ./a.test.ts\x1b[0m`,
    `running 1 test from ./b.test.ts`,
    `running 0 tests from ./c.test.ts`,
    `a test that prints running 1 test from ./d.test.ts ... ok (1ms)`,
    `running 2 tests from ./a.test.ts`,
    // Under --parallel, deno test names each test's file instead.
    `\x1b[0m\x1b[38;5;245m./e.test.ts =>\x1b[0m one ... ok (1ms)`,
    `./e.test.ts => two ... ok (1ms)`,
    `./a.test.ts => three ... ok (1ms)`,
    `fails => ./f.test.ts:2:6`,
  ].join(`\n`)
  expect(filesRun(output)).toBe(4)
  expect(filesLine(`test`, 3, 10)).toBe(
    `test: 3 of 10 test files ran; 7 skipped, their imports reach no change`,
  )
})

Deno.test("runs a file with the permissions of the group that tests it", () => {
  const changelog = groupOf(`apps/mpa/changelog-start.test.ts`)!
  expect(changelog.flags).toContain(`--allow-run=git`)
  // The website's other files run in the group that leaves this one out.
  const website = groupOf(`./apps/mpa/routes/index.test.ts`)!
  expect(website).not.toBe(changelog)
  expect(testArgs(website)).toContain(`--ignore=apps/mpa/changelog-start.test.ts`)
  expect(groupOf(`libs/ui/notes/notes.test.tsx`)).toBe(GROUPS[0])
  expect(groupOf(`tests/no-uuid-v4.test.ts`)!.flags).toContain(
    `--allow-run=git`,
  )
  // A folder that only starts like a group's folder is not in it.
  expect(groupOf(`apps/mpa-old/x.test.ts`)).toBeUndefined()
  expect(groupOf(`docs/x.test.ts`)).toBeUndefined()
})

Deno.test("runs a new file in tests/ with the source scans' permissions, without listing it", () => {
  const scans = groupOf(`tests/example.test.ts`)!
  expect(scans).toBe(groupOf(`tests/ui-boundary.test.ts`))
  expect(ungrouped([`tests/example.test.ts`])).toEqual([])
  // What another group or another task runs stays out of the folder's run.
  const ignored = testArgs(scans).find((arg) => arg.startsWith(`--ignore=`))!
    .slice(`--ignore=`.length).split(`,`)
  for (
    const path of [
      `tests/no-uuid-v4.test.ts`,
      `tests/admin-modules.test.ts`,
      `tests/load/run.test.ts`,
      `tests/integration`,
      `tests/files`,
      `tests/.scratch-*`,
    ]
  ) expect(ignored).toContain(path)
  expect(ignored).not.toContain(`infra/scripts/heavy.test.ts`)
  expect(groupOf(`tests/load/run.test.ts`)!.flags).toContain(`--allow-run=deno`)
  expect(groupOf(`tests/integration/notes.test.ts`)).toBeUndefined()
})

Deno.test("says what to do about a path named twice and a named file that does not exist", () => {
  const table = [
    { flags: [], paths: [`tests`, `tests/a.test.ts`] },
    { flags: [], paths: [`tests/a.test.ts`, `tests/gone.test.tsx`, `tests/b.test.ts`] },
  ]
  expect(tableFaults([`tests/a.test.ts`, `tests/b.test.ts`], table)).toEqual([
    `tests/a.test.ts is named twice: keep it only in the group whose permissions it needs.`,
    `tests/gone.test.tsx does not exist: remove it from its group, or correct its path.`,
  ])
})

Deno.test("names the test files no group runs, but not those another task runs", () => {
  expect(ungrouped([
    `./x.test.ts`,
    `./libs/ui/notes/notes.test.tsx`,
    `./tests/integration/notes.test.ts`,
    `./tests/files/store.test.ts`,
    `./infra/scripts/video-cut-flow.test.ts`,
    `./docs/y.test.tsx`,
  ])).toEqual([`./x.test.ts`, `./docs/y.test.tsx`])
})

Deno.test("names a shell test file that no CI step runs, even inside a group's folder", () => {
  expect(ungrouped([
    `infra/scripts/merge-seed.test.sh`,
    `./infra/backup/restore.test.sh`,
    `infra/scripts/sub/a.test.sh`,
    `infra/backup/other.test.sh`,
    `apps/api/a.test.sh`,
  ])).toEqual([`infra/scripts/sub/a.test.sh`, `infra/backup/other.test.sh`, `apps/api/a.test.sh`])
})

Deno.test("lists the shell test files for the guard", async () => {
  expect(await testFiles()).toContain(`infra/backup/restore.test.sh`)
})

Deno.test("leaves the video cut's ffmpeg flow out of the unit groups, and keeps its unit tests in", () => {
  expect(groupOf(`infra/scripts/video-cut-flow.test.ts`)).toBeUndefined()
  expect(groupOf(`infra/scripts/video-cut.test.ts`)!.paths).toEqual([`infra/scripts`])
  expect(groupOf(`infra/scripts/video-cut-lib.test.ts`)!.paths).toEqual([`infra/scripts`])
})

Deno.test("runs every group in parallel but the serial one, with its ignored files left out", () => {
  expect(testArgs(groupOf(`apps/mpa`)!, [`apps/mpa/a.test.ts`], [`--filter=x`])).toEqual([
    `test`,
    `--no-prompt`,
    `--parallel`,
    `--allow-env=DENO_DEPLOYMENT_ID,GITHUB_SHA,CI_COMMIT_SHA`,
    `--allow-read=.`,
    `--ignore=apps/mpa/changelog-start.test.ts`,
    `--filter=x`,
    `apps/mpa/a.test.ts`,
  ])
  // A test that counts timer turns runs alone, not beside the workers of the app group.
  const timing = groupOf(`apps/spa/src/offline/index.test.ts`)!
  expect(timing.serial).toBe(true)
  expect(testArgs(timing)).not.toContain(`--parallel`)
  expect(testArgs(GROUPS[0]).join(` `)).toContain(`apps/spa/src/offline/index.test.ts`)
})

Deno.test("adds up the tests, steps and failures of every group's summary", () => {
  const output = [
    `\x1b[0m\x1b[32mok\x1b[0m | 817 passed (4744 steps) | 0 failed \x1b[0m\x1b[38;5;245m(3m35s)\x1b[0m`,
    `a test whose name says 5 passed ... ok (1ms)`,
    `FAILED | 2 passed (1 step) | 1 failed (13ms)`,
    `ok | 3 passed | 0 failed | 1 ignored (1s)`,
  ].join(`\n`)
  expect(totalsOf(output)).toEqual({
    passed: 822,
    failed: 1,
    ignored: 1,
    steps: 4745,
  })
})

const ran = (output: string, more: Partial<Run> = {}): Run => ({
  success: true,
  output,
  code: 0,
  signal: null,
  timedOut: false,
  ...more,
})
const passed = ran(`\x1b[32mok\x1b[0m | 3 passed (2 steps) | 0 failed | 1 ignored (1s)`)
const failed = ran(`FAILED | 1 passed | 1 failed (1s)`, { success: false, code: 1 })
const silent = ran(`first ... ok (1ms)`, { success: false, code: 137, signal: `SIGKILL` })
const unloaded = ran(`error: Type checking failed.`, { success: false, code: 1 })
const late = ran(`ok | 4 passed | 0 failed (1s)`, { success: false, code: 143, timedOut: true })

for (
  const [name, runs, expected] of [
    [
      `keeps steps and ignored counts`,
      [passed],
      `ok | 3 passed (2 steps) | 0 failed | 1 ignored | 1 groups | 5s`,
    ],
    [
      `counts a failed group`,
      [failed],
      `FAILED | 1 passed (0 steps) | 1 failed | 1 of 1 groups failed | 5s`,
    ],
    [
      `counts a group killed after its summary`,
      [late],
      `FAILED | 4 passed (0 steps) | 0 failed | 1 of 1 groups failed | 5s`,
    ],
    [
      `warns about a killed group`,
      [silent],
      `FAILED | 0 passed (0 steps) | 0 failed | 1 of 1 groups failed | 5s | INCOMPLETE: no counts from 1 stopped group`,
    ],
    [
      `warns about both killed and unloaded groups`,
      [passed, silent, unloaded],
      `FAILED | 3 passed (2 steps) | 0 failed | 1 ignored | 2 of 3 groups failed | 5s | INCOMPLETE: no counts from 2 stopped groups`,
    ],
    [
      `accepts empty related groups`,
      [ran(``), ran(`running 0 tests from ./a.test.ts`)],
      `ok | 0 passed (0 steps) | 0 failed | 2 groups | 5s`,
    ],
  ] as const
) {
  Deno.test(`group summary ${name}`, () => {
    expect(summaryOf(runs, 5).line).toBe(`test: ${expected}`)
  })
}

Deno.test(`group summary fails a zero exit after a test starts without counts`, () => {
  const cut = ran(`running 1 test from ./a.test.ts\nfirst ...`)
  const { line, results, failed } = summaryOf([cut], 5)
  expect(failed).toBe(1)
  expect(line).toContain(`INCOMPLETE: no counts from 1 stopped group`)
  expect(reportOf(results[0], [`apps/a`], [`test`], false)).toContain(
    `Stopped: apps/a: exit code 0 without a summary`,
  )
})

const abortWarning = `\nwarning A test called Deno.exit(0) while the exit sanitizer was disabled ` +
  `(sanitizeExit: false). Aborting the test run.\n\n`
const pending = `The following tests were pending:`

Deno.test(`group summary fails a parallel zero exit with a pending test and no counts`, () => {
  const cut = ran(`${abortWarning}${pending}\n\nfirst => ./exit.test.ts:1:6\n\n`)
  const { line, results, failed } = summaryOf([cut], 5)
  expect(failed).toBe(1)
  expect(line).toContain(`INCOMPLETE: no counts from 1 stopped group`)
  const report = reportOf(results[0], [`apps/a`], [`test`, `--parallel`], true)
  expect(report).toContain(`Stopped: pending test: first => ./exit.test.ts:1:6`)
  expect(report).not.toContain(`no test had started`)
})

Deno.test(`a stopped group lists all pending tests without color codes`, () => {
  const run = ran(`\x1b[31m${pending}\x1b[0m\n\nfirst => ./a.ts:1:6\nsecond => ./b.ts:2:6\n\n`)
  const { results } = summaryOf([run], 5)
  const report = reportOf(results[0], [`apps/a`], [`test`], true)
  expect(report).toContain(`Stopped: pending test: first => ./a.ts:1:6`)
  expect(report).toContain(`Stopped: pending test: second => ./b.ts:2:6`)
})

Deno.test(`group summary detects an abort warning without a test name`, () => {
  const { results, failed } = summaryOf([ran(abortWarning)], 5)
  expect(failed).toBe(1)
  expect(reportOf(results[0], [`apps/a`], [`test`], true)).not.toContain(`no test had started`)
})

Deno.test("prints a failed test with its output, and drops the tests that passed", () => {
  const output = [
    `running 3 tests from ./a.test.ts`,
    `passes noisily ...`,
    `------- output -------`,
    `noise`,
    `----- output end -----`,
    `passes noisily ... \x1b[32mok\x1b[0m (1ms)`,
    `fails ...`,
    `------- post-test output -------`,
    `context before failure`,
    `----- post-test output end -----`,
    `fails ... FAILED (2ms)`,
    `quiet ... ok (0ms)`,
    ``,
    ` ERRORS `,
    `fails => ./a.test.ts:2:6`,
    `error: Error: boom`,
  ].join(`\n`)
  expect(failuresOf(output).split(`\n`)).toEqual([
    `------- post-test output -------`,
    `context before failure`,
    `----- post-test output end -----`,
    `fails ... FAILED (2ms)`,
    ``,
    ` ERRORS `,
    `fails => ./a.test.ts:2:6`,
    `error: Error: boom`,
  ])
})

/** A run that was killed after printing `lines`. */
const killed = (...lines: string[]) => ({
  success: false,
  output: lines.join(`\n`),
  code: 137,
  signal: `SIGKILL` as const,
  timedOut: false,
})

/** The last test line `stoppedOf` names in `lines`, and the slow tests it lists. */
function namedIn(...lines: string[]): { last: string; slow: string[] } {
  const text = stoppedOf(killed(...lines), [`test`], [`apps/a`]) ?? ``
  return {
    last: text.includes(`no test had started`)
      ? `none started`
      : text.match(/the last test line Deno printed: (.*)/)?.[1] ?? ``,
    slow: Array.from(text.matchAll(/Deno called '(.*)' slow/g), (match) => match[1]),
  }
}

const SLOW = `has been running for over (1m0s)`

Deno.test(`group summary detects a test named only in a slow notice`, () => {
  expect(summaryOf([ran(`'first' ${SLOW}`)], 5).failed).toBe(1)
})
const OUTPUT = `------- output -------`
const OUTPUT_END = `----- output end -----`

for (
  const [name, lines, last, slow] of [
    [`a stuck serial test`, [`running 2 tests from ./c.test.ts`, `hangs ...`], `hangs ...`, []],
    [
      `what a test logged and its steps`,
      [`hangs ...`, OUTPUT, `Loading ...`, OUTPUT_END, `  s1 ... ok (0ms)`, `  s2 ...`],
      `hangs ...`,
      [],
    ],
    [
      `an output block that ends on a test's line, as under --parallel`,
      [OUTPUT, `Loading ...`, `./a.test.ts => logs ...${OUTPUT_END}`],
      `./a.test.ts => logs ...`,
      [],
    ],
    [
      `colour codes`,
      [`\x1b[0mfirst ... \x1b[32mok\x1b[0m \x1b[90m(1ms)\x1b[0m`],
      `first ... ok (1ms)`,
      [],
    ],
    [
      `a slow test that later finished, beside one that did not`,
      [
        `'done' ${SLOW}`,
        `'stuck' ${SLOW}`,
        `'stuck' ${SLOW}`,
        `./a.test.ts => done ... ok (2m0s)`,
        `./c.test.ts => stuck ... s1 ... ok (0ms)`,
      ],
      `./c.test.ts => stuck ... s1 ... ok (0ms)`,
      [`stuck`],
    ],
    [
      `a serial slow test, whose result follows on a line of its own`,
      [`done ...'done' ${SLOW}`, `'done' ${SLOW}`, ` ok (2m0s)`, `it's ...'it's' ${SLOW}`, ``],
      `it's ...`,
      [`it's`],
    ],
    [`only a slow notice, which shows a test had started`, [`'hangs' ${SLOW}`], ``, [`hangs`]],
  ] as [string, string[], string, string[]][]
) {
  Deno.test(`a stopped group names the last test and the slow ones past ${name}`, () => {
    expect(namedIn(...lines)).toEqual({ last, slow })
  })
}

Deno.test(`only a parallel group is told to rerun without --parallel`, () => {
  const run = killed(`hangs ...`)
  expect(stoppedOf(run, [`test`, `--parallel`], [`apps/a`])).toContain(
    `with \`--parallel\` Deno may not`,
  )
  expect(stoppedOf(run, [`test`], [`apps/a`])).not.toContain(`--parallel`)
})

for (const verbose of [false, true]) {
  Deno.test(`a stopped group's report says why and how to rerun it (verbose: ${verbose})`, () => {
    const run = killed(`console text`, `./a.test.ts => first ... ok (1ms)`)
    const report = reportOf(run, [`apps/a`], [`test`, `apps/a`], verbose)
    expect(report).toContain(`Stopped: apps/a: killed by SIGKILL\n`)
    expect(report).toMatch(/\n\nFailed: deno test apps\/a\n$/)
    // Verbose has already printed the whole output, so the report does not repeat it.
    expect(report.includes(`console text`)).toBe(!verbose)
  })
}
