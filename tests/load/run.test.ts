/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { CHANGES_WINDOW_MAX } from "@domain/groups"
import { parseLoadArgs } from "./run.ts"

/** Run the real CLI with only fixture read access and no permission to start a container. */
async function run(cliArgs: string[], env?: string) {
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
        ...cliArgs,
      ],
    }).output()
    return { code, error: new TextDecoder().decode(stderr) }
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
}

Deno.test(`parseLoadArgs accepts group and group-reads with valid --window values`, () => {
  expect(parseLoadArgs([`group`, `M`])).toEqual({ scenarios: [`group`], tier: `M`, window: 0 })
  expect(parseLoadArgs([`group`, `M`, `--window`, `0`]))
    .toEqual({ scenarios: [`group`], tier: `M`, window: 0 })
  expect(parseLoadArgs([`group`, `M`, `--window`, `10000`]))
    .toEqual({ scenarios: [`group`], tier: `M`, window: 10_000 })
  expect(parseLoadArgs([`group-reads`, `L`, `--window`, String(CHANGES_WINDOW_MAX)]))
    .toEqual({ scenarios: [`group-reads`], tier: `L`, window: CHANGES_WINDOW_MAX })
  expect(parseLoadArgs([`browse`])).toEqual({ scenarios: [`browse`], tier: undefined, window: 0 })
})

Deno.test(`parseLoadArgs rejects invalid, missing, repeated, or misplaced --window values`, () => {
  for (
    const args of [
      [`group`, `M`, `--window`],
      [`group`, `M`, `--window`, `--other`],
      [`group`, `M`, `--window`, ``],
      [`group`, `M`, `--window`, `01`],
      [`group`, `M`, `--window`, `-1`],
      [`group`, `M`, `--window`, `1.5`],
      [`group`, `M`, `--window`, String(CHANGES_WINDOW_MAX + 1)],
      [`group`, `M`, `--window`, `abc`],
      [`group`, `M`, `--window`, `10`, `--window`, `20`],
      [`browse`, `--window`, `10`],
      [`--window`, `10`],
    ]
  ) {
    expect(() => parseLoadArgs(args), args.join(` `)).toThrow()
  }
})

Deno.test(`load rejects an unknown scenario before reading the environment`, async () => {
  const { code, error } = await run([`bogus`])
  expect(error).toContain(
    `Unknown scenario bogus; choose from browse, write, sockets, group, group-reads`,
  )
  expect(code).toBe(2)
})

Deno.test(`load rejects invalid --window values with exit 2`, async () => {
  for (
    const args of [
      [`group`, `M`, `--window`],
      [`group`, `M`, `--window`, `100001`],
      [`group`, `M`, `--window`, `01`],
      [`browse`, `--window`, `10000`],
    ]
  ) {
    const { code, error } = await run(args)
    expect(error, args.join(` `)).toContain(`--window`)
    expect(code, args.join(` `)).toBe(2)
  }
})

Deno.test(`load refuses a valid group --window run on a non-development stack`, async () => {
  const { code, error } = await run([`group`, `M`, `--window`, `10000`], `ENV=stage\n`)
  expect(error).toContain(`runs against a development stack only; infra/envs/.env has ENV=stage`)
  expect(code).toBe(1)
})

Deno.test(`load refuses browse on a non-development stack`, async () => {
  const { code, error } = await run([`browse`], `ENV=stage\n`)
  expect(error).toContain(`runs against a development stack only; infra/envs/.env has ENV=stage`)
  expect(code).toBe(1)
})
