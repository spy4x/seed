/// <reference lib="deno.ns" />
/**
 * The other scripts that start containers or servers (run-throwaway.sh, files/run.sh,
 * test-local.sh, e2e/spa/run.sh, e2e/mpa/run.sh) use `close-fds.sh` and `e2e-local-reclaim.sh` as
 * e2e-local.sh does. Each runs here from a copy of the checkout, with a fake container engine,
 * `deno`, `curl`, `openssl` and `nginx`, a `TMPDIR` of the test and a process mark of its own.
 * Fakes of the commands `SPA_SERVER=nginx` changes the system with keep it off /etc and /usr.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const ROOT = new URL(`../`, import.meta.url)

const COPIED = [
  `infra/scripts/close-fds.sh`,
  `infra/scripts/container-provider.sh`,
  `infra/scripts/e2e-local-reclaim.sh`,
  `tests/integration/run-throwaway.sh`,
  `tests/files/run.sh`,
  `infra/backup/test-local.sh`,
  `e2e/spa/run.sh`,
  `e2e/mpa/run.sh`,
  `.woodpecker/ci.yml`,
  `infra/compose/compose.shared.yml`,
  `infra/compose/compose.proxy.yml`,
  `infra/backup/restore.test.sh`,
  `libs/server/db/schema.sql`,
]

const MARK = `E2E_TEST_${Deno.pid}_${Date.now()}`

/** Writes the word `leak` into `$leak` when the fake holds a descriptor of the caller's lock. */
const LEAK = `leak=closed
for fd in /proc/$$/fd/*; do [ "$fd" -ef "$D/lock" ] && leak=leak; done`

/**
 * One line per call in `engine`, in one write so that calls at the same time never share a line.
 * Tab-separated: the descriptor check, then the arguments. `ps` lists a container of a finished run
 * and one of a live run.
 */
const ENGINE = `${LEAK}
line=$(printf '%s\\t' "$leak" "$@"); echo "$line" >>"$D/engine"
case "$1" in
  ps) [ ! -e "$D/fail-ps" ] || exit 1; printf 'done\\nlive\\n' ;;
  inspect) source "$D/repo/infra/scripts/e2e-local-reclaim.sh"
    echo "$4 $E2E_OWNER $(cat "$D/run-$4")" ;;
  run) [ ! -e "$D/monitor" ] || { sleep 30 >/dev/null 2>&1 & echo $! >>"$D/pids"; } ;;
  port) echo 127.0.0.1:5555 ;;
esac`

/** One line per call in `deno`: descriptor check, run mark, API_HOST, arguments. */
const DENO = `${LEAK}
line=$(printf '%s\\t' "$leak" "\${${MARK}-}" "\${API_HOST-}" "$*"); echo "$line" >>"$D/deno"
case "$*" in
  hold) echo $$ >>"$D/pids"; echo started; exec sleep 30 ;;
  *"stack-database.ts create"*) echo stack_db ;;
  *apps/worker/*) echo "Worker started"; exec sleep 30 ;;
  *+main.ts | *spa-shell.ts | *proxy.ts | serve*) exec sleep 30 ;;
  "task "*e2e*) # Playwright: wait for every server to have said it started.
    printf '%s\\n' "$@" >"$D/playwright"
    up() { [ "$(grep -cE '(\\+main|spa-shell|proxy)\\.ts.$|serve |nginx ' "$D/deno")" -ge "$SERVERS" ]; }
    for _ in $(seq 1 400); do ! up || break; sleep 0.05; done
    up || { echo "the $SERVERS servers did not all start" >&2; exit 1; } ;;
esac`

/** Logs its start as the \`deno\` fake does, and stays. */
const NGINX = `${LEAK}
line=$(printf '%s\\t' "$leak" "\${${MARK}-}" "\${API_HOST-}" "nginx $*"); echo "$line" >>"$D/deno"
exec sleep 30`

/** What \`SPA_SERVER=nginx\` needs: root, nginx, and nothing written under /etc or /usr. */
const NGINX_HOST = {
  id: `echo 0`,
  cp: ``,
  ln: ``,
  mkdir: ``,
  sh: ``,
  find: `case "$1" in /etc/*) ;; *) exec /usr/bin/find "$@" ;; esac`,
  nginx: NGINX,
}

interface Script {
  path: string
  args: string[]
  env?: Record<string, string>
}

const THROWAWAY: Script = { path: `tests/integration/run-throwaway.sh`, args: [`deno`, `final`] }
const FILES: Script = { path: `tests/files/run.sh`, args: [] }
const BACKUP: Script = { path: `infra/backup/test-local.sh`, args: [] }
const STACK_ENV = { DB_NAME: `test`, CONTAINER_PROVIDER: `engine` }
const SPA: Script = { path: `e2e/spa/run.sh`, args: [], env: { ...STACK_ENV, SERVERS: `3` } }
/** API, worker, SPA stand-in, proxy and three websites. */
const MPA: Script = { path: `e2e/mpa/run.sh`, args: [], env: { ...STACK_ENV, SERVERS: `7` } }
/** API, worker, nginx and proxy. */
const SPA_NGINX: Script = { ...SPA, env: { ...STACK_ENV, SPA_SERVER: `nginx`, SERVERS: `4` } }

async function bash(dir: string, script: string): Promise<string> {
  const { code, stdout, stderr } = await new Deno.Command(`bash`, {
    args: [`-c`, script],
    cwd: dir,
  }).output()
  expect(code, new TextDecoder().decode(stderr)).toBe(0)
  return new TextDecoder().decode(stdout)
}

/**
 * A temporary checkout with the fakes, a finished and a live run's container, and a folder a
 * finished run left in `TMPDIR`. Kills what the fakes recorded in `pids`, and removes it all.
 */
async function withCheckout(
  test: (checkout: {
    dir: string
    command: (script: Script) => Deno.Command
    calls: (fake: `engine` | `deno`) => Promise<string[][]>
    leftover: () => Promise<boolean>
  }) => Promise<void>,
) {
  const dir = await Deno.makeTempDir()
  try {
    for (const path of COPIED) {
      const copy = `${dir}/repo/${path}`
      await Deno.mkdir(copy.slice(0, copy.lastIndexOf(`/`)), { recursive: true })
      const text = await Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))
      await Deno.writeTextFile(copy, text.replace(`MARK=E2E_LOCAL_RUN`, `MARK=${MARK}`))
    }
    await Deno.mkdir(`${dir}/bin`)
    const fakes = { engine: ENGINE, deno: DENO, curl: ``, openssl: `echo fake`, ...NGINX_HOST }
    for (const [name, body] of Object.entries(fakes)) {
      await Deno.writeTextFile(`${dir}/bin/${name}`, `#!/usr/bin/env bash\nD="${dir}"\n${body}\n`)
      await Deno.chmod(`${dir}/bin/${name}`, 0o755)
    }
    const dead = new Deno.Command(`bash`, { args: [`-c`, `exit 0`] }).spawn()
    await dead.status
    await Deno.writeTextFile(`${dir}/run-done`, `${dead.pid}-1`)
    await Deno.writeTextFile(`${dir}/run-live`, `${Deno.pid}-1`)
    const folder = `${dir}/tmp/template-e2e-local.old`
    await Deno.mkdir(folder, { recursive: true })
    await bash(
      dir,
      // The fake \`id\` is part of the owner the scripts read.
      `PATH="$PWD/bin:$PATH"; source repo/infra/scripts/e2e-local-reclaim.sh
e2e_local_own '${folder}' ${dead.pid}-1`,
    )
    await test({
      dir,
      // The caller holds a lock on descriptor 9, as heavy.sh's limiter does; `$$` stays the script.
      command: ({ path, args, env }) =>
        new Deno.Command(`bash`, {
          args: [
            `-c`,
            `exec 9>"$0"; flock -n 9; exec bash "$@"`,
            `${dir}/lock`,
            `${dir}/repo/${path}`,
            ...args,
          ],
          cwd: `${dir}/repo`,
          clearEnv: true,
          env: {
            PATH: `${dir}/bin:/usr/bin:/bin`,
            TMPDIR: `${dir}/tmp`,
            CONTAINER_PROVIDER: `engine`,
            ...env,
          },
          // Bash reads ~/.bashrc, which can change PATH, when its input is a socket.
          stdin: `null`,
          stdout: `piped`,
          stderr: `piped`,
        }),
      calls: async (fake) => {
        const log = await Deno.readTextFile(`${dir}/${fake}`).catch((error) => {
          if (error instanceof Deno.errors.NotFound) return ``
          throw error
        })
        return log.split(`\n`).filter(Boolean).map((line) => line.split(`\t`).slice(0, -1))
      },
      leftover: () => Deno.stat(folder).then(() => true, () => false),
    })
  } finally {
    await bash(dir, `[ ! -e pids ] || kill $(cat pids) 2>/dev/null || true`)
    await Deno.remove(dir, { recursive: true })
  }
}

async function finish(command: Deno.Command) {
  const child = command.spawn()
  const { code, stderr } = await child.output()
  return { code, stderr: new TextDecoder().decode(stderr), pid: child.pid }
}

/** The engine calls that start a container, or make an image or a network. */
const made = (calls: string[][]) =>
  calls.filter(([, verb, second]) =>
    [`run`, `create`].includes(verb) || (verb === `build` && second !== `--help`) ||
    (verb === `network` && second === `create`)
  )

Deno.test(`e2e/spa/run.sh builds both images on the host network to avoid orphaned pasta helpers (#2987)`, async () => {
  await withCheckout(async ({ command, calls }) => {
    const result = await finish(command(SPA))
    expect(result.code, result.stderr).toBe(0)
    const builds = made(await calls(`engine`)).filter(([, verb]) => verb === `build`)
    expect(builds).toHaveLength(2)
    for (const build of builds) expect(build.includes(`--network=host`)).toBe(true)
  })
})

const NAMED = [THROWAWAY, FILES, BACKUP, SPA]

for (const script of NAMED) {
  Deno.test(`${script.path} starts its containers without the caller's lock`, async () => {
    await withCheckout(async ({ command, calls }) => {
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(0)
      const starts = (await calls(`engine`)).filter(([, verb]) =>
        [`run`, `create`, `start`].includes(verb)
      )
      expect(starts.length).toBeGreaterThan(0)
      expect(
        starts.map(([leak, verb]) => `${verb} ${leak}`),
        `${script.path}: start containers through without_inherited_fds (infra/scripts/close-fds.sh).`,
      ).toEqual(starts.map(([, verb]) => `${verb} closed`))
    })
  })
}

Deno.test(`a SIGKILLed run-throwaway.sh leaves the caller's lock free`, async () => {
  await withCheckout(async ({ dir, command }) => {
    await Deno.writeTextFile(`${dir}/monitor`, ``)
    const child = command({ ...THROWAWAY, args: [`deno`, `hold`] }).spawn()
    const reader = child.stdout.getReader()
    const { value } = await reader.read()
    expect(new TextDecoder().decode(value)).toBe(`started\n`)
    child.kill(`SIGKILL`)
    await child.status
    await reader.cancel()
    await child.stderr.cancel()
    expect(
      await bash(dir, `flock -n lock true && echo free || echo held`),
      `run-throwaway.sh: what it leaves running (a container monitor, the command) must not ` +
        `inherit its descriptors.`,
    ).toBe(`free\n`)
  })
})

for (const script of NAMED) {
  Deno.test(`${script.path} labels what it makes with its run and owner`, async () => {
    await withCheckout(async ({ command, calls }) => {
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(0)
      const starts = made(await calls(`engine`))
      expect(starts.length).toBeGreaterThan(0)
      for (const call of starts) {
        const labels = call.filter((_, i) => call[i - 1] === `--label`)
        expect(
          labels.map((label) => label.split(`=`)[0]),
          `${script.path}: put both labels of e2e-local-reclaim.sh on "${call[1]} ${call[2]}".`,
        ).toEqual([`template-e2e-local-run`, `template-e2e-local-owner`])
        expect(labels[0]).toMatch(new RegExp(`=${result.pid}-\\d+$`))
        expect(labels[1]).toMatch(/=\d+@[^/]+\/\d+$/)
      }
    })
  })
}

for (const script of NAMED) {
  Deno.test(`${script.path} removes a finished run's leftovers before it starts anything`, async () => {
    await withCheckout(async ({ command, calls, leftover }) => {
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(0)
      const engine = await calls(`engine`)
      const removed = engine.filter(([, verb]) => verb === `rm`)
        .filter((call) => call.includes(`done`) || call.includes(`live`))
      expect(
        removed.map((call) => call.at(-1)),
        `${script.path}: call e2e_local_reclaim once; a live run's container stays.`,
      ).toEqual([`done`])
      expect(engine.indexOf(removed[0])).toBeLessThan(engine.indexOf(made(engine)[0]))
      expect(await leftover()).toBe(false)
    })
  })

  Deno.test(`${script.path} goes on when the engine does not answer`, async () => {
    await withCheckout(async ({ dir, command, calls, leftover }) => {
      await Deno.writeTextFile(`${dir}/fail-ps`, ``)
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(0)
      expect(result.stderr).toContain(`engine did not answer`)
      expect(made(await calls(`engine`)).length).toBeGreaterThan(0)
      expect(await leftover()).toBe(false)
    })
  })
}

Deno.test(`e2e/mpa/run.sh removes a finished run's folders and calls no engine`, async () => {
  await withCheckout(async ({ command, calls, leftover }) => {
    const result = await finish(command(MPA))
    expect(result.code, result.stderr).toBe(0)
    expect(await leftover(), `e2e/mpa/run.sh: call e2e_local_reclaim before it starts.`).toBe(false)
    expect(await calls(`engine`)).toEqual([])
  })
})

for (const script of [SPA, MPA]) {
  Deno.test(`${script.path} passes its arguments to Playwright`, async () => {
    await withCheckout(async ({ dir, command }) => {
      const args = [`one spec.ts`, `--repeat-each=2`]
      const result = await finish(command({ ...script, args }))
      expect(result.code, result.stderr).toBe(0)
      const got = (await Deno.readTextFile(`${dir}/playwright`)).split(`\n`).slice(0, -1)
      expect(
        got.slice(-2),
        `${script.path}: end the "deno task e2e" command with "$@", quoted, and leave the ` +
          `arguments as they came.`,
      ).toEqual(args)
    })
  })

  Deno.test(`${script.path} reclaims also when a killed run left its vapid.json`, async () => {
    await withCheckout(async ({ dir, command, leftover }) => {
      await Deno.writeTextFile(`${dir}/repo/vapid.json`, ``)
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(1)
      expect(
        await leftover(),
        `${script.path}: call e2e_local_reclaim before the vapid.json check, which ends the run.`,
      ).toBe(false)
    })
  })
}

Deno.test(`e2e/spa/run.sh with SPA_SERVER=nginx reclaims without a container engine`, async () => {
  await withCheckout(async ({ command, calls, leftover }) => {
    const result = await finish(command(SPA_NGINX))
    expect(result.code, result.stderr).toBe(0)
    expect(await leftover(), `e2e/spa/run.sh: reclaim in both SPA_SERVER modes.`).toBe(false)
    expect(await calls(`engine`)).toEqual([])
  })
})

for (const script of [THROWAWAY, FILES, SPA, SPA_NGINX, MPA]) {
  const mode = script.env?.SPA_SERVER ? ` with SPA_SERVER=${script.env.SPA_SERVER}` : ``
  Deno.test(`${script.path}${mode} runs its servers and tests without the lock, marked as its run's`, async () => {
    await withCheckout(async ({ command, calls }) => {
      const result = await finish(command(script))
      expect(result.code, result.stderr).toBe(0)
      const started = (await calls(`deno`)).filter(([, , , args]) =>
        /(\+main|spa-shell|proxy)\.ts$|^serve |^nginx |^task .*e2e|^test |^final$/.test(args)
      )
      // The servers and Playwright, the two file-store test runs, or the one command.
      expect(started).toHaveLength(
        script.env?.SERVERS ? Number(script.env.SERVERS) + 1 : script === FILES ? 2 : 1,
      )
      for (const [leak, mark, apiHost, args] of started) {
        expect(
          [leak, mark.replace(/-\d+$/, ``)],
          `${script.path}: start "${args}" without inherited descriptors and with the run mark.`,
        ).toEqual([`closed`, `${result.pid}`])
        if (args.includes(`apps/api`)) expect(apiHost).toBe(`127.0.0.1`)
      }
    })
  })
}
