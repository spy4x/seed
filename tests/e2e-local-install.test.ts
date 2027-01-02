/// <reference lib="deno.ns" />
/**
 * Runs `infra/scripts/e2e-local.sh` and the browser workflows' install commands
 * with fake tools first on PATH. The engine records image builds. Nothing is downloaded and no
 * server starts. The real script runs in a temp folder with the scripts it sources and one spec.
 * The fake `deno install` does what the scenario names for that attempt. It can succeed (`ok`),
 * fail (`fail`), wait for its deadline (`stall`) or send SIGTERM to the script and fail (`term`).
 * A fake server stays until the script stops it.
 */
import { expect } from "@std/expect"
import { parse } from "@std/yaml"

const SCRIPTS = new URL(`../infra/scripts/`, import.meta.url)
const CI_BROWSER = new URL(`../.woodpecker/ci-browser.yml`, import.meta.url)

// Never calls the real deno; the depth variable stops it from running itself. A call it does not
// know exits 98.
const FAKE_DENO = `#!/bin/sh
[ -n "$FAKE_DENO_DEPTH" ] && exit 99
export FAKE_DENO_DEPTH=1
log() { echo "$*" >> "$FAKE_DIR/deno.log"; }
server() { exec "$REAL_SLEEP" 149.73; }
case "$*" in
  "task e2e:local --shard=2/4 --max-failures=10") log suite; exit "$FAKE_PLAYWRIGHT_STATUS" ;;
  run*" --allow-net=api.github.com "*"infra/scripts/linked.ts merge") log merge; exit 65 ;;
  run*"infra/scripts/linked.ts install") log linked; [ "$FAKE_INSTALLS" = ok ] || exit 65 ;;
  install*)
    log "$*"
    case $(echo "$FAKE_INSTALLS" | cut -d' ' -f"$(grep -c '^install' "$FAKE_DIR/deno.log")") in
      ok) exit 0 ;;
      stall) exec "$REAL_SLEEP" 9.41 ;;
      term)
        read -r _ _ _ script _ < "/proc/$PPID/stat"
        kill -TERM "$script"
        exit 1
        ;;
      *) exit 1 ;;
    esac
    ;;
  # The built SPA in the machine's own nginx would write under /etc, so that run ends here.
  run*"e2e-local-plan.ts "*) [ "$E2E_BUILT" != nginx ] || { args="$*"; log "plan \${args##*e2e-local-plan.ts }"; exit 97; }
    log plan; echo "pass \${E2E_SPA:-dev} all" ;;
  *npm:playwright@*" test"*) log playwright; exit "$FAKE_PLAYWRIGHT_STATUS" ;;
  run*"e2e-local-ports.ts 8") log ports; echo "40001 40002 40003 40004 40005 40006 40007 40008" ;;
  run*"stack-database.ts create "*) log create; echo fake_db ;;
  run*"stack-database.ts drop fake_db") log drop ;;
  eval*) log eval ;;
  *vapid-keys-create.ts*) log vapid; echo '{}' > "$VAPID_KEYS_PATH" ;;
  "task db:migrate") log migrate ;;
  *apps/worker/+main.ts*) log server; echo "Worker started"; server ;;
  *e2e-local-files.ts*|*apps/api/+main.ts*|*e2e-local-proxy.ts*) log server; server ;;
  "task spa:dev "*|"task admin:dev "*) log server; server ;;
  *) log "unknown: $*"; exit 98 ;;
esac
`

// The waits between install attempts are logged and cost no time; the script's others are real.
const FAKE_SLEEP = `#!/bin/sh
case "$*" in
  10|30) echo "$*" >> "$FAKE_DIR/waits.log" ;;
  *) exec "$REAL_SLEEP" "$@" ;;
esac
`

// Logs an install attempt's deadline, and shortens it for an attempt that stalls, so the real
// timeout kills it soon. Every other call goes to the real timeout as it is. The depth limit stops
// it from running itself and still allows a `timeout` under a `timeout`.
const FAKE_TIMEOUT = `#!/bin/sh
[ "\${FAKE_TIMEOUT_DEPTH:-0}" -ge 5 ] && exit 99
export FAKE_TIMEOUT_DEPTH=$((\${FAKE_TIMEOUT_DEPTH:-0} + 1))
if [ "$2 $3 $4" = "deno install --frozen" ]; then
  echo "$1" >> "$FAKE_DIR/deadlines.log"
  attempt=$(($(grep -c '^install' "$FAKE_DIR/deno.log") + 1))
  if [ "$(echo "$FAKE_INSTALLS" | cut -d' ' -f"$attempt")" = stall ]; then
    shift
    set -- 2 "$@"
  fi
fi
exec "$REAL_TIMEOUT" "$@"
`

const FAKES = {
  deno: FAKE_DENO,
  engine: `#!/bin/sh
if [ "$1" = build ] && [ "$2" != --help ]; then
  line=$(printf '%s\\t' "$@")
  echo "$line" >> "$FAKE_DIR/builds.log"
fi
`,
  sleep: FAKE_SLEEP,
  timeout: FAKE_TIMEOUT,
  curl: `#!/bin/sh\n`,
  openssl: `#!/bin/sh\necho 0\n`,
}

/**
 * Runs the shell line `command` in a temp folder that holds the fakes and the script, with the
 * given install attempts, e.g. `fail ok`, and Playwright exit code. `shell` runs the line.
 */
async function run(shell: string, command: string, installs: string, playwrightStatus = 0) {
  const dir = await Deno.makeTempDir({ prefix: `e2e-local-` })
  try {
    for (const sub of [`bin`, `infra/scripts`, `apps/spa`, `e2e/fixtures`, `tmp`]) {
      await Deno.mkdir(`${dir}/${sub}`, { recursive: true })
    }
    for (const [name, body] of Object.entries(FAKES)) {
      await Deno.writeTextFile(`${dir}/bin/${name}`, body, { mode: 0o755 })
    }
    for (const script of [`e2e-local.sh`, `close-fds.sh`, `e2e-local-reclaim.sh`, `linked.sh`]) {
      await Deno.copyFile(new URL(script, SCRIPTS), `${dir}/infra/scripts/${script}`)
    }
    for (
      const file of [
        `apps/spa/runtime-config.sh`,
        `apps/spa/public-env.allow`,
        `e2e/fixtures/one.ts`,
        `e2e/x.e2e.ts`,
      ]
    ) {
      await Deno.writeTextFile(`${dir}/${file}`, ``)
    }
    for (const log of [`deno`, `waits`, `deadlines`, `builds`]) {
      await Deno.writeTextFile(`${dir}/${log}.log`, ``)
    }
    // The real tools are resolved before the fakes go on PATH. The outer deadline ends a command
    // that hangs.
    const output = await new Deno.Command(`bash`, {
      args: [
        `-c`,
        `export REAL_SLEEP="$(command -v sleep)" REAL_TIMEOUT="$(command -v timeout)"
        cd "$FAKE_DIR" &&
        PATH="$FAKE_DIR/bin:$PATH" exec "$REAL_TIMEOUT" --kill-after=10 120 "$0" -c "$1"`,
        shell,
        command,
      ],
      clearEnv: true,
      env: {
        PATH: Deno.env.get(`PATH`)!,
        TMPDIR: `${dir}/tmp`,
        FAKE_DIR: dir,
        FAKE_INSTALLS: installs,
        FAKE_PLAYWRIGHT_STATUS: String(playwrightStatus),
        CONTAINER_PROVIDER: `engine`,
        E2E_SERVICES: `environment`,
        DB_HOST: `127.0.0.1`,
        DB_PORT: `1`,
        DB_USER: `user`,
        DB_PASS: `pass`,
        DB_NAME: `name`,
        KV_HOSTNAME: `127.0.0.1`,
        KV_PORT: `1`,
        KV_PASSWORD: `pass`,
      },
    }).output()
    const lines = async (log: string) =>
      (await Deno.readTextFile(`${dir}/${log}.log`)).split(`\n`).filter(Boolean)
    const calls = await lines(`deno`)
    return {
      code: output.code,
      builds: await lines(`builds`),
      /** The fake deno's calls, one word each, except an install's arguments. */
      calls,
      installs: calls.filter((call) => call.startsWith(`install`)),
      playwrightRuns: calls.filter((call) => call === `playwright`).length,
      deadlines: await lines(`deadlines`),
      waits: await lines(`waits`),
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** Runs the real `e2e-local.sh` under the fakes. */
const runScript = (installs: string, playwrightStatus = 0) =>
  run(`bash`, `exec bash infra/scripts/e2e-local.sh`, installs, playwrightStatus)

/** What `attempts` install attempts, each under CI's five-minute deadline, look like. */
const attempted = (attempts: number) => ({
  installs: Array(attempts).fill(`install --frozen`),
  deadlines: Array(attempts).fill(`300`),
})

// `e2e-local.sh` needs Linux's `setsid`, and a fake here reads `/proc`.
const linuxTest = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name, ignore: Deno.build.os !== `linux`, fn })

linuxTest(
  `e2e:local builds both images on the host network to avoid orphaned pasta helpers (#2987)`,
  async () => {
    const result = await run(`bash`, `E2E_SPA=built exec bash infra/scripts/e2e-local.sh`, `ok`)
    expect(result.code).toBe(0)
    expect(result.builds).toHaveLength(2)
    for (const build of result.builds) {
      expect(build.split(`\t`).includes(`--network=host`)).toBe(true)
    }
  },
)

for (const [spa, server] of [[``, `built`], [`dev`, `dev`]]) {
  linuxTest(
    `with E2E_BUILT=nginx and E2E_SPA="${spa}", every spec runs against ${server}`,
    async () => {
      const script = `E2E_BUILT=nginx E2E_SPA=${spa} exec bash infra/scripts/e2e-local.sh`
      expect(
        (await run(`bash`, script, `ok`)).calls.map((call) => call.trim()),
        `CI sets E2E_BUILT=nginx and runs one pass on the built SPA: in infra/scripts/e2e-local.sh, let it default E2E_SPA to built.`,
      ).toEqual([`plan ${server}`])
    },
  )
}

linuxTest(`e2e:local installs once and runs the specs when the install passes`, async () => {
  expect(await runScript(`ok`)).toMatchObject({
    ...attempted(1),
    waits: [],
    playwrightRuns: 1,
    code: 0,
  })
})

linuxTest(`e2e:local tries the install again after 10 s when it fails once`, async () => {
  expect(await runScript(`fail ok`)).toMatchObject({
    ...attempted(2),
    waits: [`10`],
    playwrightRuns: 1,
    code: 0,
  })
})

linuxTest(`e2e:local tries the install a third time after 30 s more`, async () => {
  expect(await runScript(`fail fail ok`)).toMatchObject({
    ...attempted(3),
    waits: [`10`, `30`],
    playwrightRuns: 1,
    code: 0,
  })
})

linuxTest(`e2e:local kills a stalled install at its deadline and tries again`, async () => {
  expect(await runScript(`stall ok`)).toMatchObject({
    ...attempted(2),
    waits: [`10`],
    playwrightRuns: 1,
    code: 0,
  })
})

linuxTest(`e2e:local stops after three failed installs and runs nothing else`, async () => {
  const result = await runScript(`fail fail fail`)
  expect(result).toMatchObject({ ...attempted(3), waits: [`10`, `30`] })
  expect(result.calls).toEqual([`plan`, ...attempted(3).installs])
  expect(result.code).not.toBe(0)
})

linuxTest(`e2e:local runs failing specs once and exits with Playwright's code`, async () => {
  expect(await runScript(`ok`, 1)).toMatchObject({ ...attempted(1), playwrightRuns: 1, code: 1 })
})

linuxTest(`e2e:local starts no other install attempt after SIGTERM`, async () => {
  const result = await runScript(`term ok`)
  expect(result).toMatchObject({ ...attempted(1), waits: [], code: 143 })
  expect(result.calls).toEqual([`plan`, `install --frozen`])
})

const { steps } = parse(await Deno.readTextFile(CI_BROWSER)) as {
  steps: Record<string, { commands: string[] }>
}

const full = parse(await Deno.readTextFile(new URL(`e2e-shards.yml`, CI_BROWSER))) as {
  steps: typeof steps
}
// Run the install and task in workflow order under sh -e, leaving /etc/hosts alone.
const suite = [
  `set -e`,
  ...full.steps[`e2e-full`].commands.filter((command) =>
    command.includes(`deno install`) || command.includes(`deno task`)
    // Woodpecker fills in the matrix value before the shell runs.
  ).map((command) => command.replace(`\${SHARD}`, `2`)),
].join(`\n`)

linuxTest(`e2e-full retries an interrupted download before the suite (#3833)`, async () => {
  expect(await run(`sh`, suite, `fail ok`)).toMatchObject({
    calls: [...attempted(2).installs, `suite`],
    ...attempted(2),
    waits: [`10`],
    code: 0,
  })
})

linuxTest(`e2e-full stops before the suite after three failed installs`, async () => {
  const result = await run(`sh`, suite, `fail fail fail`)
  expect(result).toMatchObject({ ...attempted(3), waits: [`10`, `30`] })
  expect(result.calls).toEqual(attempted(3).installs)
  expect(result.code).not.toBe(0)
})

for (const status of [0, 1]) {
  linuxTest(`e2e-full runs the suite once and returns its exit code ${status}`, async () => {
    expect(await run(`sh`, suite, `ok`, status)).toMatchObject({
      ...attempted(1),
      calls: [`install --frozen`, `suite`],
      waits: [],
      code: status,
    })
  })
}

linuxTest(`e2e-full starts the suite once after the linked install succeeds`, async () => {
  expect(await run(`sh`, `touch linked.txt\n${suite}`, `ok`)).toMatchObject({
    calls: [`linked`, `suite`],
    code: 0,
  })
})

linuxTest(`e2e-full stops when the linked installer rejects a pin`, async () => {
  expect(await run(`sh`, `touch linked.txt\n${suite}`, `reject`)).toMatchObject({
    calls: [`linked`],
    code: 65,
  })
})

linuxTest(`CI asks GitHub about linked libraries only where a link can exist`, async () => {
  const check = steps[`linked-libraries`]?.commands.join(`\n`)
  for (
    const [files, asks] of [
      [`echo '{ "imports": {}, "description": "no symlinks" }' > deno.jsonc`, false],
      [`echo '{}' > deno.jsonc; touch linked.txt`, true],
      [`echo '{ "links": [] }' > deno.jsonc`, true],
      [`echo '{ "patch": [] }' > deno.jsonc`, true],
      [`printf '%s' '{ "\\u006cinks": [] }' > deno.jsonc`, true],
    ] as const
  ) {
    const { calls, code } = await run(`sh`, `set -e; ${files}\n${check}`, `ok`)
    expect({ files, calls, code }, `Fix the condition of linked-libraries in ci-browser.yml.`)
      .toEqual({ files, calls: asks ? [`merge`] : [], code: asks ? 65 : 0 })
  }
})

for (const step of [`browser`, `lighthouse`]) {
  const installs = steps[step].commands.filter((command) => command.includes(`deno install`))

  linuxTest(
    `CI's ${step} step kills a stalled install at its deadline and tries again`,
    async () => {
      expect(installs).toHaveLength(1)
      expect(await run(`sh`, installs[0], `stall ok`)).toMatchObject({
        ...attempted(2),
        waits: [`10`],
        code: 0,
      })
    },
  )

  linuxTest(`CI's ${step} step fails after three failed installs`, async () => {
    const result = await run(`sh`, installs[0], `fail fail fail`)
    expect(result).toMatchObject({ ...attempted(3), waits: [`10`, `30`] })
    expect(result.code).not.toBe(0)
  })
}
