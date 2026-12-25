/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { changedFiles, plan } from "./browser-plan.ts"

const WORKFLOW = await Deno.readTextFile(
  fromFileUrl(new URL("../../.woodpecker/ci-browser.yml", import.meta.url)),
)

Deno.test(`the plan runs the jobs whose path lists in ci-browser.yml a changed file matches`, () => {
  const cases: [string, boolean, boolean][] = [
    [`libs/ui/a.tsx`, true, true],
    [`docs/capacity.md`, true, false],
    [`infra/scripts/e2e-local.sh`, false, true],
    [`README.md`, false, false],
  ]
  for (const [file, pages, smoke] of cases) {
    expect({ file, ...plan(WORKFLOW, [file]) }).toEqual({ file, pages, smoke })
  }
  expect(plan(WORKFLOW, [])).toEqual({ pages: true, smoke: true })
})

Deno.test(`a change to the GitHub workflow or to what plans it runs both jobs`, () => {
  for (
    const file of [
      `.github/workflows/browser.yml`,
      `infra/scripts/browser-plan.ts`,
      `infra/scripts/woodpecker-path.ts`,
    ]
  ) expect({ file, ...plan(WORKFLOW, [file]) }).toEqual({ file, pages: true, smoke: true })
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
