/// <reference lib="deno.ns" />
/**
 * Holds the daily review's tool lists in `docs/self-improving.md` to its limits. The page shows
 * them three times (the prose, the CI pipeline and the shell block), and people copy any of them.
 */

import { expect } from "@std/expect"

const PAGE = `docs/self-improving.md`
const page = await Deno.readTextFile(new URL(`../${PAGE}`, import.meta.url))

/** The entries of the one tool list each of `marks` finds. */
function lists(marks: RegExp[]): string[][] {
  return marks.map((mark) => {
    const found = [...page.matchAll(mark)]
    if (found.length !== 1) {
      throw new Error(`${PAGE} must have exactly one tool list matching ${mark}`)
    }
    return found[0][1].split(`,`)
  })
}

const allowed = lists([/^(Read\(\.\/.*)$/gm, /--allowedTools "(Read.*)"$/gm, /^ALLOW='(.*)'$/gm])
const refused = lists([
  /^(Read\(\*\*.*)$/gm,
  /--disallowedTools "(Read.*)"$/gm,
  /^DENY='(.*)'$/gm,
])

/** What the agent may never do, whatever else the lists say. */
const REFUSALS = [
  ...[`.env`, `.env.*`, `.age/**`, `vapid.json*`].flatMap((path) => [
    `Read(**/${path})`,
    `Read(//**/${path})`,
  ]),
  ...[`--body-file`, `-F`, `--recover`, `--jq`, `-q`].map((option) => `Bash(* ${option}*)`),
  `Edit`,
  `Write`,
  `NotebookEdit`,
]

Deno.test(`the three copies of each tool list are identical`, () => {
  for (const copies of [allowed, refused]) {
    for (const copy of copies) {
      expect(copy, `${PAGE} shows each tool list three times; change all three.`).toEqual(copies[0])
    }
  }
})

Deno.test(`every refused list keeps every refusal`, () => {
  for (const copy of refused) {
    expect(
      REFUSALS.filter((refusal) => !copy.includes(refusal)),
      `Put these refusals back in every refused list of ${PAGE}.`,
    ).toEqual([])
  }
})

Deno.test(`the agent runs no command but signals:github and signals:notify, so no gh option`, () => {
  for (const copy of allowed) {
    expect(
      copy.filter((tool) => tool.startsWith(`Bash`)),
      `${PAGE} may allow only these two commands: refusals cannot cover every spelling of a gh ` +
        `option, so the agent reaches GitHub only through deno task signals:github.`,
    ).toEqual([`Bash(deno task signals:github:*)`, `Bash(deno task signals:notify:*)`])
  }
})

Deno.test(`every documented run ignores the user's own settings and refuses what is not listed`, () => {
  const runs = page.match(/claude -p [^\n]*\n[^\n]*/g) ?? []
  expect(runs.length, `${PAGE} shows the claude command in CI, by hand and as a dry run.`).toBe(3)
  for (const run of runs) {
    expect(run, `Each claude run in ${PAGE} needs both flags, or the user's settings widen it.`)
      .toContain(`--permission-mode dontAsk --setting-sources project`)
  }
})
