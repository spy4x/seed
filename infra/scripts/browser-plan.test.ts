/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { changedFiles, plan, specsOutput } from "./browser-plan.ts"

const read = (name: string) =>
  Deno.readTextFile(fromFileUrl(new URL(`../../.woodpecker/${name}`, import.meta.url)))
const WORKFLOWS = [await read(`ci-browser.yml`), await read(`ci.yml`)] as const

const ALL = {
  lighthouse: true,
  pages: true,
  smoke: true,
  integration: true,
  runtimes: true,
  files: true,
}

Deno.test(`the plan runs the jobs whose Woodpecker path lists a changed file matches`, () => {
  const cases: [string, boolean, boolean, boolean, boolean, boolean, boolean][] = [
    [`libs/ui/a.tsx`, true, true, true, true, true, false],
    [`apps/spa/a.tsx`, false, true, true, true, false, false],
    [`docs/capacity.md`, true, true, false, false, false, false],
    [`infra/scripts/e2e-local.sh`, false, false, true, true, true, false],
    [`infra/backup/backup.sh`, false, false, false, true, false, false],
    [`README.md`, false, false, false, false, false, false],
  ]
  for (const [file, lighthouse, pages, smoke, integration, runtimes, files] of cases) {
    expect({ file, ...plan(...WORKFLOWS, [file]) })
      .toEqual({ file, lighthouse, pages, smoke, integration, runtimes, files })
  }
  expect(plan(...WORKFLOWS, [])).toEqual(ALL)
  expect(plan(...WORKFLOWS, [`linked.txt`])).toEqual(ALL)
})

Deno.test(`the file store suite runs for the file code, its Garage setup and a library version`, () => {
  const cases: [string, boolean][] = [
    [`libs/server/files/files.ts`, true],
    [`tests/files/garage.test.ts`, true],
    [`infra/configs/garage.toml`, true],
    [`infra/compose/compose.shared.yml`, true],
    [`infra/scripts/close-fds.sh`, true],
    [`infra/scripts/e2e-local-reclaim.sh`, true],
    [`deno.lock`, true],
    [`infra/compose/compose.prod.yml`, false],
  ]
  for (const [file, files] of cases) {
    expect({ file, files: plan(...WORKFLOWS, [file]).files }).toEqual({ file, files })
  }
})

Deno.test(`a change to any repository file tests/files/run.sh names runs the file store suite`, async () => {
  const script = await Deno.readTextFile(
    fromFileUrl(new URL(`../../tests/files/run.sh`, import.meta.url)),
  )
  const named = [...new Set(script.match(/\binfra\/[\w./-]*\w/g))]
  // A pattern that finds nothing would pass the check below.
  expect(named).toEqual(expect.arrayContaining([
    `infra/scripts/close-fds.sh`,
    `infra/scripts/e2e-local-reclaim.sh`,
    `infra/compose/compose.shared.yml`,
    `infra/configs/garage.toml`,
  ]))
  const missed = named.filter((file) => !plan(...WORKFLOWS, [file]).files)
  expect(missed.map((file) => `add ${file} to FILE_STORE_PATHS in infra/scripts/browser-plan.ts`))
    .toEqual([])
})

Deno.test(`the smoke job is told only the changed specs, as one line of JSON`, () => {
  expect(specsOutput([
    `e2e/tags.e2e.ts`,
    `e2e/mpa/site.mpa.ts`,
    `e2e/fixtures/app.ts`,
    `apps/a.ts`,
    `e2e/a\nb.e2e.ts`,
  ])).toBe(`specs=["e2e/tags.e2e.ts","e2e/a\\nb.e2e.ts"]`)
  expect(specsOutput([])).toBe(`specs=[]`)
})

Deno.test(`a changed spec reaches the smoke run through both scripts`, async () => {
  const root = fromFileUrl(new URL(`../../`, import.meta.url))
  const dir = await Deno.makeTempDir()
  const run = async (command: string, args: string[], cwd: string, env = {}) => {
    const { success, stdout, stderr } = await new Deno.Command(command, { args, cwd, env }).output()
    if (!success) throw new Error(new TextDecoder().decode(stderr))
    return new TextDecoder().decode(stdout)
  }
  try {
    const commit = `git add . && git -c user.name=t -c user.email=t@example.com commit -qm t`
    await run(`bash`, [
      `-ec`,
      `git init -q; cp -r "$1.woodpecker" .; ${commit}; mkdir e2e; echo > e2e/tags.e2e.ts; ${commit}`,
      `bash`,
      root,
    ], dir)
    const output = `${dir}/output`
    await run(
      `deno`,
      [
        `run`,
        `--node-modules-dir=none`,
        `-A`,
        `${root}infra/scripts/browser-plan.ts`,
      ],
      dir,
      { GITHUB_OUTPUT: output },
    )
    const specs = (await Deno.readTextFile(output)).match(/^specs=(.*)$/m)?.[1]
    expect(specs).toBe(`["e2e/tags.e2e.ts"]`)
    const passes = await run(
      `deno`,
      [
        `run`,
        `-A`,
        `infra/scripts/e2e-local-plan.ts`,
        ``,
        `--smoke`,
        `--changed`,
      ],
      root,
      { CI_PIPELINE_FILES: specs },
    )
    expect(passes.split(`\n`)).toContain(`arg tags.e2e.ts`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`a change to the GitHub workflow or to what plans it runs every job`, () => {
  for (
    const file of [
      `.github/workflows/browser.yml`,
      `infra/scripts/browser-plan.ts`,
      `infra/scripts/woodpecker-path.ts`,
    ]
  ) expect({ file, ...plan(...WORKFLOWS, [file]) }).toEqual({ file, ...ALL })
})

Deno.test(`the changed files hold a moved file's old path too, and a non-ASCII name as it is`, async () => {
  const dir = await Deno.makeTempDir()
  const git = async (...args: string[]) => {
    const { success, stderr } = await new Deno.Command(`git`, {
      args: [`-c`, `user.name=t`, `-c`, `user.email=t@example.com`, ...args],
      cwd: dir,
    }).output()
    if (!success) throw new Error(new TextDecoder().decode(stderr))
  }
  try {
    await git(`init`, `-q`)
    await git(`config`, `diff.renames`, `true`)
    await Deno.mkdir(`${dir}/libs`)
    await Deno.writeTextFile(`${dir}/libs/a.ts`, `export const a = 1\n`)
    await git(`add`, `.`)
    await git(`commit`, `-qm`, `one`)
    await Deno.mkdir(`${dir}/infra`)
    await git(`mv`, `libs/a.ts`, `infra/a.ts`)
    await Deno.writeTextFile(`${dir}/café.md`, `a\n`)
    await git(`add`, `.`)
    await git(`commit`, `-qm`, `two`)
    expect((await changedFiles(dir)).sort()).toEqual([`café.md`, `infra/a.ts`, `libs/a.ts`])
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`a diff git cannot make fails the plan instead of skipping the jobs`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    await expect(changedFiles(dir)).rejects.toThrow(`git diff failed`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
