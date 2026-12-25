/// <reference lib="deno.ns" />
/**
 * Runs `tests/integration/run-throwaway.sh` against a fake container engine. The script starts a
 * Postgres and a Valkey, runs the command it is given and must stop both however the run ends.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const SCRIPT = fromFileUrl(new URL(`integration/run-throwaway.sh`, import.meta.url))

const LEFTOVER = `run-throwaway.sh stops both containers it started however the run ends ` +
  `(tests/run-throwaway.test.ts); keep its EXIT trap.`

/**
 * Gives `test` a fake engine and removes it afterwards. The engine records each call in a file:
 * the subcommand, with the container name for `run` and every argument for `stop`, never the
 * passwords. `port` prints an address; `exec` exits with `execStatus`.
 */
async function withEngine(
  test: (engine: string, calls: () => Promise<string[]>) => Promise<void>,
  execStatus = 0,
) {
  const dir = await Deno.makeTempDir()
  try {
    const engine = `${dir}/engine`
    await Deno.writeTextFile(
      engine,
      `#!/usr/bin/env bash
log="${dir}/calls"
case "$1" in
  run) while [ "$1" != --name ]; do shift; done; echo "run $2" >>"$log" ;;
  stop) echo "$*" >>"$log" ;;
  port) echo "$1" >>"$log"; echo 127.0.0.1:5555 ;;
  exec) echo "$1" >>"$log"; exit ${execStatus} ;;
  *) echo "$1" >>"$log" ;;
esac
`,
    )
    await Deno.chmod(engine, 0o755)
    await test(engine, async () => {
      const log = await Deno.readTextFile(`${dir}/calls`).catch((error) => {
        if (error instanceof Deno.errors.NotFound) return ``
        throw error
      })
      return log.split(`\n`).filter(Boolean)
    })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** The script, told to run `args` with `engine`; the DB and KV passwords start out empty. */
function throwaway(engine: string, args: string[]): Deno.Command {
  return new Deno.Command(`bash`, {
    args: [SCRIPT, ...args],
    env: { CONTAINER_PROVIDER: engine, DB_PASS: ``, KV_PASSWORD: `` },
    stdout: `piped`,
    stderr: `piped`,
  })
}

async function run(engine: string, args: string[]) {
  const { code, stdout } = await throwaway(engine, args).output()
  return { code, stdout: new TextDecoder().decode(stdout) }
}

/** The names the engine was asked to run, and the `stop` calls it got. */
function containers(calls: string[]) {
  return {
    started: calls.filter((call) => call.startsWith(`run `)).map((call) => call.slice(4)),
    stops: calls.filter((call) => call.startsWith(`stop `)),
  }
}

/** Both containers were started, and one `stop` named both. */
function expectBothStopped(calls: string[]) {
  const { started, stops } = containers(calls)
  expect(started).toHaveLength(2)
  expect(stops, LEFTOVER).toEqual([`stop --time 2 ${started.join(` `)}`])
}

Deno.test("the command gets its arguments unchanged and the DB and KV variables", async () => {
  await withEngine(async (engine, calls) => {
    const report = `printf '[%s]\\n' "$@"
echo "$DB_HOST $DB_PORT $DB_USER \${DB_PASS:+set} $DB_NAME"
echo "$KV_HOSTNAME $KV_PORT \${KV_PASSWORD:+set}"`
    const result = await run(engine, [`bash`, `-c`, report, `x`, `two words`, `--flag`])
    expect(result).toEqual({
      code: 0,
      stdout:
        `[two words]\n[--flag]\n127.0.0.1 5555 tester set template_test\n127.0.0.1 5555 set\n`,
    })
    expectBothStopped(await calls())
  })
})

Deno.test("a failing command's exit code is the script's, and both containers are stopped", async () => {
  await withEngine(async (engine, calls) => {
    const result = await run(engine, [`bash`, `-c`, `exit 7`])
    expect(result.code).toBe(7)
    expectBothStopped(await calls())
  })
})

Deno.test("no command is refused before the engine is called", async () => {
  await withEngine(async (engine, calls) => {
    const result = await run(engine, [])
    expect(
      await calls(),
      `run-throwaway.sh starts no container without a command; check the arguments first.`,
    ).toEqual([])
    expect(result.code).not.toBe(0)
  })
})

Deno.test("a Postgres that never gets ready runs no command and leaves no container", async () => {
  await withEngine(async (engine, calls) => {
    const result = await run(engine, [`bash`, `-c`, `echo ran`])
    expect(result.code).not.toBe(0)
    expect(result.stdout).not.toContain(`ran\n`)
    expectBothStopped(await calls())
  }, 1)
})

Deno.test("SIGTERM ends the script non-zero and stops both containers", async () => {
  await withEngine(async (engine, calls) => {
    const child = throwaway(engine, [`bash`, `-c`, `echo started; sleep 1`]).spawn()
    const reader = child.stdout.getReader()
    const { value } = await reader.read()
    expect(new TextDecoder().decode(value)).toBe(`started\n`)
    child.kill(`SIGTERM`)
    const status = await child.status
    await reader.cancel()
    await child.stderr.cancel()
    expect(status.code).not.toBe(0)
    expectBothStopped(await calls())
  })
})
