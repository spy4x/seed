/// <reference lib="deno.ns" />
/**
 * `deno task test`: the unit tests, in groups that each run `deno test --parallel` with only the
 * permissions their files need, two groups at a time. A serial group runs alone at the end.
 *
 * - No arguments: a passing run prints one summary line. A failing group prints its failures,
 *   with the output of the failed tests, and the command that runs it again.
 * - A failed full run lists each failure under `Failed tests:`, above its summary line. A run of
 *   given paths that spans several groups ends with a line for each failed group.
 * - A group that starts a test but prints no summary fails even on exit zero. The final line says
 *   `INCOMPLETE` and gives the number of groups missing from the totals.
 * - `CI=true` or `--verbose`: every group's whole output, as `deno test` prints it.
 * - A group is killed after 25 minutes (`DEADLINE_MS`). One that was killed, or ended without
 *   `deno test`'s summary, gets `Stopped:` lines: the cause and the last test Deno named. With
 *   `--parallel` Deno may not name the test that was running; run the printed command without it
 *   to see which one it was. A group that exits by itself while a process it started holds its
 *   output is waited on until the deadline and keeps its own exit status. At the deadline every
 *   process the group started is stopped. `SIGINT`, `SIGTERM` and `SIGHUP` stop every running group
 *   and its descendants before exiting, and start no queued or later groups. A run of given paths
 *   has no deadline and names only a signal.
 * - File or folder paths (`deno task test apps/api/routes/auth.test.ts --filter=429`): runs them
 *   with their group's permissions and prints everything. Other `-` arguments go to `deno test`.
 * - A full run first fails, naming each one, when a test file in the repository is in no group, or a
 *   group names a file that another group names too or that does not exist.
 * - `--runs-all` as the first argument: reads paths from stdin, one per line, and prints what the
 *   pre-push hook does for them (`pushPlan`). The hook asks this way.
 * - On a pull request in CI or with `--changed` locally, eligible groups run only tests whose
 *   imports reach a change, or that `READERS` lists for it (`relatedFlags` below).
 */

import { capture, groupMark, stopGroup, UNIT_ENV } from "./test-capture.ts"
import { ANSI, missingCounts, type Run, stoppedOf, SUMMARY } from "./test-stopped.ts"
import { failuresIn, failuresOf } from "./test-failures.ts"
import {
  type Change,
  covers,
  pushPlan,
  readByWholeGroups,
  readersOf,
  runAllReason,
  runsAll,
} from "./test-readers.ts"

/**
 * One `deno test` run: its permission flags and the files and folders it tests. A path that another
 * group names inside one of these folders runs in that group only.
 */
export interface TestGroup {
  flags: string[]
  paths: string[]
  /** Runs without `--parallel`, alone, once every other group is done. */
  serial?: boolean
}

/** Run timer and wall-clock tests alone because other workers can delay them. */
const TIMING_SENSITIVE = [
  `apps/api/routes/group-files.test.ts`,
  `apps/spa/src/offline/OfflineStatus.test.tsx`,
  `apps/spa/src/offline/index.test.ts`,
]

/**
 * libs/ui's interaction tests load happy-dom, whose WebSocket package reads the two WS_* variables;
 * the blog's tests read Seed's own posts. The preload gives each file Web Lock names of its own, so
 * a file that ends while it waits for a lock cannot hang the others.
 */
const APP_FLAGS = [
  `--allow-env=WS_NO_BUFFER_UTIL,WS_NO_UTF_8_VALIDATE`,
  `--allow-read=libs/server/blog/seed-posts`,
  `--preload=infra/scripts/test-locks.ts`,
]

/**
 * Which permissions each test file gets. A folder is the default for the files in it. A test that
 * needs other permissions is named once, in the group that has them.
 */
export const GROUPS: TestGroup[] = [
  {
    flags: APP_FLAGS,
    paths: [
      `apps/api`,
      `apps/spa/src`,
      `apps/admin/src`,
      `apps/worker`,
      `apps/healthcheck.test.ts`,
      `libs`,
      `e2e/fixtures`,
      `docs/screenshots`,
    ],
  },
  // Runs the API's two servers on loopback ports and opens sockets to them.
  {
    flags: [...APP_FLAGS, `--allow-net=127.0.0.1`],
    paths: [`apps/api/socket-port.test.ts`],
  },
  // Starts processes and stops them with `Deno.kill`.
  {
    flags: [...APP_FLAGS, `--allow-write`, `--allow-run`],
    paths: [`bench`],
  },
  { flags: APP_FLAGS, paths: TIMING_SENSITIVE, serial: true },
  // Fresh reads its build id from DENO_DEPLOYMENT_ID, GITHUB_SHA or CI_COMMIT_SHA when it loads.
  {
    flags: [
      `--allow-env=DENO_DEPLOYMENT_ID,GITHUB_SHA,CI_COMMIT_SHA`,
      `--allow-read=.`,
    ],
    paths: [`apps/mpa`, `tests/admin-modules.test.ts`],
  },
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-run=git`, `--allow-env=GIT_DIR`],
    paths: [`apps/mpa/changelog-start.test.ts`],
  },
  // The default for a test in tests/: a source scan. They always run together on a pull request.
  // Limit reads to their combined inputs.
  {
    flags: [
      `--allow-read=apps,libs,e2e,docs,deno.jsonc,Dockerfile.base,.dockerignore,.gitignore,` +
      `infra/backup/end-access.sql,` +
      `infra/deploy/include.txt,infra/compose,infra/configs/garage.toml,infra/postgres,` +
      `infra/envs/.env.example,infra/scripts/e2e-local.sh,infra/configs/glitchtip-db.sql,` +
      `infra/agents,.woodpecker/ci.yml,.woodpecker/ci-browser.yml,.woodpecker/wip.yml,` +
      `.woodpecker/e2e-full.yml,.woodpecker/e2e-shards.yml,.woodpecker/e2e-switched.yml,` +
      `.woodpecker/release.yml,.woodpecker/deploy.yml.example,` +
      `.github/workflows/seed-sync.yml,tests,playwright.config.ts`,
    ],
    paths: [`tests`],
  },
  // Both scans walk the whole checkout.
  {
    flags: [`--allow-read=.`],
    paths: [`tests/deploy-list.test.ts`, `tests/dockerfiles.test.ts`],
  },
  // Runs the RUN step of the website's Node and Bun Dockerfiles in scratch folders.
  {
    flags: [`--allow-read=apps/mpa,tests`, `--allow-write=tests`, `--allow-run=sh`],
    paths: [`tests/dockerfile-served.test.ts`],
  },
  // A change to one of these inputs runs every test or its readers, so the tests can use --related.
  {
    flags: [`--allow-read=deno.jsonc,deno.lock,.woodpecker`],
    paths: [
      `tests/dependency-age.test.ts`,
      `tests/ci-images.test.ts`,
      `tests/ci-lane.test.ts`,
    ],
  },
  {
    flags: [],
    paths: [
      `tests/ci-stage-install.test.ts`,
      `tests/stack-database.test.ts`,
      `tests/load/group-plan.test.ts`,
    ],
  },
  {
    flags: [
      `--allow-read=infra/compose,infra/configs,infra/backup`,
      `--allow-run=sh`,
    ],
    paths: [
      `tests/compose-monitoring.test.ts`,
      `tests/monitoring-alerts.test.ts`,
    ],
  },
  {
    flags: [`--allow-read=infra/compose,infra/configs,tests`, `--allow-write=tests`],
    paths: [`tests/compose-settings.test.ts`],
  },
  {
    flags: [
      `--allow-read=infra/envs,infra/compose/compose.shared.yml,deno.jsonc,tests,infra/scripts/init.ts`,
      `--allow-write=tests`,
      `--allow-run=git`,
      // vapid-keys-create.test.ts sets umask 022 so a file mode the code forgot shows up.
      `--allow-sys=umask`,
    ],
    paths: [`infra/scripts`],
  },
  // Reads from a real server on a loopback port with a client that stops reading.
  {
    flags: [`--allow-net=127.0.0.1`],
    paths: [`apps/api/middlewares/open-reads-server.test.ts`],
  },
  // Open the sign-in scripts' callback on a loopback port and come back to it as the browser does.
  {
    flags: [`--allow-net=127.0.0.1`],
    paths: [`infra/scripts/oauth-callback.test.ts`, `infra/scripts/youtube-sign-in.test.ts`],
  },
  // Hangs up on a server of its own in the middle of an upload.
  { flags: [`--allow-net=127.0.0.1`], paths: [`tests/upload-hang-up.test.ts`] },
  // Runs deploy.ts twice against a scratch checkout, with fake ssh and rsync on PATH.
  {
    flags: [`--allow-read`, `--allow-write=tests`, `--allow-run=git,deno`, `--allow-env=PATH`],
    paths: [`infra/scripts/deploy-lock.test.ts`],
  },
  // Plans the GitHub jobs in a git repository of its own in a temp folder, and runs the
  // script of the workflow's required check.
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-run=bash,deno,git`],
    paths: [`infra/scripts/browser-plan.test.ts`, `tests/github-browser-workflow.test.ts`],
  },
  // Run a task's script with a fake `deno`, or fake `gh` and `gitleaks`, first on PATH.
  // The last runs a shell script with a fake `claude`.
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-run=deno,sh`],
    paths: [
      `infra/scripts/e2e-switched.test.ts`,
      `infra/scripts/signals-tools.test.ts`,
      `tests/self-improve-run.test.ts`,
    ],
  },
  // Runs the notice's script from its workflow file against a server of its own.
  {
    flags: [
      `--allow-read=.woodpecker,infra/scripts/seed-hourly.sh`,
      `--allow-net=127.0.0.1`,
      `--allow-run=sh`,
    ],
    paths: [`tests/nightly-workflows.test.ts`],
  },
  // Runs `sleep` as a command that misses its deadline, `printenv` to read what a command got.
  {
    flags: [`--allow-run=sleep,printenv`],
    paths: [`infra/scripts/compose-ask.test.ts`],
  },
  // Runs fake test groups as `deno eval` children.
  { flags: [`--allow-run=deno`], paths: [`infra/scripts/test-capture.test.ts`] },
  // Runs `deno task blog:social`, which grants its own permissions.
  {
    flags: [`--allow-run=deno`],
    paths: [`infra/scripts/blog-social.test.ts`],
  },
  // Starts the browser tests' proxy between two servers of its own.
  {
    flags: [`--allow-net=127.0.0.1`, `--allow-read`, `--allow-run=deno`],
    paths: [`tests/e2e-proxy.test.ts`],
  },
  // Runs heavy.sh against fake limiters, and the scripts that reclaim killed runs, with the
  // reclaim itself, against a fake container engine, in temp dirs.
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-run=bash`],
    paths: [
      `infra/scripts/heavy.test.ts`,
      `infra/scripts/e2e-local-reclaim.test.ts`,
      `infra/scripts/container-provider.test.ts`,
      `tests/run-throwaway.test.ts`,
      `tests/reclaim-run-scripts.test.ts`,
      `tests/release-assets.test.ts`,
    ],
  },
  {
    flags: [`--allow-read=docs/deploy.md,tests`, `--allow-write=tests`, `--allow-run=sh`],
    paths: [`tests/deploy-keys.test.ts`],
  },
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-env`, `--allow-run=deno`],
    paths: [
      `tests/check-types.test.ts`,
      `infra/scripts/check.test.ts`,
      `tests/test-locks.test.ts`,
      `tests/db-reset-main.test.ts`,
      `tests/load/run.test.ts`,
      `tests/root-tasks.test.ts`,
      `tests/worker-demo-admins.test.ts`,
    ],
  },
  {
    flags: [
      `--allow-read=apps/spa,tests`,
      `--allow-write=tests`,
      `--allow-run=sh`,
    ],
    paths: [`tests/spa-runtime-config.test.ts`],
  },
  {
    flags: [
      `--allow-read=apps/spa,tests,.woodpecker/release.yml`,
      `--allow-write=tests`,
      `--allow-run=sh`,
    ],
    paths: [`tests/spa-sourcemaps.test.ts`],
  },
  // `deno info` modules and `git ls-files` run as child processes, which no grant sandboxes.
  {
    flags: [`--allow-read=.`, `--allow-run=deno,git`],
    paths: [`tests/ci-lighthouse-paths.test.ts`],
  },
  // Reads every file git tracks (docs/ids.md). The migration names are compared with main's, which
  // moves without a pull request changing, and its tests make repositories under tests/.
  {
    flags: [`--allow-read=.`, `--allow-write=tests`, `--allow-run=git`],
    paths: [`tests/no-uuid-v4.test.ts`, `tests/migration-names.test.ts`],
  },
  // Reads every TypeScript file git tracks, which `git ls-files` lists.
  {
    flags: [`--allow-read=.`, `--allow-run=git`],
    paths: [
      `tests/file-size.test.ts`,
      `tests/no-lib-back-imports.test.ts`,
      `tests/deno-version.test.ts`,
      `tests/push-readers.test.ts`,
    ],
  },
  // Uses `node:child_process` so it runs unchanged under Bun; Deno's compat layer checks
  // NODE_V8_COVERAGE inside `execFile` even when `env` is empty.
  {
    flags: [`--allow-read=.`, `--allow-run=git`, `--allow-env=NODE_V8_COVERAGE`],
    paths: [`tests/deno-calls.test.ts`],
  },
  {
    flags: [
      `--allow-read=.woodpecker,infra/backup,infra/compose/compose.shared.yml,infra/scripts/e2e-local.sh,` +
      `infra/scripts/close-fds.sh,infra/scripts/e2e-local-reclaim.sh,infra/scripts/container-provider.sh,tests`,
      `--allow-write=tests`,
      `--allow-run=bash`,
    ],
    paths: [`tests/backup-and-e2e-scripts.test.ts`, `tests/runtimes-smoke.test.ts`],
  },
  {
    flags: [`--allow-read=.`, `--allow-env`, `--allow-sys`],
    paths: [`tests/playwright-retries.test.ts`],
  },
  // Pushes from a git repository of its own in a temp folder, with a fake deno first on PATH.
  {
    flags: [
      `--allow-read`,
      `--allow-write`,
      `--allow-run=git`,
      // The fixture hands the real runner this process's Deno cache.
      `--allow-env=PATH,HOME,DENO_DIR,XDG_CACHE_HOME`,
    ],
    paths: [
      `tests/pre-push-hook.test.ts`,
      `tests/pre-push-hook-install.test.ts`,
      `tests/pre-push-hook-rules.test.ts`,
      `tests/pre-push-hook-readers.test.ts`,
      `tests/pre-push-hook-github.test.ts`,
    ],
  },
  // The same fake push, and a real `deno check`.
  {
    flags: [
      `--allow-read`,
      `--allow-write`,
      `--allow-run=git,deno`,
      `--allow-env=PATH,HOME,DENO_DIR,XDG_CACHE_HOME`,
    ],
    paths: [`tests/pre-push-hook-types.test.ts`, `infra/scripts/linked.test.ts`],
  },
  // Runs e2e-local.sh and ci-browser.yml's installs in a temp folder, with fakes first on PATH.
  {
    flags: [`--allow-read`, `--allow-write`, `--allow-run=bash`, `--allow-env=PATH`],
    paths: [`tests/e2e-local-install.test.ts`],
  },
  // The catalogs, and the apps' and libraries' sources for the keys they name.
  { flags: [`--allow-read=i18n,apps,libs`], paths: [`i18n`] },
]

/**
 * The `deno test` arguments of a group, for the given paths (all of the group's by default). The
 * `related` flags apply only to a group that `selectable` allows; any other runs whole.
 */
export function testArgs(
  group: TestGroup,
  paths = group.paths,
  extra: string[] = [],
  related: string[] = [],
): string[] {
  const ignored = ignoredBy(group)
  const ignore = ignored.length ? [`--ignore=${ignored.join(`,`)}`] : []
  return [
    `test`,
    `--no-prompt`,
    ...group.serial ? [] : [`--parallel`],
    ...group.flags,
    ...ignore,
    ...extra,
    ...selectable(group) ? related : [],
    ...paths,
  ]
}

/** The paths inside the folders of `group` that another group or another task runs. */
function ignoredBy(group: TestGroup): string[] {
  const named = GROUPS.filter((other) => other !== group).flatMap((other) => other.paths)
  return [...named, ...ELSEWHERE].filter((path) =>
    group.paths.some((root) => root !== path && covers(root, path))
  )
}

/** The group whose paths hold `path` and do not ignore it. Undefined when no group tests it. */
export function groupOf(path: string): TestGroup | undefined {
  const clean = path.replace(/^\.\//, ``).replace(/\/$/, ``)
  return GROUPS.find((group) =>
    group.paths.some((root) => covers(root, clean)) &&
    !ignoredBy(group).some((ignored) => covers(ignored, clean))
  )
}

/**
 * Test files that tasks of their own run: `test:integration`, `test:files`, and `video:test`, which
 * needs ffmpeg (CI step `video`). The last entry is the scratch folders that tests make and delete
 * in `tests/` while `deno test` looks for test files there.
 */
const ELSEWHERE = [
  `tests/integration`,
  `tests/files`,
  `infra/scripts/video-cut-flow.test.ts`,
  `tests/.scratch-*`,
]

/**
 * The shell test files CI runs: GitHub's `shell-tests` job (`shell-tests.sh`) runs the ones
 * directly in `infra/scripts`, ci.yml's `backup-restore` the other one.
 */
const SHELL_TESTS_RUN = /^(infra\/scripts\/[^/]+\.test\.sh|infra\/backup\/restore\.test\.sh)$/

/** The files among `files` that no group tests and no other task or CI step runs. */
export function ungrouped(files: string[]): string[] {
  return files.filter((file) => {
    const clean = file.replace(/^\.\//, ``)
    if (clean.endsWith(`.sh`)) return !SHELL_TESTS_RUN.test(clean)
    return !groupOf(file) && !ELSEWHERE.some((root) => covers(root, clean))
  })
}

/**
 * What is wrong with the paths of `groups`, a sentence each: a path named twice, whose permissions
 * would depend on the order of the groups, and a named test file that is not among `files`.
 */
export function tableFaults(files: string[], groups = GROUPS): string[] {
  const existing = new Set(files)
  const paths = groups.flatMap((group) => group.paths)
  const twice = new Set(paths.filter((path, index) => paths.indexOf(path) !== index))
  const gone = paths.filter((path) => /\.test\.tsx?$/.test(path) && !existing.has(path))
  return [
    ...Array.from(
      twice,
      (path) => `${path} is named twice: keep it only in the group whose permissions it needs.`,
    ),
    ...gone.map((path) => `${path} does not exist: remove it from its group, or correct its path.`),
  ]
}

/**
 * Whether a pull request may run only the files of `group` whose imports reach a change: it runs no
 * program, and reads and preloads nothing from disk but paths whose change runs every test or the
 * tests `READERS` lists, so its imports are all else it depends on.
 */
export function selectable(group: TestGroup): boolean {
  return group.flags.every((flag) =>
    flag.startsWith(`--allow-env`) ||
    flag.startsWith(`--allow-read=`) &&
      flag.slice(`--allow-read=`.length).split(`,`)
        .every((path) => runsAll(path) && !readByWholeGroups(path)) ||
    flag.startsWith(`--preload=`) && runsAll(flag.slice(`--preload=`.length))
  )
}

/** The changes in the output of `git diff --name-status --no-renames -z`. */
export function changesOf(output: string): Change[] {
  const fields = output.split(`\0`)
  const changes: Change[] = []
  for (let i = 0; i + 1 < fields.length; i += 2) {
    changes.push({ path: fields[i + 1], deleted: fields[i] === `D` })
  }
  return changes
}

/** Runs `git <args>` and returns its stdout; throws with its stderr when it fails. */
async function git(args: string[]): Promise<string> {
  const { success, stdout, stderr } = await new Deno.Command(`git`, { args }).output()
  const decoder = new TextDecoder()
  if (!success) throw new Error(`git ${args[0]} failed: ${decoder.decode(stderr).trim()}`)
  return decoder.decode(stdout)
}

/** The Woodpecker events of a pull request: a push to it, and an edit of its title. */
const PULL_REQUEST_EVENTS = [`pull_request`, `pull_request_metadata`]

/**
 * Limit eligible groups to tests whose imports reach a change, or that `READERS` lists for it.
 * Locally, opt in with `--changed`. A change under a path in `full` runs every test.
 * Git status includes staged and unstaged edits, plus new files that a diff against HEAD misses.
 *
 * CI fetches the target branch and the history back to it before either test job: on Woodpecker
 * the secrets step does, on GitHub the checkout.
 * Diff from the merge base so a newer change on the target alone cannot trigger every test.
 * A missing base fails the run instead of silently changing coverage.
 */
export async function relatedFlags(
  local: boolean,
  env = (name: string) => Deno.env.get(name),
  run = git,
  full: string[] = [],
): Promise<{ flags: string[]; note?: string }> {
  const event = env(`CI_PIPELINE_EVENT`) ?? ``
  const target = PULL_REQUEST_EVENTS.includes(event) && env(`CI_COMMIT_TARGET_BRANCH`)
  let changes: Change[] = []
  if (target) {
    const ref = `refs/remotes/origin/${target}`
    try {
      changes = changesOf(
        await run([`diff`, `--name-status`, `--no-renames`, `-z`, `${ref}...HEAD`]),
      )
    } catch (error) {
      throw new Error(
        `cannot find the files this pull request changed: ${(error as Error).message}`,
      )
    }
  } else if (local && !event) {
    let status: string
    try {
      status = await run([
        `status`,
        `--porcelain=v1`,
        `-z`,
        `--no-renames`,
        `--untracked-files=all`,
      ])
    } catch {
      return { flags: [], note: `every test runs: git status failed` }
    }
    for (const entry of status.split(`\0`).filter(Boolean)) {
      const path = entry.slice(3)
      // Only ordinary additions and edits are safe to trace in an unfinished checkout.
      if (!/^(?:[AM][M ]| M|\?\?) /.test(entry) || !/\.tsx?$/.test(path)) {
        return { flags: [], note: `every test runs: cannot trace ${path}` }
      }
      changes.push({ path, deleted: false })
    }
  } else {
    return { flags: [] }
  }
  const reason = runAllReason(changes, full)
  if (reason) return { flags: [], note: `every test runs: ${reason}` }
  const edited = changes.filter((change) => !change.deleted).map((change) => change.path)
  // A test file counts as related to itself, so naming a reader runs it.
  const readers = edited.flatMap((path) => {
    const entry = readersOf(path)
    return [...entry?.tests ?? [], ...entry?.integration ?? []]
  })
  return {
    flags: Array.from(new Set([...edited, ...readers]), (path) => `--related=${path}`),
    note: `only the tests that import or read the ${changes.length} changed files run`,
  }
}

/**
 * The number of test files `deno test` ran, read from its `running N tests from` lines and, under
 * `--parallel`, which prints none, from the `./file => test` prefix of its result lines.
 */
export function filesRun(output: string): number {
  const lines = output.replace(ANSI, ``)
    .matchAll(/^(?:running \d+ tests? from (\S+)|(\.\/\S+) => )/gm)
  return new Set(Array.from(lines, ([, serial, parallel]) => serial ?? parallel)).size
}

/** The log line that says how many of `total` test files ran and how many were skipped. */
export function filesLine(task: string, run: number, total: number): string {
  return `${task}: ${run} of ${total} test files ran; ${total - run} skipped, ` +
    `their imports reach no change`
}

/**
 * Every `*.test.ts`, `*.test.tsx` and `*.test.sh` file git tracks or would track: new files count.
 * Ignored folders (`node_modules`, `.volumes`, build output) and deleted files do not.
 */
export async function testFiles(): Promise<string[]> {
  const list = async (...flags: string[]) =>
    (await git([`ls-files`, `-z`, ...flags, `*.test.ts`, `*.test.tsx`, `*.test.sh`]))
      .split(`\0`).filter(Boolean)
  const deleted = new Set(await list(`-d`))
  return (await list(`-co`, `--exclude-standard`)).filter((file) => !deleted.has(file))
}

/** Test and step counts read from `deno test` summary lines. */
export interface Totals {
  passed: number
  failed: number
  ignored: number
  steps: number
}

/** Adds up the counts of every `ok | … passed …` or `FAILED | …` line in `output`. */
export function totalsOf(output: string): Totals {
  const totals: Totals = { passed: 0, failed: 0, ignored: 0, steps: 0 }
  for (const line of output.replace(ANSI, ``).split(`\n`)) {
    if (!SUMMARY.test(line)) continue
    for (
      const [, count, kind, steps] of line.matchAll(
        /(\d+) (passed|failed|ignored)(?: \((\d+) steps?\))?/g,
      )
    ) {
      totals[kind as `passed` | `failed` | `ignored`] += Number(count)
      if (kind === `passed`) totals.steps += Number(steps ?? 0)
    }
  }
  return totals
}

/** Counts and group outcomes for the final line, failure reports and exit status. */
export function summaryOf(runs: readonly Run[], seconds: number) {
  let silent = 0
  const results = runs.map((run) => {
    if (!missingCounts(run)) return run
    silent++
    return { ...run, success: false }
  })
  const totals = totalsOf(runs.map((run) => run.output).join(`\n`))
  const counts = `${totals.passed} passed (${totals.steps} steps) | ${totals.failed} failed` +
    (totals.ignored ? ` | ${totals.ignored} ignored` : ``)
  const failed = results.filter((run) => !run.success).length
  let line = failed
    ? `test: FAILED | ${counts} | ${failed} of ${runs.length} groups failed | ${seconds}s`
    : `test: ok | ${counts} | ${runs.length} groups | ${seconds}s`
  if (silent) {
    line += ` | INCOMPLETE: no counts from ${silent} stopped group${silent > 1 ? `s` : ``}`
  }
  return { line, results, failed }
}

/**
 * Everything printed for a failed group: its failures, why it stopped and the command that runs it
 * again. A verbose run has printed the group's output already.
 */
export function reportOf(run: Run, paths: string[], args: string[], verbose: boolean): string {
  return [
    verbose ? undefined : failuresOf(run.output),
    stoppedOf(run, args, paths),
    `\nFailed: deno ${args.join(` `)}\n`,
  ].filter((part) => part !== undefined).join(`\n`)
}

/**
 * Two groups at a time hide the small groups' start-up behind the large one.
 * UNIT_ENV limits each parallel group to four workers.
 */
const JOBS = 2

/** Runs `tasks` with at most `limit` at a time and returns their results in order. */
async function pool<T>(
  tasks: (() => Promise<T>)[],
  limit: number,
  stop?: AbortSignal,
): Promise<T[]> {
  const results: T[] = []
  let next = 0
  const worker = async () => {
    while (next < tasks.length && !stop?.aborted) {
      const index = next++
      results[index] = await tasks[index]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
  return results
}

/** Runs the given paths, each with its group's permissions, printing everything as it comes. */
async function runPaths(paths: string[], extra: string[], stop?: AbortSignal): Promise<number> {
  const runs = new Map<TestGroup, string[]>()
  for (const path of paths) {
    const group = groupOf(path)
    if (!group) {
      console.error(`No test group covers ${path}; the groups are in infra/scripts/test.ts.`)
      return 2
    }
    runs.set(group, [...runs.get(group) ?? [], path])
  }
  let code = 0
  const red: string[] = []
  for (const [group, groupPaths] of runs) {
    if (stop?.aborted) return 1
    const mark = groupMark()
    const label = `deno task test ${groupPaths.join(` `)}`
    const child = new Deno.Command(`deno`, {
      args: testArgs(group, groupPaths, extra),
      env: { ...UNIT_ENV, [mark]: `1` },
    }).spawn()
    let cleaning: Promise<void> | undefined
    const onStop = () => {
      cleaning = stopGroup(mark, label)
    }
    stop?.addEventListener(`abort`, onStop, { once: true })
    const { success, signal } = await child.status
    stop?.removeEventListener(`abort`, onStop)
    if (cleaning) await cleaning
    if (stop?.aborted) return 1
    if (signal) console.log(`Stopped: ${groupPaths.join(` `)}: killed by ${signal}`)
    if (!success) {
      code = 1
      red.push(groupPaths.join(` `))
    }
  }
  // A later group's output buries an earlier failure; a single group's end already names it.
  if (runs.size > 1) { for (const failed of red) console.log(`Failed: deno task test ${failed}`) }
  return code
}

/**
 * Runs every group, a few at a time, and prints failures and one summary line, or everything. The
 * `related` flags limit the groups that `selectable` allows.
 */
async function runAll(
  extra: string[],
  verbose: boolean,
  related: string[],
  stop?: AbortSignal,
): Promise<number> {
  const files = await testFiles()
  const faults = tableFaults(files)
  if (faults.length) {
    console.error(`The test groups in infra/scripts/test.ts need a fix:`)
    for (const fault of faults) console.error(`  ${fault}`)
    return 2
  }
  const missing = ungrouped(files)
  if (missing.length) {
    console.error(
      `Nothing runs these test files. Move a TypeScript one into a folder that a group in ` +
        `infra/scripts/test.ts runs, or name it in one; ` +
        `move a shell one directly into infra/scripts/, where CI's shell-tests job runs it:`,
    )
    for (const file of missing.sort()) console.error(`  ${file}`)
    return 2
  }
  const started = performance.now()
  const args = (group: TestGroup) => testArgs(group, group.paths, extra, related)
  const run = (group: TestGroup) => () => capture(args(group), undefined, stop)
  const parallel = GROUPS.filter((group) => !group.serial)
  const serial = GROUPS.filter((group) => group.serial)
  if (stop?.aborted) return 1
  const runs = await pool(parallel.map(run), JOBS, stop)
  for (const group of serial) {
    if (stop?.aborted) break
    runs.push(await run(group)())
  }
  if (stop?.aborted) return 1
  const order = [...parallel, ...serial]
  const seconds = Math.round((performance.now() - started) / 1000)
  const { line, results, failed } = summaryOf(runs, seconds)
  results.forEach((result, index) => {
    if (verbose) console.log(result.output)
    if (result.success) return
    console.log(reportOf(result, order[index].paths, args(order[index]), verbose))
  })
  if (related.length) {
    const output = results.map((result) => result.output).join(`\n`)
    console.log(filesLine(`test`, filesRun(output), files.filter((file) => groupOf(file)).length))
  }
  const failures = results.flatMap((result, index) => failuresIn(result, order[index].paths))
  if (failures.length) console.log([`Failed tests:`, ...failures].join(`\n  `))
  console.log(line)
  if (failed) console.log(`One file with all its output: deno task test <file>`)
  return failed ? 1 : 0
}

if (import.meta.main) {
  if (Deno.args[0] === `--runs-all`) {
    const changed = await new Response(Deno.stdin.readable).text()
    console.log(pushPlan(changed.split(`\n`).filter(Boolean)).join(`\n`))
    Deno.exit(0)
  }
  const stop = new AbortController()
  const onSignal = () => {
    if (!stop.signal.aborted) stop.abort()
  }
  for (const signal of [`SIGINT`, `SIGTERM`, `SIGHUP`] as const) {
    Deno.addSignalListener(signal, onSignal)
  }
  const verbose = Deno.args.includes(`--verbose`) || Deno.env.get(`CI`) === `true`
  const extra = Deno.args.filter((arg) =>
    arg.startsWith(`-`) && arg !== `--verbose` && arg !== `--changed`
  )
  const paths = Deno.args.filter((arg) => !arg.startsWith(`-`))
  if (paths.length) Deno.exit(await runPaths(paths, extra, stop.signal))
  const { flags, note } = await relatedFlags(Deno.args.includes(`--changed`))
  if (note) console.log(`test: ${note}`)
  Deno.exit(await runAll(extra, verbose, flags, stop.signal))
}
