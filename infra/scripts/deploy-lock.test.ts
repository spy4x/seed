/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { fromFileUrl, join } from "@std/path"
import { stub } from "@std/testing/mock"
import { deployLockPath, withDeployLock } from "./deploy-lock.ts"
import { readDeployTarget } from "./deploy.ts"

const ROOT = fromFileUrl(new URL("../../", import.meta.url))
const WAITING = "Another deploy of this app is running"
const SHORT = { waitMs: 100, intervalMs: 10 }

/** Runs `body` with a fresh folder under `tests/`, the one directory this test block may write. */
async function inScratch(body: (dir: string) => Promise<void>): Promise<void> {
  const dir = await Deno.realPath(
    await Deno.makeTempDir({ dir: join(ROOT, "tests"), prefix: ".scratch-deploy-lock-" }),
  )
  try {
    await body(dir)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** Waits until `ready` says so, and fails with `what` after 60 s. */
async function waitFor(what: string, ready: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 60_000
  while (!await ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

/** The permissions `deno task deploy` runs the script with, `$HOME` expanded. */
async function taskPermissions(home: string): Promise<string[]> {
  const config = parse(await Deno.readTextFile(join(ROOT, "deno.jsonc"))) as {
    tasks: { deploy: { command: string } }
  }
  const flags = config.tasks.deploy.command.match(/deno run (.*) \.\/infra\/scripts\/deploy\.ts/)!
  return flags[1].split(" ").map((flag) => flag.replaceAll(`"`, "").replaceAll("$HOME", home))
}

/** A clean git checkout to deploy, fake `ssh` and `rsync` that log their runs, and a home. */
interface Sandbox {
  repo: string
  home: string
  git: (...args: string[]) => Promise<void>
  server: string
  retarget: (variable: string) => Promise<void>
  log: () => Promise<string[]>
  /** Lets the deploys started with `hold` finish their first step. */
  release: () => Promise<void>
  /** A file in the checkout, which makes its tree dirty. */
  dirty: () => Promise<void>
  /** Starts the real deploy.ts; `hold` makes its fake commands wait for {@link release}. */
  deploy: (run: string, options?: DeployOptions) => Running
}

interface DeployOptions {
  remote?: boolean
  hold?: boolean
  /** Variables over the deploy's own; `FAIL` is the exit code of every fake command. */
  env?: Record<string, string>
  args?: string[]
}

interface Running {
  child: Deno.ChildProcess
  output: () => string
  done: Promise<number>
}

async function inSandbox(body: (sandbox: Sandbox) => Promise<void>): Promise<void> {
  await inScratch(async (dir) => {
    const [repo, bin, home] = ["repo", "bin", "home"].map((name) => join(dir, name))
    const logFile = join(dir, "log")
    const releaseFile = join(dir, "release")
    await Deno.mkdir(join(repo, "infra/envs"), { recursive: true })
    await Deno.mkdir(bin)
    await Deno.mkdir(home)
    const server = join(dir, "server")
    await Deno.mkdir(server)
    await Deno.mkdir(join(dir, "other"))
    await Deno.writeTextFile(logFile, "")
    await Deno.writeTextFile(
      join(repo, ".gitignore"),
      "infra/envs/.env.prod\nchangelog.json\nignored\n",
    )
    await Deno.mkdir(join(repo, "apps/mpa"), { recursive: true })
    await Deno.writeTextFile(join(repo, "apps/mpa/source"), "tested")
    await Deno.writeTextFile(join(repo, "AGENTS.seed.md"), "")
    await Deno.writeTextFile(join(repo, "deno.jsonc"), "{}")
    await Deno.writeTextFile(join(repo, "apps/mpa/changelog.json"), "generated")
    await Deno.writeTextFile(join(repo, "infra/envs/.env.example"), "ENV=dev\n")
    for (const [name, path] of [["prod", "~/app"], ["other", "Joe's app; touch unexpected"]]) {
      await Deno.writeTextFile(
        join(repo, "infra/envs/.env." + name),
        `ENV=prod\nSSH_TO_SERVER=deploy@home.example.net\nPATH_ON_SERVER="${path}"\n` +
          "PROXY_HTTPS_HOST_PORT=443\nPROXY_HTTP_HOST_PORT=80\n",
      )
    }
    // The loop ends by itself after 60 s, so a failed test leaves no process behind for long.
    await Deno.writeTextFile(
      join(bin, "step"),
      `#!/bin/sh
echo "start $RUN $TOOL" >>"${logFile}"
if [ -n "$LOSE" ]; then
  kill -KILL "$(cat holder)"
  # A sent signal is not proof of exit. Wait for the kernel to release the session lock.
  flock -w 5 app.deploy.lock true || exit 98
fi
i=0
while [ -n "$HOLD" ] && [ ! -e "${releaseFile}" ] && [ $i -lt 3000 ]; do sleep 0.02; i=$((i+1)); done
echo "end $RUN $TOOL" >>"${logFile}"
exit \${FAIL:-0}
`,
      { mode: 0o755 },
    )
    // Run the lock protocol and remote guards under real sh and flock. Replace only the payload.
    const fake = `#!/bin/sh
[ -z "$IN_FAKE" ] || exit 99
export IN_FAKE=1 TOOL=\${0##*/}
if [ "$TOOL" = rsync ] && [ -n "$EDIT_ENV" ]; then
  for arg do prev=$last; last=$arg; done
  if [ "$last" = deploy@home.example.net:app.next ]; then
    echo "DEMO_MODE=$EDIT_ENV" > "${repo}/infra/envs/.env.prod"
  else
    cp -p "$prev" "${server}/received" || exit 96
    printf %s "$prev" > "${server}/path"
    [ "$RUN" != failure ] || exit 7
  fi
fi
if [ "$TOOL" = rsync ] && [ "$SNAPSHOT" = yes ]; then
  for arg do prev=$last; last=$arg; done
  if [ "$last" = deploy@home.example.net:app.next ]; then
    echo edited > "${repo}/apps/mpa/source"
    test "$(cat "$prev/apps/mpa/source")" = tested &&
      test "$(cat "$prev/apps/mpa/changelog.json")" = generated &&
      test ! -e "$prev/apps/mpa/ignored" || exit 95
  fi
fi
cd "${server}" || exit 1
case "$TOOL" in
  ssh)
    for cmd do :; done
    case "$cmd" in
      *'flock -w '*)
        [ -z "$NO_LOCK" ] || exit 127
        if [ -n "$TIMEOUT" ]; then cmd=$(printf %s "$cmd" | sed 's/flock -w 1800/flock -w 0.05/g'); fi
        echo "$$" > holder
        exec sh -c "$cmd";;
      *' && sh -c '*) exec sh -c "\${cmd%% && sh -c *} && step";;
    esac;;
  rsync)
    for arg do
      case "$arg" in --rsync-path=*) cmd=\${arg#*=}; exec sh -c "\${cmd%rsync}step";; esac
    done;;
esac
exec step
`
    for (const name of ["ssh", "rsync"]) {
      await Deno.writeTextFile(join(bin, name), fake, { mode: 0o755 })
    }
    const git = async (...args: string[]) => {
      const { success } = await new Deno.Command("git", { args, cwd: repo }).output()
      expect(success, `git ${args.join(" ")}`).toBe(true)
    }
    await git("init", "-q")
    await git("add", "-A")
    await git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "app")

    const info = await new Deno.Command(Deno.execPath(), { args: ["info", "--json"] }).output()
    const { denoDir } = JSON.parse(new TextDecoder().decode(info.stdout))
    const permissions = await taskPermissions(home)
    const started: Running[] = []
    const release = () => Deno.writeTextFile(releaseFile, "")
    const log = async () => (await Deno.readTextFile(logFile)).split("\n").filter(Boolean)
    try {
      await body({
        repo,
        home,
        git,
        server,
        retarget: async (variable) => {
          const file = join(repo, "infra/envs/.env.prod")
          const original = await Deno.readTextFile(file)
          const value = variable === "SSH_TO_SERVER" ? "other.example.net" : "other"
          const changed = original.replace(new RegExp(variable + "=.*"), variable + "=" + value)
          await Deno.writeTextFile(file, changed)
        },
        log,
        release,
        dirty: () => Deno.writeTextFile(join(repo, "untracked"), ""),
        deploy: (run, { remote, hold, env, args = [] } = {}) => {
          const client = remote ? join(dir, "other") : home
          const child = new Deno.Command(Deno.execPath(), {
            args: [
              "run",
              "--no-prompt",
              `--config=${join(ROOT, "deno.jsonc")}`,
              ...permissions.map((flag) => flag.replace(home, client)),
              join(ROOT, "infra/scripts/deploy.ts"),
              ...args,
            ],
            cwd: repo,
            env: {
              HOME: client,
              DENO_DIR: denoDir,
              PATH: `${bin}:${Deno.env.get("PATH")}`,
              RUN: run,
              HOLD: hold ? "1" : "",
              ...env,
            },
            stdout: "piped",
            stderr: "piped",
          }).spawn()
          let output = ""
          const read = async (stream: ReadableStream<Uint8Array>) => {
            const decoder = new TextDecoder()
            for await (const chunk of stream) output += decoder.decode(chunk, { stream: true })
          }
          const streams = Promise.all([read(child.stdout), read(child.stderr)])
          const done = child.status.then(async ({ code }) => {
            await streams
            return code
          })
          const running = { child, output: () => output, done }
          started.push(running)
          return running
        },
      })
    } finally {
      // Lets every fake command end, the ones a killed deploy left behind too.
      await release()
      // A passing test has seen its deploys end; a failed one may leave one waiting on the lock.
      for (const { child } of started) {
        try {
          child.kill("SIGKILL")
        } catch {
          // It ended already.
        }
      }
      await Promise.all(started.map((running) => running.done))
      await waitFor("every fake command to end", async () => {
        const lines = await log()
        return lines.filter((line) => line.startsWith("start")).length ===
          lines.filter((line) => line.startsWith("end")).length
      })
    }
  })
}

/** Run the shipped upgrade task against a fake engine in the sandbox's server directory. */
async function prepareUpgrade(server: string, name = "app") {
  const app = join(server, name)
  await Deno.mkdir(join(app, "infra/envs"), { recursive: true })
  await Deno.mkdir(join(app, ".volumes/postgres18"), { recursive: true })
  await Deno.writeTextFile(
    join(app, "infra/envs/.env"),
    "PROJECT=test\nDB_NAME=db\nDB_USER=user\nENV=prod\n",
  )
  const config = parse(await Deno.readTextFile(join(ROOT, "deno.jsonc"))) as {
    tasks: Record<string, { command: string }>
  }
  const command = config.tasks["db:upgrade"].command.replace(
    "deno run ",
    `deno run --config="${ROOT}deno.jsonc" `,
  ).replaceAll("./infra/scripts/", `"${ROOT}infra/scripts/"`)
  await Deno.writeTextFile(
    join(app, "deno.json"),
    JSON.stringify({ tasks: { "db:upgrade": command } }),
  )
  await Deno.writeTextFile(
    join(app, "docker"),
    `#!/bin/sh
set -eu
touch engine
for lock in deploy step; do
  if flock -n "$PWD.$lock.lock" true; then echo "$lock $*" >> unlocked; fi
done
case "$FAIL:$*" in
  *server_version_num) if test -e new; then echo 190000; else echo 180000; fi;;
  *pg_dumpall*) if test "$FAIL" = ""; then echo '-- PostgreSQL database cluster dump complete'; fi;;
  *"up -d --no-deps db") touch new;;
  # The restore feeds the dump: a psql that quits before reading it makes the upgrade fail.
  *"psql"*" -q") cat > /dev/null;;
  *"start api worker"|:*"stop api worker")
    touch paused
    timeout 30 sh -c 'until test -e resume; do sleep 0.05; done'
    if test "$FAIL" = restart; then exit 7; fi;;
esac
`,
    { mode: 0o755 },
  )
  return (fail = "") =>
    new Deno.Command(Deno.execPath(), {
      args: ["task", "db:upgrade"],
      cwd: app,
      env: { PATH: `${app}:${Deno.env.get("PATH")}`, FAIL: fail },
    }).output()
}

for (
  const [fail, phase] of [
    ["", "after build"],
    ["dump", "during recovery"],
    ["restart", "during failed recovery"],
  ]
) {
  Deno.test(`deploy waits for upgrade ${phase} then proceeds`, async () => {
    await inSandbox(async (sandbox) => {
      const upgrade = await prepareUpgrade(sandbox.server)
      const app = join(sandbox.server, "app")
      const running = upgrade(fail)
      try {
        let exited = false
        running.then(() => exited = true)
        await waitFor(
          "upgrade to pause",
          () => exited || Deno.stat(join(app, "paused")).then(() => true, () => false),
        )
        if (exited) throw new Error(new TextDecoder().decode((await running).stderr))
        const next = sandbox.deploy("next", { env: { TIMEOUT: "1" } })
        expect(await next.done, next.output()).toBe(1)
        expect(next.output()).toContain("Waiting for the server")
        expect(await sandbox.log()).toEqual([])
        const duplicate = await upgrade()
        expect(new TextDecoder().decode(duplicate.stderr)).toContain("Cannot lock this app")
        expect(duplicate.success).toBe(false)
      } finally {
        await Deno.writeTextFile(join(app, "resume"), "")
        await running
      }
      const result = await running
      await expect(Deno.stat(join(app, "unlocked"))).rejects.toBeInstanceOf(Deno.errors.NotFound)
      const output = new TextDecoder().decode(result.stderr)
      expect(result.code, output).toBe(fail ? 1 : 0)
      if (fail) {
        expect(output).toContain(
          fail === "restart" ? "could not be started again" : "were started again",
        )
      }
      expect(await sandbox.deploy("after", { env: { TIMEOUT: "1" } }).done).toBe(0)
    })
  })
}

for (const lock of ["deploy", "step", "unwritable"]) {
  Deno.test(`upgrade refuses before engine access when ${lock} lock is unavailable`, async () => {
    await inScratch(async (dir) => {
      const name = "Joe's app"
      const upgrade = await prepareUpgrade(dir, name)
      const app = join(dir, name)
      if (lock === "unwritable") await Deno.mkdir(app + ".step.lock")
      using file = lock === "unwritable"
        ? undefined
        : await Deno.open(app + "." + lock + ".lock", { create: true, write: true })
      await file?.lock(true)
      await Deno.writeTextFile(join(app, "resume"), "")
      const result = await upgrade()
      expect(result.success, new TextDecoder().decode(result.stderr)).toBe(false)
      await expect(Deno.stat(join(app, "engine"))).rejects.toBeInstanceOf(Deno.errors.NotFound)
    })
  })
}

/** A deploy that holds the lock: its fake first step runs until the release. */
async function startHolding(sandbox: Sandbox): Promise<Running> {
  const first = sandbox.deploy("first", { hold: true })
  let exited = false
  first.done.then(() => exited = true)
  await waitFor("its first step", async () => exited || (await sandbox.log()).length > 0)
  expect(exited, first.output()).toBe(false)
  return first
}

/** Install the workstation selector in the fake home. Only the real HEAD can pass. */
async function demo({ repo, home }: Sandbox) {
  await Deno.writeTextFile(join(repo, "infra/envs/.env.prod"), "DEMO_MODE=true\n", { append: true })
  await Deno.mkdir(join(home, ".local/lib"), { recursive: true })
  const selector = join(home, ".local/lib/seed-hourly.sh")
  await Deno.writeTextFile(
    selector,
    `#!/bin/sh
set -eu
test "$1" = --verify && test "$2" = "$(git rev-parse HEAD)" || exit 92
echo called >> "$HOME/calls"
case "$RUN" in
  failed) echo "$2"; exit 1;;
  empty) exit 0;;
  malformed) echo "$2 extra";;
  wrong) echo 0000000000000000000000000000000000000000;;
  edited) echo edit >> apps/mpa/source; echo "$2";;
  moved) git -c user.name=t -c user.email=t@example.com commit --allow-empty -qm next; echo "$2";;
  *) echo "$2";;
esac
`,
    { mode: 0o755 },
  )
  return selector
}

for (const run of ["ordinary", "demo", "failure"]) {
  Deno.test(`env snapshot survives a mid-copy edit and is removed after ${run} transfer`, async () => {
    await inSandbox(async (sandbox) => {
      if (run === "demo") await demo(sandbox)
      const file = join(sandbox.repo, "infra/envs/.env.prod")
      const original = await Deno.readFile(file)
      const edit = run === "demo" ? "false" : "true"
      const deploy = sandbox.deploy(run, { env: { EDIT_ENV: edit } })
      expect(await deploy.done, deploy.output()).toBe(run === "failure" ? 7 : 0)
      expect(await Deno.readTextFile(file)).toBe(`DEMO_MODE=${edit}\n`)
      const received = join(sandbox.server, "received")
      expect(await Deno.readFile(received)).toEqual(original)
      expect((await Deno.stat(received)).mode! & 0o777).toBe(0o600)
      const path = await Deno.readTextFile(join(sandbox.server, "path"))
      expect(path.startsWith(sandbox.home + "/.local/state/seed-deploy/")).toBe(true)
      await expect(Deno.stat(path)).rejects.toThrow(Deno.errors.NotFound)
    })
  })
}

Deno.test("a product's own demo deploys without the Seed scheduler", async () => {
  await inSandbox(async (sandbox) => {
    await Deno.remove(await demo(sandbox))
    await sandbox.git("rm", "AGENTS.seed.md")
    await sandbox.git(
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "commit",
      "-qm",
      "product",
    )
    expect(await sandbox.deploy("product").done).toBe(0)
  })
})

for (
  const reason of [
    "missing",
    "failed",
    "empty",
    "malformed",
    "wrong",
    "edited",
    "moved",
    "staged",
    "untracked",
    "unborn",
  ]
) {
  Deno.test(`demo refuses ${reason} before SSH even with --allow-dirty`, async () => {
    await inSandbox(async (sandbox) => {
      const selector = await demo(sandbox)
      if (reason === "missing") await Deno.remove(selector)
      if (reason === "unborn") await sandbox.git("symbolic-ref", "HEAD", "refs/heads/empty")
      if (reason === "untracked" || reason === "staged") await sandbox.dirty()
      if (reason === "staged") await sandbox.git("add", "untracked")
      const run = sandbox.deploy(reason, { args: ["--allow-dirty"] })
      expect(await run.done).toBe(1)
      if (reason === "unborn") expect(run.output()).toContain("HEAD")
      expect(await sandbox.log()).toEqual([])
      await expect(Deno.stat(join(sandbox.server, "holder"))).rejects.toThrow(Deno.errors.NotFound)
    })
  })
}

Deno.test("demo rechecks every retry and copies only the tested source and changelog", async () => {
  await inSandbox(async (sandbox) => {
    await demo(sandbox)
    await Deno.writeTextFile(join(sandbox.repo, "apps/mpa/ignored"), "local")
    for (const run of ["first", "retry"]) {
      const deploy = sandbox.deploy(run, { env: { SNAPSHOT: "yes" } })
      const code = await deploy.done
      expect(code, deploy.output()).toBe(0)
      expect(await Deno.readTextFile(join(sandbox.repo, "apps/mpa/source"))).toBe("edited\n")
      await sandbox.git("restore", "apps/mpa/source")
    }
    expect(await Deno.readTextFile(join(sandbox.home, "calls"))).toBe("called\n".repeat(4))
  })
})

/** The first deploy holds the lock in its first step, and the second has printed that it waits. */
async function startTwo(sandbox: Sandbox): Promise<[Running, Running]> {
  const first = await startHolding(sandbox)
  const second = sandbox.deploy("second")
  let exited = false
  second.done.then(() => exited = true)
  await waitFor("the second deploy", () => exited || second.output().includes(WAITING))
  expect(second.output()).toContain(WAITING)
  expect((await sandbox.log()).filter((line) => line.includes("second"))).toEqual([])
  return [first, second]
}

Deno.test("a second deploy of an app waits for the running one, then succeeds", async () => {
  await inSandbox(async (sandbox) => {
    const [first, second] = await startTwo(sandbox)
    await sandbox.release()
    expect([await first.done, await second.done]).toEqual([0, 0])
    const runs = (await sandbox.log()).map((line) => line.split(" ")[1])
    expect(runs.join(" ")).toMatch(/^(first )+(second ?)+$/)
    expect(runs.filter((run) => run === "second").length).toBe(runs.length / 2)
  })
})

/** Observe real contention, failing early if the second client started writing or exited. */
async function startRemote(sandbox: Sandbox): Promise<Running> {
  const next = sandbox.deploy("next", { remote: true })
  let exited = false
  next.done.then(() => exited = true)
  await waitFor(
    "server contention",
    async () =>
      exited || next.output().includes("Waiting for the server") ||
      (await sandbox.log()).length > 1,
  )
  expect(await sandbox.log()).toEqual(["start first rsync"])
  expect(next.output()).toContain("Waiting for the server")
  return next
}

Deno.test("deploys from separate homes wait on the server through cleanup", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    const next = await startRemote(sandbox)
    await sandbox.release()
    expect([await first.done, await next.done]).toEqual([0, 0])
    expect((await sandbox.log()).slice(15, 17)).toEqual(["end first ssh", "start next rsync"])
  })
})

Deno.test("the server lock times out without starting a copy", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    const next = sandbox.deploy("next", { remote: true, env: { TIMEOUT: "1" } })
    expect(await next.done).toBe(1)
    expect(next.output()).toContain("Waiting for the server")
    expect(next.output()).toContain("flock")
    expect(await sandbox.log()).toEqual(["start first rsync"])
    await sandbox.release()
    expect(await first.done).toBe(0)
  })
})

Deno.test("a checkout dirtied during the server wait is refused before staging", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    const next = await startRemote(sandbox)
    await sandbox.dirty()
    await sandbox.release()
    expect([await first.done, await next.done]).toEqual([0, 1])
    expect(next.output()).toContain("The working tree has uncommitted changes")
    expect((await sandbox.log()).some((line) => line.includes("next"))).toBe(false)
  })
})

for (const args of [[], ["--allow-dirty"]]) {
  Deno.test(`a linked library refuses a deploy with ${args.join() || "no flag"}`, async () => {
    await inSandbox(async (sandbox) => {
      await Deno.writeTextFile(join(sandbox.repo, "linked.txt"), `ts-libs ${"a".repeat(40)}\n`)
      const refused = sandbox.deploy("refused", { args })
      expect(await refused.done, refused.output()).toBe(1)
      expect(refused.output()).toContain("run deno task unlink")
      expect(await sandbox.log()).toEqual([])
    })
  })
}

Deno.test("a checkout linked during the server wait is refused before staging", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    const next = await startRemote(sandbox)
    await Deno.writeTextFile(join(sandbox.repo, "deno.jsonc"), `{ "links": ["./vendor/ts-libs"] }`)
    await sandbox.git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qam", "l")
    await sandbox.release()
    expect([await first.done, await next.done]).toEqual([0, 1])
    expect(next.output()).toContain("run deno task unlink")
    expect((await sandbox.log()).some((line) => line.includes("next"))).toBe(false)
  })
})

for (const variable of ["SSH_TO_SERVER", "PATH_ON_SERVER", "DEMO_MODE"]) {
  Deno.test(`a change to ${variable} during the server wait stops the deploy`, async () => {
    await inSandbox(async (sandbox) => {
      const first = await startHolding(sandbox)
      if (variable === "DEMO_MODE") await demo({ ...sandbox, home: join(sandbox.home, "../other") })
      const next = await startRemote(sandbox)
      await sandbox.retarget(variable)
      await sandbox.release()
      expect([await first.done, await next.done]).toEqual([0, 1])
      expect(next.output()).toContain("The deploy target changed")
      expect((await sandbox.log()).some((line) => line.includes("next"))).toBe(false)
    })
  })
}

Deno.test("another app runs independently with a literal shell path", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    const other = sandbox.deploy("other", { remote: true, args: ["infra/envs/.env.other"] })
    expect(await other.done, other.output()).toBe(0)
    const lock = join(sandbox.server, "Joe's app; touch unexpected.deploy.lock")
    expect((await Deno.stat(lock)).isFile).toBe(true)
    await sandbox.release()
    expect(await first.done).toBe(0)
  })
})

Deno.test("a failed server lock stops before staging", async () => {
  await inSandbox(async (sandbox) => {
    const failed = sandbox.deploy("failed", { env: { NO_LOCK: "1" } })
    expect(await failed.done).toBe(1)
    expect(failed.output()).toContain("flock")
    expect(await sandbox.log()).toEqual([])
  })
})

Deno.test("losing the lock session stops after the active copy", async () => {
  await inSandbox(async (sandbox) => {
    const failed = sandbox.deploy("failed", { env: { LOSE: "1" } })
    expect(await failed.done).toBe(1)
    expect(await sandbox.log()).toEqual(["start failed rsync", "end failed rsync"])
  })
})

Deno.test("a killed deploy frees the server after its surviving step ends", async () => {
  await inSandbox(async (sandbox) => {
    const first = await startHolding(sandbox)
    first.child.kill("SIGKILL")
    await first.child.status
    const next = await startRemote(sandbox)
    await sandbox.release()
    let exited = false
    next.done.then(() => exited = true)
    await waitFor("the next deploy to end", () => exited)
    expect(await next.done, next.output()).toBe(0)
    expect(next.output()).not.toContain(WAITING)
  })
})

Deno.test("a deploy that waited checks the tree as it is after the wait", async () => {
  await inSandbox(async (sandbox) => {
    const [first, second] = await startTwo(sandbox)
    await sandbox.dirty()
    await sandbox.release()
    expect([await first.done, await second.done]).toEqual([0, 1])
    expect(second.output()).toContain("The working tree has uncommitted changes")
    expect((await sandbox.log()).filter((line) => line.includes("second"))).toEqual([])
  })
})

Deno.test("a failed step ends the deploy with its exit code", async () => {
  await inSandbox(async (sandbox) => {
    const failed = sandbox.deploy("failed", { env: { FAIL: "7" } })
    expect(await failed.done, failed.output()).toBe(7)
    expect(await sandbox.log()).toEqual(["start failed rsync", "end failed rsync"])
    expect(await sandbox.deploy("next", { remote: true }).done).toBe(0)
  })
})

Deno.test("a deploy that cannot place its lock says why and runs no step", async () => {
  await inSandbox(async (sandbox) => {
    const noServer = sandbox.deploy("a", { args: ["infra/envs/.env.example"] })
    expect(await noServer.done).toBe(1)
    expect(noServer.output()).toContain("SSH_TO_SERVER")
    expect(noServer.output()).toContain("in infra/envs/.env.example")
    const noHome = sandbox.deploy("b", { env: { HOME: "" } })
    expect(await noHome.done).toBe(1)
    expect(noHome.output()).toContain("HOME is not set")
    expect(await sandbox.log()).toEqual([])
  })
})

/** The lock file of the app an env file with these two values deploys. */
function lockOf(home: string, server: string, path: string): string {
  return deployLockPath(home, readDeployTarget({ SSH_TO_SERVER: server, PATH_ON_SERVER: path }))
}

Deno.test("every way of writing one app directory gives one lock file", () => {
  const [first, ...rest] = ["app", "~/app/", "app/", "./app", "~/./app", "x/..//app"]
    .map((path) => lockOf("/home/a", "h", path))
  expect(rest).toEqual(rest.map(() => first))
  expect(first.startsWith("/home/a/.local/state/seed-deploy/")).toBe(true)
})

Deno.test("a deploy to another server or directory is not blocked", async () => {
  await inScratch(async (home) => {
    const held = lockOf(home, "prod", "/srv/app")
    await withDeployLock(held, async () => {
      for (const other of [lockOf(home, "staging", "/srv/app"), lockOf(home, "prod", "/srv/b")]) {
        expect(await withDeployLock(other, () => Promise.resolve("ran"), SHORT)).toBe("ran")
      }
    })
  })
})

Deno.test("a deploy that waited too long names the lock file and what to check", async () => {
  await inScratch(async (home) => {
    const path = lockOf(home, "h", "app")
    await withDeployLock(path, async () => {
      const waited = withDeployLock(path, () => Promise.resolve(), SHORT)
      const message = await waited.then(() => "ran", (err: Error) => err.message)
      expect(message).toContain(path)
      expect(message).toContain("Check for a hung `deno task deploy` process")
    })
  })
})

Deno.test("a deploy whose wait ran out while its timers were late does not run", async () => {
  await inScratch(async (home) => {
    const path = lockOf(home, "h", "app")
    using logged = stub(console, "log")
    let waited: Promise<string> | undefined
    await withDeployLock(path, async () => {
      waited = withDeployLock(path, () => Promise.resolve("ran"), SHORT)
        .catch((err: Error) => err.message)
      await waitFor("the first refusal", () => logged.calls.length > 0)
      // Blocks the event loop past the deadline, as a loaded machine can.
      const late = performance.now() + 2 * SHORT.waitMs
      while (performance.now() < late);
    })
    expect(await waited).toContain("Another deploy has held")
    expect(await withDeployLock(path, () => Promise.resolve("ran"), SHORT)).toBe("ran")
  })
})

Deno.test("a deploy that throws or fails frees the lock", async () => {
  await inScratch(async (home) => {
    const path = lockOf(home, "h", "app")
    await expect(withDeployLock(path, () => Promise.reject(new Error("broke")))).rejects.toThrow(
      "broke",
    )
    expect(await withDeployLock(path, () => Promise.resolve(3), SHORT)).toBe(3)
    expect(await withDeployLock(path, () => Promise.resolve(0), SHORT)).toBe(0)
  })
})

Deno.test("a lock folder that cannot be made fails at once with its own error", async () => {
  await inScratch(async (dir) => {
    // A file where the folder belongs, which also stops a root user.
    await Deno.writeTextFile(join(dir, ".local"), "")
    const path = lockOf(dir, "h", "app")
    const failed = withDeployLock(path, () => Promise.resolve(), SHORT)
    const error = await failed.then(() => undefined, (err: Error) => err)
    expect(error?.message).not.toContain("Another deploy")
    expect(["AlreadyExists", "NotADirectory"]).toContain(error?.name)
  })
})
