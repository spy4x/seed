/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { dirname, fromFileUrl, join } from "@std/path"

const ROOT = fromFileUrl(new URL(`../..`, import.meta.url))
const REPO = `owner/app`

/** What one run did: its exit code, each `gh` call's arguments and what the scan got. */
interface Run {
  code: number
  stderr: string
  gh: string[][]
  scanArgs: string
  scanned: string
}

/**
 * Runs `deno task signals:github`, so the task's own permissions are tested too, with a fake `gh`
 * that records its arguments and a fake `gitleaks` that records its input and exits `scanExit`.
 */
async function signalsGithub(
  args: string[],
  { repo = REPO, scanExit = 0, ghExit = 0 } = {},
): Promise<Run> {
  const dir = await Deno.makeTempDir()
  try {
    const fake = (name: string, script: string) =>
      Deno.writeTextFile(join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
    await fake(
      `gh`,
      `printf '%s\\0' "$@" >>"${dir}/gh.log"; echo >>"${dir}/gh.log"; exit ${ghExit}`,
    )
    await fake(
      `gitleaks`,
      `echo "$@" >"${dir}/args.log"; cat >"${dir}/scan.log"; exit ${scanExit}`,
    )
    const { code, stderr } = await new Deno.Command(`deno`, {
      args: [`task`, `--quiet`, `signals:github`, ...args],
      cwd: ROOT,
      env: {
        PATH: `${dir}:${dirname(Deno.execPath())}:/usr/bin:/bin`,
        SIGNALS_GITHUB_REPO: repo,
      },
      stdout: `piped`,
      stderr: `piped`,
    }).output()
    const read = (name: string) => Deno.readTextFile(join(dir, name)).catch(() => ``)
    return {
      code,
      stderr: new TextDecoder().decode(stderr),
      gh: (await read(`gh.log`)).split(`\0\n`).filter(Boolean).map((call) => call.split(`\0`)),
      scanArgs: (await read(`args.log`)).trim(),
      scanned: await read(`scan.log`),
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`creates an issue in the configured repository, with the marker first`, async () => {
  const run = await signalsGithub([`create`, `Slow page`, `- It's "slow"`, `p3-medium`, `bug`])
  expect(run.code).toBe(0)
  expect(run.gh).toEqual([[
    ...[`issue`, `create`, `--repo`, REPO, `--title`, `Slow page`],
    ...[`--body`, `<!-- agent -->\n- It's "slow"`, `--label`, `p3-medium`, `--label`, `bug`],
  ]])
})

Deno.test(`comments in the configured repository, passing the text on unchanged`, async () => {
  const text = `--body-file $HOME $(id) \`id\``
  const run = await signalsGithub([`comment`, `12`, text])
  expect(run.code).toBe(0)
  expect(run.gh).toEqual([
    [`issue`, `comment`, `12`, `--repo`, REPO, `--body`, `<!-- agent -->\n${text}`],
  ])
})

Deno.test(`scans the title, the body and the labels, and honours no allow comment`, async () => {
  const run = await signalsGithub([`create`, `The title`, `The body`, `the-label`])
  for (const part of [`The title`, `The body`, `the-label`]) expect(run.scanned).toContain(part)
  expect(run.scanArgs).toBe(`stdin --redact --no-banner --ignore-gitleaks-allow`)
  expect((await signalsGithub([`comment`, `12`, `The comment`])).scanned).toContain(`The comment`)
})

for (const args of [[`create`, `Title`, `Body`], [`comment`, `12`, `Body`]]) {
  Deno.test(`posts nothing when the scan of a ${args[0]} does not pass`, async () => {
    const run = await signalsGithub(args, { scanExit: 1 })
    expect(run.code).toBe(1)
    expect(run.gh).toEqual([])
    expect(run.stderr).toContain(`Nothing was posted`)
  })
}

Deno.test(`reads the open issues, one issue and the merged pull requests`, async () => {
  expect((await signalsGithub([`issues`])).gh).toEqual([
    [`issue`, `list`, `--repo`, REPO, `--state`, `open`, `--limit`, `200`],
  ])
  expect((await signalsGithub([`issue`, `12`])).gh).toEqual([[
    ...[`issue`, `view`, `12`, `--repo`, REPO],
    ...[`--json`, `number,title,state,labels,author,body,comments`],
  ]])
  const [pulls] = (await signalsGithub([`pulls`])).gh
  expect(pulls.slice(0, -1)).toEqual(
    [`pr`, `list`, `--repo`, REPO, `--state`, `merged`, `--limit`, `200`, `--search`],
  )
  expect(pulls.at(-1)).toMatch(/^merged:>=\d{4}-\d\d-\d\d$/)
})

Deno.test(`refuses every other action, option and argument without calling gh`, async () => {
  const refused = [
    [],
    [`delete`, `12`],
    [`issues`, `--web`],
    [`pulls`, `x`],
    [`issue`],
    [`issue`, `--web`],
    [`issue`, `https://example.com/owner/app/issues/1`],
    [`issue`, `12`, `--web`],
    [`comment`, `12`],
    [`comment`, `--edit-last`, `Body`],
    [`comment`, `12`, `Body`, `extra`],
    [`create`, `Title`],
    [`create`, `Title`, ` `],
  ]
  for (const args of refused) {
    const run = await signalsGithub(args)
    expect({ args, code: run.code, gh: run.gh }).toEqual({ args, code: 1, gh: [] })
    expect(run.stderr).toContain(`Usage:`)
  }
})

Deno.test(`refuses to run without one owner/name repository and says how to set it`, async () => {
  for (const repo of [``, `app`, `example.com/owner/app`, `--web`]) {
    const run = await signalsGithub([`issues`], { repo })
    expect({ repo, code: run.code, gh: run.gh }).toEqual({ repo, code: 1, gh: [] })
    expect(run.stderr).toContain(`Set SIGNALS_GITHUB_REPO`)
  }
})

Deno.test(`exits with gh's own code when gh fails`, async () => {
  expect((await signalsGithub([`comment`, `12`, `Body`], { ghExit: 4 })).code).toBe(4)
})
