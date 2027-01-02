/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { dirname, fromFileUrl, join } from "@std/path"

const ROOT = fromFileUrl(new URL(`../..`, import.meta.url))
const REPO = `owner/app`

/** What one session did: each tool's answer, each `gh` call's arguments and what the scan got. */
interface Session {
  code: number
  stderr: string
  answers: { text: string; isError: boolean }[]
  tools: string[]
  gh: string[][]
  scanArgs: string
  scanned: string
}

/**
 * Runs `deno task signals:tools`, so the task's own permissions are tested too, and calls `calls`
 * in turn. Its fake `gh` records its arguments and prints `ghOutput`; its fake `gitleaks` records
 * its input and exits `scanExit`, or is missing when that is null.
 */
async function session(
  calls: [string, Record<string, unknown>][],
  { repo = REPO, scanExit = 0 as number | null, ghExit = 0, ghOutput = `done` } = {},
): Promise<Session> {
  const dir = await Deno.makeTempDir()
  try {
    const fake = (name: string, script: string) =>
      Deno.writeTextFile(join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
    await Deno.writeTextFile(join(dir, `output`), ghOutput)
    await fake(
      `gh`,
      `printf '%s\\0' "$@" >>"${dir}/gh.log"; echo >>"${dir}/gh.log"
/bin/cat "${dir}/output"; echo "gh says no" >&2; exit ${ghExit}`,
    )
    if (scanExit !== null) {
      await fake(
        `gitleaks`,
        `echo "$@" >"${dir}/args.log"; /bin/cat >>"${dir}/scan.log"; exit ${scanExit}`,
      )
    }
    const child = new Deno.Command(Deno.execPath(), {
      args: [`task`, `--quiet`, `signals:tools`],
      cwd: ROOT,
      // No system folder, so that a missing gitleaks is missing on every machine.
      env: { PATH: `${dir}:${dirname(Deno.execPath())}`, SIGNALS_GITHUB_REPO: repo },
      stdin: `piped`,
      stdout: `piped`,
      stderr: `piped`,
    }).spawn()
    const messages = [
      { method: `initialize`, params: { protocolVersion: `2025-06-18`, capabilities: {} } },
      { method: `tools/list` },
      ...calls.map(([name, args]) => ({ method: `tools/call`, params: { name, arguments: args } })),
    ].map((message, id) => `${JSON.stringify({ jsonrpc: `2.0`, id, ...message })}\n`)
    const [{ code, stdout, stderr }] = await Promise.all([
      child.output(),
      // A server that refuses to start closes its input early; its exit code tells.
      new Blob(messages).stream().pipeTo(child.stdin).catch(() => {}),
    ])
    const results = new TextDecoder().decode(stdout).split(`\n`).filter(Boolean)
      .map((line) => JSON.parse(line)).sort((a, b) => a.id - b.id)
      .map((answer) =>
        answer.result ?? { content: [{ text: answer.error.message }], isError: true }
      )
    const read = (name: string) => Deno.readTextFile(join(dir, name)).catch(() => ``)
    return {
      code,
      stderr: new TextDecoder().decode(stderr),
      tools: (results[1]?.tools ?? []).map(({ name }: { name: string }) => name),
      answers: results.slice(2).map(({ content, isError = false }) => ({
        text: content[0].text,
        isError,
      })),
      gh: (await read(`gh.log`)).split(`\0\n`).filter(Boolean).map((call) => call.split(`\0`)),
      scanArgs: (await read(`args.log`)).trim(),
      scanned: await read(`scan.log`),
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`offers these six tools and no other`, async () => {
  const expected = [`issues`, `issue`, `pulls`, `create_issue`, `comment`, `notify`]
  expect((await session([])).tools).toEqual(expected)
})

Deno.test(`creates an issue in the configured repository, with the marker first`, async () => {
  const body = `- It's "slow"\n- \`id\` $(id) $HOME\nEOF\n`
  const run = await session([
    [`create_issue`, { title: `Slow page`, body, labels: [`p3-medium`, `bug`] }],
  ], { ghOutput: `https://example.com/1` })
  expect(run.gh).toEqual([[
    ...[`issue`, `create`, `--repo`, REPO, `--title`, `Slow page`],
    ...[`--body`, `<!-- agent -->\n${body}`, `--label`, `p3-medium`, `--label`, `bug`],
  ]])
  expect(run.answers).toEqual([{ text: `"https://example.com/1"`, isError: false }])
})

Deno.test(`posts a one-line comment unchanged, whatever options or shell text it holds`, async () => {
  const body = `--body-file x -q -F $HOME $(id) \`id\``
  const run = await session([[`comment`, { number: 12, body }]])
  expect(run.gh).toEqual([
    [`issue`, `comment`, `12`, `--repo`, REPO, `--body`, `<!-- agent -->\n${body}`],
  ])
})

Deno.test(`scans the title, the body and the labels, and honours no allow comment`, async () => {
  const run = await session([
    [`create_issue`, { title: `The title`, body: `The body`, labels: [`the-label`] }],
    [`comment`, { number: 12, body: `The comment` }],
  ])
  for (const part of [`The title`, `The body`, `the-label`, `The comment`]) {
    expect(run.scanned).toContain(part)
  }
  expect(run.scanArgs).toBe(`stdin --redact --no-banner --ignore-gitleaks-allow`)
})

for (const [scan, scanExit] of [[`finds a secret`, 1], [`cannot run`, null]] as const) {
  Deno.test(`posts nothing and says so when the scan ${scan}`, async () => {
    const run = await session([
      [`create_issue`, { title: `Title`, body: `Body` }],
      [`comment`, { number: 12, body: `Body` }],
    ], { scanExit })
    expect(run.gh).toEqual([])
    for (const answer of run.answers) {
      expect(answer.isError).toBe(true)
      expect(answer.text).toContain(`Nothing was posted`)
    }
    expect(run.answers.length).toBe(2)
  })
}

Deno.test(`reads the open issues, one issue and the merged pull requests`, async () => {
  const run = await session([[`issues`, {}]], { ghOutput: `12\tOPEN\tSlow` })
  expect(run.gh).toEqual([
    [`issue`, `list`, `--repo`, REPO, `--state`, `open`, `--limit`, `200`],
  ])
  expect(run.answers).toEqual([{ text: `"12\\tOPEN\\tSlow"`, isError: false }])
  expect((await session([[`issue`, { number: 12 }]])).gh).toEqual([[
    ...[`issue`, `view`, `12`, `--repo`, REPO],
    ...[`--json`, `number,title,state,labels,author,body,comments`],
  ]])
  const [pulls] = (await session([[`pulls`, {}]])).gh
  expect(pulls.slice(0, -1)).toEqual(
    [`pr`, `list`, `--repo`, REPO, `--state`, `merged`, `--limit`, `200`, `--search`],
  )
  expect(pulls.at(-1)).toMatch(/^merged:>=\d{4}-\d\d-\d\d$/)
})

Deno.test(`refuses every other tool, argument and value without calling gh`, async () => {
  const run = await session([
    [`delete_issue`, { number: 12 }],
    [`issues`, { web: true }],
    [`issue`, {}],
    [`issue`, { number: `--web` }],
    [`issue`, { number: `https://example.com/owner/app/issues/1` }],
    [`issue`, { number: -1 }],
    [`issue`, { number: 1.5 }],
    [`comment`, { number: 12 }],
    [`comment`, { number: 12, body: ` ` }],
    [`comment`, { number: 12, body: `Body`, repo: `other/app` }],
    [`create_issue`, { title: `Title` }],
    [`create_issue`, { title: ` `, body: `Body` }],
    [`create_issue`, { title: `Title`, body: `Body`, labels: `bug` }],
  ])
  expect(run.answers.map(({ isError }) => isError)).toEqual(Array(13).fill(true))
  expect(run.gh).toEqual([])
})

Deno.test(`refuses to start without one owner/name repository and says how to set it`, async () => {
  for (const repo of [``, `app`, `example.com/owner/app`, `--web`]) {
    const run = await session([[`issues`, {}]], { repo })
    expect({ repo, code: run.code, gh: run.gh }).toEqual({ repo, code: 1, gh: [] })
    expect(run.stderr).toContain(`Set SIGNALS_GITHUB_REPO`)
  }
})

Deno.test(`reports gh's own words when gh fails`, async () => {
  const run = await session([[`comment`, { number: 12, body: `Body` }]], { ghExit: 4 })
  expect(run.answers).toEqual([{ text: `gh says no\n`, isError: true }])
})

Deno.test(`a notice without a channel is an error that names the setting`, async () => {
  const [answer] = (await session([[`notify`, { title: `Decided`, body: `A` }]])).answers
  expect(answer.isError).toBe(true)
  expect(answer.text).toContain(`SIGNALS_NOTIFY must name a channel`)
})
