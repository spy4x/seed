/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

// The child process of `deno test --parallel` holds one lock table for all its files.
Deno.test("lets two test files hold the same lock name at once", async () => {
  const dir = await Deno.makeTempDir()
  try {
    // Each file holds the lock until it sees that the other holds it too.
    const file = (mine: string, other: string, body: string) =>
      Deno.writeTextFile(
        `${dir}/${mine}.test.ts`,
        `Deno.test("holds ${mine}", async () => {
          const deadline = AbortSignal.timeout(20_000)
          await navigator.locks.request("offline-outbox:7", async () => {
            await Deno.writeTextFile("${dir}/${mine}", "")
            while (!await Deno.stat("${dir}/${other}").then(() => true, () => false)) {
              deadline.throwIfAborted()
              await new Promise((resolve) => setTimeout(resolve, 50))
            }
            ${body}
          })
        })`,
      )
    await file(`first`, `second`, ``)
    // The call with options, on a name this file already holds: real locks still exclude.
    await file(
      `second`,
      `first`,
      `await navigator.locks.request("offline-outbox:7", { ifAvailable: true }, (lock) => {
        if (lock) throw new Error("the file's own lock did not exclude")
      })`,
    )
    const root = new URL(`../`, import.meta.url).pathname
    const result = await new Deno.Command(`deno`, {
      env: { DENO_JOBS: `2` },
      args: [
        `test`,
        `--no-check`,
        // The locked versions: without the lock, this run installs newer ones into node_modules.
        `--frozen`,
        `--parallel`,
        `--allow-read`,
        `--allow-write`,
        `--config=${root}deno.jsonc`,
        `--preload=${root}infra/scripts/test-locks.ts`,
        `${dir}/first.test.ts`,
        `${dir}/second.test.ts`,
      ],
    }).output()
    const output = new TextDecoder().decode(result.stdout) +
      new TextDecoder().decode(result.stderr)
    expect(output).toContain(`2 passed`)
    expect(result.success).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
