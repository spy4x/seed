/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

/** Run the real CLI with only fixture read access and no permission to start a container. */
async function run(scenario: string, env?: string) {
  const cwd = await Deno.makeTempDir()
  try {
    if (env) {
      await Deno.mkdir(`${cwd}/infra/envs`, { recursive: true })
      await Deno.writeTextFile(`${cwd}/infra/envs/.env`, env)
    }
    const { code, stderr } = await new Deno.Command(Deno.execPath(), {
      cwd,
      args: [
        `run`,
        `--no-prompt`,
        `--cached-only`,
        `--config`,
        new URL(`../../deno.jsonc`, import.meta.url).pathname,
        `--allow-read=./infra/envs`,
        new URL(`./run.ts`, import.meta.url).pathname,
        scenario,
      ],
    }).output()
    return { code, error: new TextDecoder().decode(stderr) }
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
}

Deno.test(`load rejects an unknown scenario before reading the environment`, async () => {
  const { code, error } = await run(`bogus`)
  expect(error).toContain(
    `Unknown scenario bogus; choose from browse, write, sockets, group, group-reads`,
  )
  expect(code).toBe(2)
})

Deno.test(`load refuses browse on a non-development stack`, async () => {
  const { code, error } = await run(`browse`, `ENV=stage\n`)
  expect(error).toContain(`runs against a development stack only; infra/envs/.env has ENV=stage`)
  expect(code).toBe(1)
})
