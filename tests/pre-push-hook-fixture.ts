/// <reference lib="deno.ns" />
/**
 * Shared fixture for the `tests/pre-push-hook*.test.ts` files: a git
 * repository of its own pushing to a bare remote in a temp folder, with fake `deno`, `sleep`,
 * `timeout` and `heavy.sh` limiter binaries on PATH.
 *
 * The fake `deno` records every call and exits with the status the push asks for; its `install`
 * stalls on its first `FAKE_DENO_INSTALL_STALLS` calls, fails on its first
 * `FAKE_DENO_INSTALL_FAILS`, then passes. With `FAKE_DENO_RED` set, only
 * that task (or `check`, the scoped type check) fails instead, printing `FAKE_DENO_RED_OUTPUT`,
 * on stderr for `lint:check` and on stdout for the others. The repository holds the real
 * `infra/scripts/heavy.sh`, pointed at a fake limiter that counts its slots. One call is not faked:
 * the hook's question to `infra/scripts/test.ts --runs-all` goes to this checkout's own runner, so
 * the tests see the one list CI reads.
 */
import { parse } from "@std/jsonc"
import { fromFileUrl } from "@std/path"

const HOOK = new URL(`../.githooks/pre-push`, import.meta.url)
const HEAVY = new URL(`../infra/scripts/heavy.sh`, import.meta.url)
const ROOT = fromFileUrl(new URL(`..`, import.meta.url))

/** The Deno version the fake `deno` reports, as on a host newer than the pinned 2.9.7. */
export const HOST_DENO = `2.9.9`

// Never calls the real deno; the depth variable stops it from running itself. SLOT says whether
// the call ran inside the fake limiter's slot. `--version` answers HOST_DENO unlogged. `upgrade`
// writes a pinned binary to its --output path: a script that runs this fake with FAKE_DENO_PINNED
// set, so its calls are logged as `pinned <version>: …`. With FAKE_DENO_UPGRADE_FAILS set it leaves
// half a file there and fails, as a dropped download does.
const FAKE_DENO = `#!/bin/sh
if [ "$1" = --version ]; then
  echo "deno \${FAKE_DENO_PINNED:-${HOST_DENO}} (stable, release, x86_64-unknown-linux-gnu)"
  exit 0
fi
[ -n "$FAKE_DENO_DEPTH" ] && exit 99
export FAKE_DENO_DEPTH=1
case "$*" in
  "run "*" infra/scripts/early-guards.ts")
    [ ! -f infra/scripts/early-guards.ts ] || exec "$REAL_DENO" "$@"
    [ "$FAKE_DENO_RED" = early-guards ] || exit 0
    echo "$FAKE_DENO_RED_OUTPUT" >&2
    exit 1
    ;;
esac
printf '%s%s LANG=%s LC_ALL=%s GIT_DIR=%s SLOT=%s\\n' \\
  "\${FAKE_DENO_PINNED:+pinned $FAKE_DENO_PINNED: }" "$*" "$LANG" "$LC_ALL" "$GIT_DIR" \\
  "$FAKE_HEAVY_SLOT" >> "$FAKE_DENO_LOG"
if [ "$*" = "run --quiet infra/scripts/test.ts --runs-all" ]; then
  [ -n "$FAKE_RUNNER_FAILS" ] && exit 1
  # The pushes' HOME is the temp folder; the real runner needs the cache \`deno install\` filled.
  export HOME="$REAL_HOME"
  unset XDG_CACHE_HOME
  [ -n "$REAL_XDG_CACHE_HOME" ] && export XDG_CACHE_HOME="$REAL_XDG_CACHE_HOME"
  [ -n "$REAL_DENO_DIR" ] && export DENO_DIR="$REAL_DENO_DIR"
  exec "$REAL_DENO" run --quiet --config "\${REAL_ROOT}deno.jsonc" "\${REAL_ROOT}infra/scripts/test.ts" \\
    --runs-all
fi
if [ "$1" = upgrade ]; then
  while [ $# -gt 0 ]; do
    case $1 in --version) version=$2 ;; --output) output=$2 ;; esac
    shift
  done
  [ -n "$FAKE_DENO_UPGRADE_FAILS" ] && { echo half > "$output"; exit 1; }
  printf '#!/bin/sh\\nexport FAKE_DENO_PINNED=%s\\nexec %s "$@"\\n' "$version" "$0" > "$output"
  chmod +x "$output"
  exit 0
fi
if [ "$1" = install ]; then
  attempt=$(grep -cE '^(pinned [^ ]+ )?install' "$FAKE_DENO_LOG")
  [ "$attempt" -le "$FAKE_DENO_INSTALL_STALLS" ] && exec "$REAL_SLEEP" 9.43
  [ "$attempt" -le "$FAKE_DENO_INSTALL_FAILS" ] &&
    exit 1
  exit 0
fi
[ -n "$FAKE_DENO_EDIT" ] && echo edited >> "$FAKE_DENO_EDIT"
# As a test making a scratch repository does: with the hook's GIT_DIR it hits the pushing one.
git init -q "$FAKE_DENO_SCRATCH" || exit 98
if [ -n "$FAKE_DENO_RED" ]; then
  [ "$2" = "$FAKE_DENO_RED" ] || [ "$1" = "$FAKE_DENO_RED" ] || exit 0
  # deno lint reports on stderr.
  if [ "$2" = lint:check ]; then printf '%s\\n' "$FAKE_DENO_RED_OUTPUT" >&2
  else printf '%s\\n' "$FAKE_DENO_RED_OUTPUT"; fi
  exit 1
fi
exit "$FAKE_DENO_STATUS"
`

// The limiter heavy.sh runs when HEAVY_SH names it: logs one line per slot. With FAKE_HEAVY_EXIT
// set, it exits with that code without running the command, as the real one does with 75.
const FAKE_HEAVY = `#!/bin/sh
[ -n "$FAKE_HEAVY_EXIT" ] && exit "$FAKE_HEAVY_EXIT"
echo slot >> "$FAKE_HEAVY_LOG"
export FAKE_HEAVY_SLOT=1
exec "$@"
`

// Records each wait instead of waiting, so a retried install costs the test no time.
const FAKE_SLEEP = `#!/bin/sh
printf '%s\\n' "$*" >> "$FAKE_SLEEP_LOG"
`

// Logs what stands before an install attempt's command (the flags and the deadline), and shortens
// the deadline of an attempt that stalls, so the real timeout kills it soon. The depth limit stops
// it from running itself and still allows a `timeout` under a `timeout`.
const FAKE_TIMEOUT = `#!/bin/sh
[ "\${FAKE_TIMEOUT_DEPTH:-0}" -ge 5 ] && exit 99
export FAKE_TIMEOUT_DEPTH=$((\${FAKE_TIMEOUT_DEPTH:-0} + 1))
case "$*" in
  *" deno install --frozen")
    args="$*"
    echo "\${args% deno install --frozen}" >> "$FAKE_TIMEOUT_LOG"
    attempt=$(($(grep -cE '^(pinned [^ ]+ )?install' "$FAKE_DENO_LOG") + 1))
    if [ "$attempt" -le "$FAKE_DENO_INSTALL_STALLS" ]; then
      exec "$REAL_TIMEOUT" --foreground 2 deno install --frozen
    fi
    ;;
esac
exec "$REAL_TIMEOUT" "$@"
`

/** The tools the hook, git and the fakes run in a scoped check; `timeout` is not one. */
const HOOK_TOOLS = [`cat`, `chmod`, `find`, `git`, `grep`, `mktemp`, `sed`, `sh`, `sort`, `tee`]

/** The absolute path of `name` on this process's PATH, or `` without one. */
function which(name: string): string {
  for (const folder of Deno.env.get(`PATH`)!.split(`:`)) {
    try {
      if (Deno.statSync(`${folder}/${name}`).isFile) return `${folder}/${name}`
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound)) throw error
    }
  }
  return ``
}

/** A logged `install` call, from the host Deno or a pinned one. */
const INSTALL_LINE = /^(pinned \S+ )?install/

/** A logged call asking the runner which path runs every test. */
const RUNNER_LINE = /^(pinned \S+ )?run --quiet infra\/scripts\/test\.ts --runs-all /

/** Formats one expected fake-deno `deno task` call line. */
export const call = (task: string, slot = ``) =>
  `task ${task} LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 GIT_DIR= SLOT=${slot}`

/** The scoped check's type check of `files`, outside any heavy.sh slot. */
export const typeCheck = (...files: string[]) =>
  `check --quiet infra/scripts/scoped-types.d.ts ${
    files.join(` `)
  } LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 GIT_DIR= SLOT=`

/** The scoped check's run of the test files `files`. */
export const testRun = (...files: string[]) => call(`test ${files.join(` `)}`)

/** The scoped check's whole-repository parts, outside any heavy.sh slot. */
export const SCOPED_CHECK = [`fmt:check`, `lint:check`].map((task) => call(task))

const config = parse(await Deno.readTextFile(new URL(`../deno.jsonc`, import.meta.url))) as {
  tasks: { [`check:all`]: { command: string } }
}

/** Every task `check:all` runs, as its command in deno.jsonc names them, in its order. */
export const PARTS = config.tasks[`check:all`].command.split(`check.ts `)[1].split(` `)

/** The full check's calls: each part, in one heavy.sh slot. */
export const FULL_CHECK = PARTS.map((task) => call(task, `1`))
export const FORMAT_CHECK = call(`fmt:check`)
export const FROZEN_INSTALL = `install --frozen LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 GIT_DIR= SLOT=`

/** Handle to the temporary repository and fake-binary logs for one hook test. */
export interface Repo {
  /** The work tree's path. */
  work: string
  /**
   * Runs git in the work tree, or in `cwd`; `checkStatus` is what the fake `deno task` exits with,
   * and the fake appends a line to the file `editDuringCheck` while it runs.
   */
  git(
    args: string[],
    checkStatus?: number,
    cwd?: string,
    editDuringCheck?: string,
  ): Promise<{ code: number; output: string }>
  /** The fake deno's calls other than `install` and the runner's, one line each. */
  calls(): Promise<string[]>
  /** The fake deno's `install` calls, one line each. */
  installs(): Promise<string[]>
  /** The hook's `--runs-all` calls, one line each. */
  runnerCalls(): Promise<string[]>
  /** Makes the runner fail from now on, as a broken `infra/scripts/test.ts` does. */
  failRunner(): void
  /** The fake `sleep`'s waits in seconds, one line each. */
  sleeps(): Promise<string[]>
  /** Makes the fake `deno install --frozen` fail from now on, as a stale `deno.lock` does. */
  staleLock(): void
  /** Makes the fake `deno install --frozen` fail its first `times` calls, as a network drop does. */
  failInstall(times: number): void
  /** Makes the fake `deno install --frozen` hang on its first `times` calls, as a stall does. */
  stallInstall(times: number): void
  /** What stood before each install's command under `timeout`: its flags and deadline. */
  limits(): Promise<string[]>
  /** From now on the pushes run on a PATH with the fakes and a few tools, without `timeout`. */
  withoutTimeout(): Promise<void>
  /** From now on only `task` (or `check`) fails, printing `output`; the other tasks pass. */
  red(task: string, output: string): void
  /** Makes the fake limiter exit with `code` from now on, without running the check. */
  limiterExits(code: number): void
  /** Sets `FULL_CHECK=1` in the environment of every push from now on. */
  fullCheck(): void
  /** How many heavy.sh slots the pushes took. */
  slots(): Promise<number>
  /** The sha the bare remote holds for a branch, or `` when it has none. */
  remoteSha(branch: string): Promise<string>
  /** The pushes' XDG_CACHE_HOME, where the hook keeps pinned Deno binaries. */
  cache: string
  /** Unsets XDG_CACHE_HOME for every push from now on and returns the cache under HOME. */
  homeCache(): string
  /** Makes the fake `deno upgrade` fail from now on, as a failed download does. */
  failUpgrade(): void
}

/** A work tree whose `main` is pushed to a bare remote, with the hook installed afterwards. */
export async function withRepo(test: (repo: Repo) => Promise<void>) {
  const dir = await Deno.makeTempDir({ prefix: `pre-push-` })
  try {
    for (const sub of [`bin`, `hooks`, `work`]) await Deno.mkdir(`${dir}/${sub}`)
    await Deno.writeTextFile(`${dir}/bin/deno`, FAKE_DENO, { mode: 0o755 })
    await Deno.writeTextFile(`${dir}/bin/heavy`, FAKE_HEAVY, { mode: 0o755 })
    await Deno.writeTextFile(`${dir}/bin/sleep`, FAKE_SLEEP, { mode: 0o755 })
    // A host without `timeout` gets no fake one, so the hook sees what it would see outside a test.
    const realTimeout = which(`timeout`)
    if (realTimeout) {
      await Deno.writeTextFile(`${dir}/bin/timeout`, FAKE_TIMEOUT, { mode: 0o755 })
    }
    await Deno.copyFile(HOOK, `${dir}/hooks/pre-push`)
    const timeoutLog = `${dir}/timeout.log`
    await Deno.writeTextFile(timeoutLog, ``)
    let installStalls = 0
    let path = `${dir}/bin:${Deno.env.get(`PATH`)}`
    const log = `${dir}/deno.log`
    const sleepLog = `${dir}/sleep.log`
    const heavyLog = `${dir}/heavy.log`
    await Deno.writeTextFile(log, ``)
    await Deno.writeTextFile(sleepLog, ``)
    await Deno.writeTextFile(heavyLog, ``)
    let installFails = 0
    let red = { task: ``, output: `` }
    let limiterExit = ``
    let fullCheck = ``
    const cache = `${dir}/cache`
    let xdgCache = cache
    let upgradeFails = ``
    let runnerFails = ``

    const run = async (cwd: string, args: string[], checkStatus = 0, editDuringCheck = ``) => {
      // By its full path: `--allow-run=git` does not cover a `git` found on a PATH of the test's own.
      const { code, stdout, stderr } = await new Deno.Command(which(`git`), {
        args,
        cwd,
        clearEnv: true,
        env: {
          PATH: path,
          REAL_SLEEP: which(`sleep`),
          REAL_TIMEOUT: realTimeout,
          FAKE_TIMEOUT_LOG: timeoutLog,
          FAKE_DENO_INSTALL_STALLS: String(installStalls),
          HOME: dir,
          GIT_CONFIG_NOSYSTEM: `1`,
          GIT_CONFIG_GLOBAL: `/dev/null`,
          GIT_AUTHOR_NAME: `Test`,
          GIT_AUTHOR_EMAIL: `test@example.com`,
          GIT_COMMITTER_NAME: `Test`,
          GIT_COMMITTER_EMAIL: `test@example.com`,
          FAKE_DENO_LOG: log,
          FAKE_DENO_STATUS: String(checkStatus),
          FAKE_DENO_EDIT: editDuringCheck,
          FAKE_DENO_SCRATCH: `${dir}/scratch`,
          FAKE_DENO_INSTALL_FAILS: String(installFails),
          FAKE_SLEEP_LOG: sleepLog,
          FAKE_DENO_RED: red.task,
          FAKE_DENO_RED_OUTPUT: red.output,
          HEAVY_SH: `${dir}/bin/heavy`,
          FAKE_HEAVY_LOG: heavyLog,
          FAKE_HEAVY_EXIT: limiterExit,
          FULL_CHECK: fullCheck,
          XDG_CACHE_HOME: xdgCache,
          FAKE_DENO_UPGRADE_FAILS: upgradeFails,
          FAKE_RUNNER_FAILS: runnerFails,
          REAL_DENO: which(`deno`),
          REAL_ROOT: ROOT,
          REAL_HOME: Deno.env.get(`HOME`) ?? ``,
          REAL_XDG_CACHE_HOME: Deno.env.get(`XDG_CACHE_HOME`) ?? ``,
          REAL_DENO_DIR: Deno.env.get(`DENO_DIR`) ?? ``,
        },
      }).output()
      const decoder = new TextDecoder()
      return { code, output: decoder.decode(stdout) + decoder.decode(stderr) }
    }
    const must = async (cwd: string, args: string[]) => {
      const result = await run(cwd, args)
      if (result.code !== 0) throw new Error(`git ${args.join(` `)}: ${result.output}`)
      return result.output
    }

    const lines = async () => (await Deno.readTextFile(log)).split(`\n`).filter(Boolean)
    const work = `${dir}/work`
    await must(dir, [`init`, `-q`, `--bare`, `remote.git`])
    await must(work, [`init`, `-q`, `-b`, `main`])
    await Deno.writeTextFile(`${work}/a.txt`, `one\n`)
    await Deno.mkdir(`${work}/infra/scripts`, { recursive: true })
    await Deno.copyFile(HEAVY, `${work}/infra/scripts/heavy.sh`)
    await must(work, [`add`, `a.txt`, `infra`])
    await must(work, [`commit`, `-qm`, `one`])
    await must(work, [`remote`, `add`, `origin`, `${dir}/remote.git`])
    await must(work, [`push`, `-q`, `origin`, `main`])
    await must(work, [`config`, `core.hooksPath`, `${dir}/hooks`])

    await test({
      work,
      git: (args, checkStatus, cwd = work, editDuringCheck) =>
        run(cwd, args, checkStatus, editDuringCheck),
      calls: async () =>
        (await lines()).filter((line) => !INSTALL_LINE.test(line) && !RUNNER_LINE.test(line)),
      runnerCalls: async () => (await lines()).filter((line) => RUNNER_LINE.test(line)),
      failRunner: () => {
        runnerFails = `1`
      },
      installs: async () => (await lines()).filter((line) => INSTALL_LINE.test(line)),
      sleeps: async () => (await Deno.readTextFile(sleepLog)).split(`\n`).filter(Boolean),
      staleLock: () => {
        installFails = 99
      },
      failInstall: (times) => {
        installFails = times
      },
      stallInstall: (times) => {
        installStalls = times
      },
      limits: async () => (await Deno.readTextFile(timeoutLog)).split(`\n`).filter(Boolean),
      withoutTimeout: async () => {
        await Deno.mkdir(`${dir}/tools`)
        for (const tool of HOOK_TOOLS) await Deno.symlink(which(tool), `${dir}/tools/${tool}`)
        if (realTimeout) await Deno.remove(`${dir}/bin/timeout`)
        path = `${dir}/bin:${dir}/tools`
      },
      red: (task, output) => {
        red = { task, output }
      },
      limiterExits: (code) => {
        limiterExit = String(code)
      },
      fullCheck: () => {
        fullCheck = `1`
      },
      slots: async () => (await Deno.readTextFile(heavyLog)).split(`\n`).filter(Boolean).length,
      remoteSha: async (branch) =>
        (await must(`${dir}/remote.git`, [
          `for-each-ref`,
          `--format=%(objectname)`,
          `refs/heads/${branch}`,
        ])).trim(),
      cache,
      homeCache: () => {
        xdgCache = ``
        return `${dir}/.cache`
      },
      failUpgrade: () => {
        upgradeFails = `1`
      },
    })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** Commits a change to deno.lock, which runs the full check, on a new branch `feature`. */
export async function change(repo: Repo) {
  await repo.git([`switch`, `-qc`, `feature`])
  await commitFiles(repo, [`deno.lock`])
}

/** Commits files, each holding `base`, on main and makes that commit origin/main. */
export async function onMain(repo: Repo, paths: string[]) {
  for (const path of paths) {
    const file = `${repo.work}/${path}`
    await Deno.mkdir(file.slice(0, file.lastIndexOf(`/`)), { recursive: true })
    await Deno.writeTextFile(file, `base\n`)
  }
  await repo.git([`add`, `.`])
  await repo.git([`commit`, `-qm`, `base`])
  await repo.git([`update-ref`, `refs/remotes/origin/main`, `HEAD`])
}

/** Commits new files, each holding its own path, on the current branch. */
export async function commitFiles(repo: Repo, paths: string[]) {
  for (const path of paths) {
    const file = `${repo.work}/${path}`
    await Deno.mkdir(file.slice(0, file.lastIndexOf(`/`)), { recursive: true })
    await Deno.writeTextFile(file, `${path}\n`)
  }
  await repo.git([`add`, `.`])
  await repo.git([`commit`, `-qm`, `files`])
}

/** Commits new files on a new branch `feature` and pushes it with a green check. */
export async function pushFiles(repo: Repo, paths: string[]) {
  await repo.git([`switch`, `-qc`, `feature`])
  await commitFiles(repo, paths)
  return repo.git([`push`, `origin`, `feature`], 0)
}

/** Pushes HEAD's tree again, in a new commit on a new branch, with a red check. */
export async function pushSameTree(repo: Repo, branch = `again`) {
  await repo.git([`switch`, `-qc`, branch])
  await repo.git([`commit`, `-q`, `--allow-empty`, `-m`, `same tree`])
  return repo.git([`push`, `origin`, branch], 1)
}
