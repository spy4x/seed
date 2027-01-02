/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { fromFileUrl, join } from "@std/path"
import {
  HOURLY_ENV_KEYS,
  hourlyCommandEnv,
  parseHourlyGate,
  planFromEnvFile,
  readHourlyGateEnv,
} from "./deploy.ts"
import { EXAMPLE_ENV_FILE } from "./deploy.ts"
import { readEnvFile } from "./env-file.ts"

const ROOT = fromFileUrl(new URL("../../", import.meta.url))
const ENV_FILE = "infra/envs/.env.home"

async function safeValues(): Promise<Record<string, string>> {
  const example = await readEnvFile(EXAMPLE_ENV_FILE)
  const filled = Object.fromEntries(
    Object.entries(example).map(([key, value]) => [key, value ? `safe-${key}` : ""]),
  )
  return {
    ...filled,
    ENV: "prod",
    SSH_TO_SERVER: "deploy@home.example.net",
    PATH_ON_SERVER: "/srv/app",
    PROXY_HTTPS_HOST_PORT: "443",
    PROXY_HTTP_HOST_PORT: "80",
    COMPOSE_PROFILES: "",
    MPA_DOMAIN: "",
    ADMIN_DOMAIN: "",
  }
}

Deno.test("parseHourlyGate accepts absent, empty, and valid instance names", () => {
  expect(parseHourlyGate(undefined, ENV_FILE)).toBeUndefined()
  expect(parseHourlyGate("", ENV_FILE)).toBeUndefined()
  expect(parseHourlyGate("product", ENV_FILE)).toBe("product")
  expect(parseHourlyGate("Product_2-main", ENV_FILE)).toBe("Product_2-main")
})

Deno.test("parseHourlyGate rejects unsafe instance names and names the env file", () => {
  for (const bad of ["../seed", "a/b", "-lead", "with space", "a.env", "prod;id"]) {
    expect(() => parseHourlyGate(bad, ENV_FILE)).toThrow(ENV_FILE)
    expect(() => parseHourlyGate(bad, ENV_FILE)).toThrow("HOURLY_GATE")
  }
})

Deno.test("planFromEnvFile rejects an invalid HOURLY_GATE", async () => {
  const example = await readEnvFile(EXAMPLE_ENV_FILE)
  const values = { ...(await safeValues()), HOURLY_GATE: "../escape" }
  const reader = (path: string) => Promise.resolve(path === EXAMPLE_ENV_FILE ? example : values)
  await expect(planFromEnvFile(ENV_FILE, reader)).rejects.toThrow("HOURLY_GATE")
})

Deno.test("readHourlyGateEnv keeps only HOURLY_ENV_KEYS and fails clearly when missing", async () => {
  const path = "/home/u/.config/seed-hourly/product.env"
  const loaded = await readHourlyGateEnv("/home/u", "product", (file) => {
    expect(file).toBe(path)
    return Promise.resolve({
      HOURLY_GITHUB_REPO: "acme/product",
      HOURLY_WOODPECKER_REPO_ID: "7",
      PATH: "/evil/bin",
      HOME: "/evil",
      LD_PRELOAD: "/evil.so",
    })
  })
  expect(loaded).toEqual({
    HOURLY_GITHUB_REPO: "acme/product",
    HOURLY_WOODPECKER_REPO_ID: "7",
  })
  await expect(
    readHourlyGateEnv("/home/u", "missing", () => Promise.reject(new Deno.errors.NotFound())),
  ).rejects.toThrow("/home/u/.config/seed-hourly/missing.env")
})

Deno.test("hourlyCommandEnv strips ambient HOURLY_* vars and applies only config values", () => {
  const ambient: Record<string, string> = {
    PATH: "/usr/bin",
    ...Object.fromEntries(HOURLY_ENV_KEYS.map((key) => [key, `ambient-${key}`])),
  }
  const cleared = hourlyCommandEnv(undefined, ambient)
  expect(cleared.PATH).toBe("/usr/bin")
  for (const key of HOURLY_ENV_KEYS) expect(key in cleared).toBe(false)

  const configured = hourlyCommandEnv({ HOURLY_GITHUB_REPO: "acme/product" }, ambient)
  expect(configured.PATH).toBe("/usr/bin")
  expect(configured.HOURLY_GITHUB_REPO).toBe("acme/product")
  expect("HOURLY_WOODPECKER_REPO_ID" in configured).toBe(false)
})

interface Sandbox {
  repo: string
  home: string
  server: string
  git: (...args: string[]) => Promise<void>
  log: () => Promise<string[]>
  release: () => Promise<void>
  dirty: () => Promise<void>
  deploy: (
    run: string,
    opts?: { remote?: boolean; hold?: boolean; env?: Record<string, string>; args?: string[] },
  ) => { child: Deno.ChildProcess; output: () => string; done: Promise<number> }
}

async function waitFor(what: string, ready: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 60_000
  while (!await ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

async function taskPermissions(home: string): Promise<string[]> {
  const config = parse(await Deno.readTextFile(join(ROOT, "deno.jsonc"))) as {
    tasks: { deploy: { command: string } }
  }
  const flags = config.tasks.deploy.command.match(/deno run (.*) \.\/infra\/scripts\/deploy\.ts/)!
  return flags[1].split(" ").map((flag) => flag.replaceAll(`"`, "").replaceAll("$HOME", home))
}

async function inSandbox(body: (sandbox: Sandbox) => Promise<void>): Promise<void> {
  const dir = await Deno.realPath(
    await Deno.makeTempDir({ dir: join(ROOT, "tests"), prefix: ".scratch-hourly-gate-" }),
  )
  const [repo, bin, home, server, other] = ["repo", "bin", "home", "server", "other"].map((n) =>
    join(dir, n)
  )
  const logFile = join(dir, "log")
  const releaseFile = join(dir, "release")
  const started: { child: Deno.ChildProcess; output: () => string; done: Promise<number> }[] = []
  const release = () => Deno.writeTextFile(releaseFile, "")
  const log = async () => (await Deno.readTextFile(logFile)).split("\n").filter(Boolean)
  try {
    await Deno.mkdir(join(repo, "infra/envs"), { recursive: true })
    await Deno.mkdir(join(repo, "apps/mpa"), { recursive: true })
    for (const p of [bin, home, server, other]) await Deno.mkdir(p)
    await Deno.writeTextFile(logFile, "")
    await Deno.writeTextFile(join(repo, ".gitignore"), "infra/envs/.env.prod\nchangelog.json\n")
    await Deno.writeTextFile(join(repo, "apps/mpa/source"), "tested")
    await Deno.writeTextFile(join(repo, "apps/mpa/changelog.json"), "generated")
    await Deno.writeTextFile(join(repo, "AGENTS.seed.md"), "")
    await Deno.writeTextFile(join(repo, "deno.jsonc"), "{}")
    await Deno.writeTextFile(join(repo, "infra/envs/.env.example"), "ENV=dev\n")
    await Deno.writeTextFile(
      join(repo, "infra/envs/.env.prod"),
      "ENV=prod\nSSH_TO_SERVER=deploy@home.example.net\nPATH_ON_SERVER=~/app\n" +
        "PROXY_HTTPS_HOST_PORT=443\nPROXY_HTTP_HOST_PORT=80\n",
    )
    await Deno.writeTextFile(
      join(bin, "step"),
      `#!/bin/sh
echo "start $RUN $TOOL" >>"${logFile}"
i=0
while [ -n "$HOLD" ] && [ ! -e "${releaseFile}" ] && [ $i -lt 600 ]; do sleep 0.1; i=$((i+1)); done
echo "end $RUN $TOOL" >>"${logFile}"
exit \${FAIL:-0}
`,
      { mode: 0o755 },
    )
    const fake = `#!/bin/sh
[ -z "$IN_FAKE" ] || exit 99
export IN_FAKE=1 TOOL=\${0##*/}
cd "${server}" || exit 1
case "$TOOL" in
  ssh)
    for cmd do :; done
    case "$cmd" in
      *'flock -w '*) echo "$$" > holder; exec sh -c "$cmd";;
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
    await body({
      repo,
      home,
      server,
      git,
      log,
      release,
      dirty: () => Deno.writeTextFile(join(repo, "untracked"), ""),
      deploy: (run, { remote, hold, env, args = [] } = {}) => {
        const client = remote ? other : home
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
    await release()
    for (const { child } of started) {
      try {
        child.kill("SIGKILL")
      } catch {
        // Already exited.
      }
    }
    await Promise.all(started.map((r) => r.done))
    await Deno.remove(dir, { recursive: true })
  }
}

async function gatedProduct(
  sandbox: Sandbox,
  options: { demo?: boolean; config?: string; removeChangelog?: boolean } = {},
) {
  await sandbox.git("rm", "AGENTS.seed.md")
  if (options.removeChangelog) await Deno.remove(join(sandbox.repo, "apps/mpa/changelog.json"))
  await sandbox.git(
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.com",
    "commit",
    "-qm",
    "product",
  )
  const envFile = join(sandbox.repo, "infra/envs/.env.prod")
  const extra = `HOURLY_GATE=product\nDEMO_MODE=${options.demo ? "true" : "false"}\n`
  await Deno.writeTextFile(envFile, extra, { append: true })
  const configDir = join(sandbox.home, ".config/seed-hourly")
  await Deno.mkdir(configDir, { recursive: true })
  const configPath = join(configDir, "product.env")
  await Deno.writeTextFile(
    configPath,
    options.config ??
      "HOURLY_GITHUB_REPO=acme/product\nHOURLY_WOODPECKER_REPO_ID=7\n" +
        "HOURLY_WOODPECKER_URL=https://ci.example.test\n",
  )
  await Deno.mkdir(join(sandbox.home, ".local/lib"), { recursive: true })
  const selector = join(sandbox.home, ".local/lib/seed-hourly.sh")
  await Deno.writeTextFile(
    selector,
    `#!/bin/sh
set -eu
test "$1" = --verify && test "$2" = "$(git rev-parse HEAD)" || exit 92
echo called >> "$HOME/calls"
printf 'repo=%s id=%s url=%s state=%s merge=%s shards=%s evil=%s\\n' \\
  "\${HOURLY_GITHUB_REPO-}" "\${HOURLY_WOODPECKER_REPO_ID-}" "\${HOURLY_WOODPECKER_URL-}" \\
  "\${HOURLY_STATE_DIR-}" "\${HOURLY_MERGE_LOCK_DIR-}" "\${HOURLY_WORKFLOW_SHARDS-}" \\
  "\${EVIL_VAR-}" >> "$HOME/seen-env"
case "$RUN" in
  failed) echo "$2"; exit 1;;
  empty) exit 0;;
  wrong) echo 0000000000000000000000000000000000000000;;
  moved) git -c user.name=t -c user.email=t@example.com commit --allow-empty -qm next; echo "$2";;
  *) echo "$2";;
esac
`,
    { mode: 0o755 },
  )
  return { configPath, selector }
}

for (const isDemo of [false, true]) {
  Deno.test(`HOURLY_GATE gates product ${isDemo ? "demo" : "prod"} with verified snapshot`, async () => {
    await inSandbox(async (sandbox) => {
      await gatedProduct(sandbox, { demo: isDemo, removeChangelog: !isDemo })
      const deploy = sandbox.deploy("ok", {
        env: {
          HOURLY_STATE_DIR: "/ambient/state",
          HOURLY_WORKFLOW_SHARDS: '{"ambient":[]}',
        },
      })
      const code = await deploy.done
      expect(code, deploy.output()).toBe(0)
      expect(await Deno.readTextFile(join(sandbox.home, "calls"))).toBe("called\n".repeat(2))
      const seen = await Deno.readTextFile(join(sandbox.home, "seen-env"))
      expect(seen).toContain(
        "repo=acme/product id=7 url=https://ci.example.test state= merge= shards= evil=",
      )
    })
  })
}

Deno.test("HOURLY_GATE strips ambient HOURLY_* and ignores non-HOURLY_* config keys", async () => {
  await inSandbox(async (sandbox) => {
    await gatedProduct(sandbox, {
      config: "HOURLY_GITHUB_REPO=acme/product\nEVIL_VAR=injected\n",
    })
    const deploy = sandbox.deploy("ok", {
      env: {
        HOURLY_GITHUB_REPO: "evil/repo",
        HOURLY_WOODPECKER_REPO_ID: "999",
        HOURLY_STATE_DIR: "/ambient/state",
      },
    })
    expect(await deploy.done, deploy.output()).toBe(0)
    const seen = await Deno.readTextFile(join(sandbox.home, "seen-env"))
    expect(seen.trim().split("\n")[0]).toBe(
      "repo=acme/product id= url= state= merge= shards= evil=",
    )
  })
})

for (
  const reason of [
    "missing-config",
    "invalid-gate",
    "dirty",
    "failed",
    "empty",
    "wrong",
    "moved",
    "unborn",
  ]
) {
  Deno.test(`HOURLY_GATE refuses ${reason} before SSH even with --allow-dirty`, async () => {
    await inSandbox(async (sandbox) => {
      const { configPath } = await gatedProduct(sandbox)
      if (reason === "missing-config") await Deno.remove(configPath)
      if (reason === "invalid-gate") {
        const file = join(sandbox.repo, "infra/envs/.env.prod")
        await Deno.writeTextFile(
          file,
          (await Deno.readTextFile(file)).replace("HOURLY_GATE=product", "HOURLY_GATE=../seed"),
        )
      }
      if (reason === "dirty") await sandbox.dirty()
      if (reason === "unborn") await sandbox.git("symbolic-ref", "HEAD", "refs/heads/empty")
      const run = sandbox.deploy(reason, { args: ["--allow-dirty"] })
      expect(await run.done).toBe(1)
      if (reason === "missing-config") expect(run.output()).toContain("product.env")
      if (reason === "invalid-gate") expect(run.output()).toContain("HOURLY_GATE")
      if (reason === "unborn") expect(run.output()).toContain("HEAD")
      expect(await sandbox.log()).toEqual([])
      await expect(Deno.stat(join(sandbox.server, "holder"))).rejects.toThrow(Deno.errors.NotFound)
    })
  })
}

Deno.test("a change to HOURLY_GATE during the server wait stops the deploy", async () => {
  await inSandbox(async (sandbox) => {
    const first = sandbox.deploy("first", { hold: true })
    let firstExited = false
    first.done.then(() => firstExited = true)
    await waitFor("first step", async () => firstExited || (await sandbox.log()).length > 0)
    const next = sandbox.deploy("next", { remote: true })
    let nextExited = false
    next.done.then(() => nextExited = true)
    await waitFor(
      "server contention",
      async () =>
        nextExited || next.output().includes("Waiting for the server") ||
        (await sandbox.log()).length > 1,
    )
    expect(next.output()).toContain("Waiting for the server")
    const file = join(sandbox.repo, "infra/envs/.env.prod")
    await Deno.writeTextFile(file, "HOURLY_GATE=product\n", { append: true })
    await sandbox.release()
    expect([await first.done, await next.done]).toEqual([0, 1])
    expect(next.output()).toContain("The deploy target changed")
    expect((await sandbox.log()).some((line) => line.includes("next"))).toBe(false)
  })
})
