/**
 * How a red run ends, on copies of the scripts in a temporary folder: `test.ts` here, with an empty
 * test file for every group's path, so only the files a test breaks have anything to run.
 */
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { GROUPS } from "./test.ts"

const { imports } = parse(await Deno.readTextFile(`deno.jsonc`)) as { imports: object }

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
    env: { NO_COLOR: `1`, CI: `false`, CI_PIPELINE_EVENT: `` },
  }).output()
  const decoder = new TextDecoder()
  const out = decoder.decode(stdout)
  return { code, stdout: out, output: out + decoder.decode(stderr) }
}

Deno.test(`a red test run ends by naming what failed, in full and by path`, async () => {
  const scripts = [`test.ts`, `test-stopped.ts`, `test-failures.ts`, `test-locks.ts`]
  await inCopy({ init: `git init -q` }, scripts, async (cwd) => {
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
  })
})
