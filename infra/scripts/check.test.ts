/**
 * How a red run ends, on copies of the scripts in a temporary folder: `check.ts` over tiny tasks,
 * and `test.ts` with an empty test file for every group's path, so only the files a test breaks have
 * anything to run.
 */
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { GROUPS } from "./test.ts"

const { imports: all } = parse(await Deno.readTextFile(`deno.jsonc`)) as {
  imports: Record<string, string>
}
// Only what the copied scripts import, so a run never asks the npm registry about a package. The
// runs get a registry that refuses, so a needed npm package fails the test every time.
const imports = Object.fromEntries(
  [`@std/path`, `@spy4x/platform`].map((name) => [name, all[name]]),
)

/** A temporary folder holding `files` and a `deno.json` with `tasks`, removed after `use`. */
async function inCopy(
  tasks: Record<string, string>,
  scripts: string[],
  use: (cwd: string) => Promise<void>,
) {
  const cwd = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${cwd}/infra/scripts`, { recursive: true })
    for (const name of scripts) {
      await Deno.copyFile(`infra/scripts/${name}`, `${cwd}/infra/scripts/${name}`)
    }
    // The copy has no lockfile, which is what lets the repository use a version released today.
    const config = { tasks, imports, minimumDependencyAge: `0` }
    await Deno.writeTextFile(`${cwd}/deno.json`, JSON.stringify(config))
    await use(cwd)
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
}

/** Runs `deno <args>` in `cwd`, as outside CI, and returns its exit code and what it printed. */
async function deno(cwd: string, args: string[]) {
  const { code, stdout, stderr } = await new Deno.Command(`deno`, {
    cwd,
    args,
    env: {
      NO_COLOR: `1`,
      CI: `false`,
      CI_PIPELINE_EVENT: ``,
      NPM_CONFIG_REGISTRY: `http://127.0.0.1:1`,
    },
  }).output()
  const decoder = new TextDecoder()
  const out = decoder.decode(stdout)
  return { code, stdout: out, output: out + decoder.decode(stderr) }
}

Deno.test(`a red test run ends by naming what failed, in full and by path`, async () => {
  const scripts = [
    `test.ts`,
    `test-capture.ts`,
    `test-stopped.ts`,
    `test-failures.ts`,
    `test-readers.ts`,
    `test-locks.ts`,
  ]
  await inCopy({ init: `git init -q && git add tests` }, scripts, async (cwd) => {
    for (const path of GROUPS.flatMap((group) => group.paths)) {
      const file = /\.tsx?$/.test(path) ? path : `${path}/empty.test.ts`
      await Deno.mkdir(`${cwd}/${file.slice(0, file.lastIndexOf(`/`))}`, { recursive: true })
      await Deno.writeTextFile(`${cwd}/${file}`, ``)
    }
    const broken = [`i18n/broken.test.ts`, `apps/mpa/broken.test.ts`]
    for (const file of broken) {
      await Deno.writeTextFile(
        `${cwd}/${file}`,
        `Deno.test("breaks", () => { throw new Error("broken") })\n`,
      )
    }
    expect((await deno(cwd, [`task`, `init`])).code).toBe(0)

    const full = await deno(cwd, [`run`, `-A`, `infra/scripts/test.ts`])
    expect(full.code).toBe(1)
    expect(full.output).toContain(
      `\nFailed tests:\n  apps/mpa/broken.test.ts:1 breaks\n  i18n/broken.test.ts:1 breaks\n` +
        `test: FAILED | `,
    )

    const both = await deno(cwd, [`run`, `-A`, `infra/scripts/test.ts`, ...broken])
    expect(both.code).toBe(1)
    expect(both.stdout.trimEnd().split(`\n`).slice(-2)).toEqual(
      broken.map((file) => `Failed: deno task test ${file}`),
    )
    const one = await deno(cwd, [`run`, `-A`, `infra/scripts/test.ts`, broken[0]])
    expect(one.output).not.toContain(`Failed: deno task`)

    await Deno.remove(`${cwd}/tests/no-uuid-v4.test.ts`)
    const gone = await deno(cwd, [`run`, `-A`, `infra/scripts/test.ts`])
    expect(gone.code).toBe(2)
    expect(gone.output).toContain(`tests/no-uuid-v4.test.ts does not exist: remove it`)
  })
})

const CHECK = [`run`, `--allow-run=deno`, `infra/scripts/check.ts`]

/** `check.ts` over every task of `tasks`, in a copy of its own. */
async function check(tasks: Record<string, string>) {
  let result = { code: 0, stdout: ``, output: `` }
  await inCopy(tasks, [`check.ts`], async (cwd) => {
    result = await deno(cwd, [...CHECK, ...Object.keys(tasks)])
  })
  return result
}

/** A command that is still running when a sibling has failed. */
const SLOWER = `sleep 3 && echo slower finished`

Deno.test(`a green check says so`, async () => {
  const { code, stdout } = await check({ a: `echo one`, b: `echo two` })
  expect(code).toBe(0)
  expect(stdout).toContain(`one\n`)
  expect(stdout.endsWith(`\nChecks passed!\n`)).toBe(true)
})

Deno.test(`a red step is named after every other step has finished`, async () => {
  const { code, stdout } = await check({ a: `exit 3`, b: SLOWER })
  expect(code).toBe(1)
  expect(stdout).toContain(`slower finished`)
  expect(stdout.endsWith(`\ncheck: FAILED | 1 of 2 steps failed\n  a: deno task a\n`)).toBe(true)
})

Deno.test(`every red step is named`, async () => {
  const { stdout } = await check({ a: `exit 1`, b: `echo fine`, c: `exit 2` })
  expect(stdout.endsWith(
    `\ncheck: FAILED | 2 of 3 steps failed\n  a: deno task a\n  c: deno task c\n`,
  )).toBe(true)
})

Deno.test(`a step killed by a signal is named with it`, async () => {
  // The task's command kills the \`deno task\` that runs it.
  const { code, stdout } = await check({ a: `deno eval 'Deno.kill(Deno.ppid, "SIGKILL")'` })
  expect(code).toBe(1)
  expect(stdout).toContain(`\n  a: deno task a (killed by SIGKILL)\n`)
})

Deno.test(`no step given is a usage error`, async () => {
  const { code, output } = await check({})
  expect(code).toBe(2)
  expect(output).toContain(`Usage:`)
})

for (const signal of [`SIGINT`, `SIGTERM`, `SIGHUP`] as const) {
  Deno.test(`a check stopped by ${signal} alone leaves no step running`, async () => {
    // A step that outlives the check holds its output open and writes \`survived\` into it.
    const step = `deno eval 'console.log("up"); setTimeout(() => console.log("survived"), 8000)'`
    await inCopy({ a: step, b: step }, [`check.ts`], async (cwd) => {
      const child = new Deno.Command(`deno`, {
        cwd,
        args: [...CHECK, `a`, `b`],
        env: { NO_COLOR: `1`, NPM_CONFIG_REGISTRY: `http://127.0.0.1:1` },
        stdout: `piped`,
        stderr: `null`,
      }).spawn()
      let output = ``
      let sent = false
      for await (const text of child.stdout.pipeThrough(new TextDecoderStream())) {
        output += text
        if (!sent && output.match(/^up$/gm)?.length === 2) {
          sent = true
          child.kill(signal)
        }
      }
      expect(sent).toBe(true)
      expect(output).not.toContain(`survived`)
      expect((await child.status).success).toBe(false)
    })
  })
}
