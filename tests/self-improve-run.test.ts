/// <reference lib="deno.ns" />
/**
 * Holds the daily review's agent to its limits: runs `infra/agents/self-improve.sh`, the one
 * command `docs/self-improving.md` gives, with a fake `claude` that records what it was given.
 */

import { expect } from "@std/expect"
import { join } from "@std/path"

const SCRIPT = `infra/agents/self-improve.sh`
const PAGE = `docs/self-improving.md`
const root = new URL(`..`, import.meta.url)

/** Runs the script on a bundle and `options`, or on `args`: its exit code and what `claude` got. */
async function review(
  { options = [], args, toolsExit = 0 }: {
    options?: string[]
    args?: string[]
    toolsExit?: number
  } = {},
): Promise<{ code: number; claude: string[] | null }> {
  const dir = await Deno.makeTempDir()
  try {
    const fake = (name: string, script: string) =>
      Deno.writeTextFile(join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
    await fake(`claude`, `printf '%s\\0' "$@" >"${dir}/claude.log"`)
    await fake(`deno`, `exit ${toolsExit}`)
    await Deno.writeTextFile(join(dir, `signals.md`), `# Signals`)
    const { code } = await new Deno.Command(`sh`, {
      args: [SCRIPT, ...(args ?? [dir, ...options])],
      cwd: root,
      env: { PATH: `${dir}:/usr/bin:/bin` },
    }).output()
    const log = await Deno.readTextFile(join(dir, `claude.log`)).catch(() => null)
    return { code, claude: log === null ? null : log.split(`\0`).slice(0, -1) }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

const READS = [
  ...[`Read(./**)`, `Grep(./**)`, `Glob(./**)`],
  ...[`mcp__review__issues`, `mcp__review__issue`, `mcp__review__pulls`],
]
const ACTS = [`mcp__review__create_issue`, `mcp__review__comment`, `mcp__review__notify`]
const REFUSED = [`.env`, `.env.*`, `.age/**`, `vapid.json*`, `.git/**`]

for (
  const { run, options, tools } of [
    { run: `daily`, options: [], tools: [...READS, ...ACTS] },
    { run: `dry`, options: [`--dry-run`], tools: READS },
  ]
) {
  Deno.test(`the agent of a ${run} run gets exactly the listed tools and no shell`, async () => {
    const { code, claude } = await review({ options })
    expect(code).toBe(0)
    const [print, prompt, ...given] = claude!
    expect(print).toBe(`-p`)
    expect(prompt.startsWith(`Dry run. `)).toBe(run === `dry`)
    expect(prompt).toContain(`# Self-improving review`)
    expect(
      given,
      `${SCRIPT} may give the agent only these tools and options. A shell cannot be limited by a ` +
        `list of commands, so a new need becomes a new tool of infra/scripts/signals-tools.ts.`,
    ).toEqual([
      ...[`--restricted`, `--strict-mcp-config`, `--permission-mode`, `dontAsk`],
      ...[`--tools`, `Read,Grep,Glob`],
      `--mcp-config`,
      JSON.stringify({
        mcpServers: { review: { command: `deno`, args: [`task`, `--quiet`, `signals:tools`] } },
      }),
      ...[`--allowedTools`, tools.join(`,`)],
      ...[`--disallowedTools`, REFUSED.map((path) => `Read(**/${path})`).join(`,`)],
    ])
  })
}

Deno.test(`no agent starts without its tools, without a bundle or with another option`, async () => {
  const refused = [
    { input: { toolsExit: 1 }, code: 1 },
    { input: { args: [`no-such-folder`] }, code: 1 },
    { input: { args: [] }, code: 2 },
    { input: { options: [`--tools`] }, code: 2 },
    { input: { options: [`--dry-run`, `--tools`] }, code: 2 },
  ]
  for (const { input, code } of refused) {
    expect({ input, ...await review(input) }).toEqual({ input, code, claude: null })
  }
})

Deno.test(`every run the page shows goes through the script`, async () => {
  const page = await Deno.readTextFile(new URL(PAGE, root))
  const runs = page.match(/^.*sh infra\/agents\/self-improve\.sh.*$/gm) ?? []
  expect(runs.map((run) => run.trim()), `${PAGE} shows the CI, the shell and the dry run.`)
    .toEqual([
      `- sh infra/agents/self-improve.sh .signals/today`,
      `sh infra/agents/self-improve.sh .signals/today`,
      `sh infra/agents/self-improve.sh .signals/today --dry-run`,
    ])
  expect(
    page.match(/claude (-p|--print)/g),
    `${PAGE} must not show a claude command of its own, because a copy goes stale. Use ${SCRIPT}.`,
  ).toBeNull()
})
