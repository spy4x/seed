/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// Runs apps/worker/+main.ts itself, on the public demo, with one bad administrator variable. The
// worker gets no network and no write access, so it can only stop at the variable's check or fail
// on a refused permission; the last log line on stderr tells which.

const WORKER = new URL(`../apps/worker/+main.ts`, import.meta.url).pathname
const ROOT = new URL(`..`, import.meta.url).pathname
const PEPPER = `fixture-pepper-0123456789-0123456789`

/** The worker's exit code and stderr, run with `env` over the least it needs to reach that check. */
async function runWorker(env: Record<string, string>): Promise<{ code: number; stderr: string }> {
  const inherited = [`PATH`, `HOME`, `DENO_DIR`].flatMap((name) => {
    const value = Deno.env.get(name)
    return value === undefined ? [] : [[name, value]]
  })
  const { code, stderr } = await new Deno.Command(Deno.execPath(), {
    args: [`run`, `--no-prompt`, `--allow-read`, `--allow-env`, WORKER],
    cwd: ROOT,
    clearEnv: true,
    env: {
      ...Object.fromEntries(inherited),
      DEMO_MODE: `true`,
      DB_HOST: `127.0.0.1`,
      DB_PORT: `1`,
      DB_USER: `u`,
      DB_PASS: `p`,
      DB_NAME: `n`,
      DOMAIN: `example.com`,
      ...env,
    },
    stdout: `null`,
    stderr: `piped`,
    signal: AbortSignal.timeout(60_000),
  }).output()
  return { code, stderr: new TextDecoder().decode(stderr).trim() }
}

/** The message of the worker's last structured log line. */
function lastMessage(stderr: string): string {
  return JSON.parse(stderr.split(`\n`).at(-1) ?? `{}`).msg
}

Deno.test(`the demo worker stops with code 1 on a bad DEMO_ADMIN_PASSWORD and never prints it`, async () => {
  const bad = `short`
  const { code, stderr } = await runWorker({ AUTH_PEPPER: PEPPER, DEMO_ADMIN_PASSWORD: bad })

  expect(code).toBe(1)
  expect(lastMessage(stderr)).toBe(`❌ DEMO_ADMIN_PASSWORD must be 8 to 50 characters`)
  expect(stderr).not.toContain(bad)
})

Deno.test(`the demo worker stops with code 1 on a short AUTH_PEPPER and never prints it`, async () => {
  const bad = `pepper-too-short-to-use`
  const { code, stderr } = await runWorker({ AUTH_PEPPER: bad })

  expect(code).toBe(1)
  expect(lastMessage(stderr)).toBe(
    `❌ AUTH_PEPPER must be set to the API's value (32 characters or more) on the public demo`,
  )
  expect(stderr).not.toContain(bad)
})
