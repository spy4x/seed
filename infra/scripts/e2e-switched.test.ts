/// <reference lib="deno.ns" />
/**
 * Runs `deno task e2e:switched`'s own command with a fake `deno` first on PATH, which records each
 * `e2e:local` it is asked for, and holds `SWITCHED_SPECS` to the specs that skip without a switch.
 */
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"
import { fromFileUrl } from "@std/path"
import { SWITCHED_SPECS } from "./e2e-local-plan.ts"

const ROOT = fromFileUrl(new URL(`../../`, import.meta.url))

const NOTES_OFF = `false false - task e2e:local e2e/notes-off.e2e.ts`
const COMMENT = `- - 1 task e2e:local e2e/blog-comment-write.e2e.ts`
const I18N = `- - 1 task e2e:local e2e/i18n.e2e.ts`

/** The runs of `e2e:local` a run of the task makes, and its exit code. `failing` names one that fails. */
async function run(args: string[], files?: string, failing = `none`) {
  const { tasks } = parse(await Deno.readTextFile(`${ROOT}deno.jsonc`)) as {
    tasks: Record<string, { command: string }>
  }
  const [deno, ...command] = tasks[`e2e:switched`].command.split(` `)
  expect(deno).toBe(`deno`)
  const dir = await Deno.makeTempDir()
  try {
    await Deno.writeTextFile(
      `${dir}/deno`,
      `#!/bin/sh\necho "\${NOTES:--} \${SPA_NOTES:--} \${E2E_SITE:--} $*" >> "${dir}/log"\n` +
        `case "$*" in *${failing}*) exit 3 ;; esac\n`,
    )
    await Deno.chmod(`${dir}/deno`, 0o755)
    await Deno.writeTextFile(`${dir}/log`, ``)
    const { code } = await new Deno.Command(Deno.execPath(), {
      args: [...command, ...args],
      cwd: ROOT,
      clearEnv: true,
      env: {
        PATH: `${dir}:/usr/bin:/bin`,
        HOME: dir,
        ...(files === undefined ? {} : { CI_PIPELINE_FILES: files }),
      },
      stdout: `null`,
      stderr: `null`,
    }).output()
    const ran = (await Deno.readTextFile(`${dir}/log`)).split(`\n`).filter(Boolean)
    return { code, ran }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`e2e:switched runs every switched spec with its own variables only`, async () => {
  expect(await run([])).toEqual({ code: 0, ran: [NOTES_OFF, COMMENT, I18N] })
})

Deno.test(`e2e:switched runs the second spec after the first failed, and fails when either did`, async () => {
  for (const failing of [`notes-off`, `blog-comment-write`]) {
    expect({ failing, ...await run([], undefined, failing) })
      .toEqual({ failing, code: 1, ran: [NOTES_OFF, COMMENT, I18N] })
  }
})

Deno.test(`e2e:switched --changed runs only the switched specs a pull request changes`, async () => {
  const cases: [files: string | undefined, ran: string[]][] = [
    // A tag, or more than 500 changed files.
    [undefined, []],
    [`[]`, []],
    [`["e2e/notes.e2e.ts","apps/api/index.ts","e2e/deleted.e2e.ts"]`, []],
    [`["e2e/notes-off.e2e.ts"]`, [NOTES_OFF]],
    [`["e2e/blog-comment-write.e2e.ts","e2e/notes-off.e2e.ts"]`, [NOTES_OFF, COMMENT]],
  ]
  for (const [files, ran] of cases) {
    expect({ files, ...await run([`--changed`], files) }).toEqual({ files, code: 0, ran })
  }
})

Deno.test(`every spec that names the switches it needs in its skip message is in SWITCHED_SPECS`, async () => {
  const named: Record<string, Record<string, string>> = {}
  for await (const { name } of Deno.readDir(`${ROOT}e2e`)) {
    if (!name.endsWith(`.e2e.ts`)) continue
    const text = await Deno.readTextFile(`${ROOT}e2e/${name}`)
    for (const skip of text.split(`test.skip(`).slice(1)) {
      const [call] = skip.split(/\btest(?:\.\w+)?\(/)
      const variables = /((?:\w+=\S+ )+)deno task e2e:local e2e\//.exec(call)?.[1]
      if (!variables) continue
      named[name] = Object.fromEntries(variables.trim().split(` `).map((pair) => pair.split(`=`)))
    }
  }
  expect(
    named,
    `CI runs a spec that skips without a switch only from SWITCHED_SPECS in infra/scripts/e2e-local-plan.ts: give it exactly the specs below, each with the variables its test.skip message names.`,
  ).toEqual(SWITCHED_SPECS)
})
