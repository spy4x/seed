/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

const WRAPPER = new URL(`./heavy.sh`, import.meta.url).pathname

/** Runs the wrapper with HEAVY_SH set to `limiter` and returns its exit code and output. */
async function wrap(limiter: string, ...args: string[]) {
  const { code, stdout } = await new Deno.Command(`bash`, {
    args: [WRAPPER, ...args],
    env: { HEAVY_SH: limiter },
    stdout: `piped`,
  }).output()
  return { code, stdout: new TextDecoder().decode(stdout) }
}

/** Gives `test` a temp dir and removes it afterwards. */
async function inTempDir(test: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir()
  try {
    await test(dir)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test("runs the command through an executable limiter, with its arguments", async () => {
  await inTempDir(async (dir) => {
    const limiter = `${dir}/limiter`
    await Deno.writeTextFile(limiter, `#!/usr/bin/env bash\necho "limiter: $*"\nexit 7\n`)
    await Deno.chmod(limiter, 0o755)
    expect(await wrap(limiter, `echo`, `a b`, `--c`)).toEqual({
      code: 7,
      stdout: `limiter: echo a b --c\n`,
    })
  })
})

Deno.test("runs the command plainly, passing its exit code, when the limiter is missing", async () => {
  await inTempDir(async (dir) => {
    expect(await wrap(`${dir}/missing`, `sh`, `-c`, `echo plain "$0"; exit 3`, `x`)).toEqual({
      code: 3,
      stdout: `plain x\n`,
    })
  })
})

Deno.test("runs the command plainly when the limiter is not executable", async () => {
  await inTempDir(async (dir) => {
    const limiter = `${dir}/limiter`
    await Deno.writeTextFile(limiter, `#!/usr/bin/env bash\necho limiter\n`)
    await Deno.chmod(limiter, 0o644)
    expect(await wrap(limiter, `echo`, `plain`)).toEqual({ code: 0, stdout: `plain\n` })
  })
})
