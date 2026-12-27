/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { readBotCheckSetup } from "./bot-check.ts"

const keys = { TURNSTILE_SITE_KEY: `site`, TURNSTILE_SECRET_KEY: `secret` }
const testing = {
  TURNSTILE_SITE_KEY: `1x${`0`.repeat(20)}AA`,
  TURNSTILE_SECRET_KEY: `1x${`0`.repeat(32)}AA`,
}

function start(values: Record<string, string>, production: boolean) {
  const warnings: string[] = []
  const env = new Map(Object.entries(values))
  const setup = readBotCheckSetup(env, production, (message) => warnings.push(message))
  return { setup, warnings }
}

for (
  const [name, values] of [
    [`absent`, {}],
    [`blank`, { TURNSTILE_SITE_KEY: ` `, TURNSTILE_SECRET_KEY: ` ` }],
  ] as const
) {
  Deno.test(`production warns once and leaves the bot check off with ${name} keys`, () => {
    const { setup, warnings } = start(values, true)
    expect(setup).toBeNull()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^warn: .*bot check.*off/i)
  })
}

Deno.test(`development leaves the bot check off silently without keys`, () => {
  expect(start({}, false)).toEqual({ setup: null, warnings: [] })
})

for (const key of [`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`] as const) {
  Deno.test(`production rejects a testing ${key} by name without its value`, () => {
    const boot = () => start({ ...keys, [key]: testing[key] }, true)
    expect(boot).toThrow(key)
    expect(boot).not.toThrow(testing[key])
  })

  Deno.test(`startup fails with only ${key}`, () => {
    expect(() => start({ [key]: keys[key] }, true)).toThrow()
  })
}

Deno.test(`development enables the bot check silently with testing keys`, () => {
  const { setup, warnings } = start(testing, false)
  expect(setup).toBeTruthy()
  expect(warnings).toEqual([])
})

Deno.test(`production enables the bot check silently with configured keys`, () => {
  const { setup, warnings } = start(keys, true)
  expect(setup).toBeTruthy()
  expect(warnings).toEqual([])
})
