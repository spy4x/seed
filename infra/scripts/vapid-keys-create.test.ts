/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { writeVapidKeys } from "./vapid-keys-create.ts"

/**
 * Runs `body` in a fresh folder under tests/ (gitignored), removed afterwards, with umask 022, so
 * a file written without an explicit mode would come out world-readable whatever the shell's umask.
 */
async function inScratch(body: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-vapid-` })
  const umask = Deno.umask(0o022)
  try {
    await body(dir)
  } finally {
    Deno.umask(umask)
    await Deno.remove(dir, { recursive: true })
  }
}

const modeOf = async (path: string) => (await Deno.stat(path)).mode! & 0o777

Deno.test("new VAPID keys are written as public and private key JSON readable by the owner only", () =>
  inScratch(async (dir) => {
    await writeVapidKeys(`${dir}/vapid.json`)
    const keys = JSON.parse(await Deno.readTextFile(`${dir}/vapid.json`))
    expect(Object.keys(keys).sort()).toEqual([`privateKey`, `publicKey`])
    expect(keys.privateKey.d).toBeDefined()
    expect(await modeOf(`${dir}/vapid.json`)).toBe(0o600)
  }))

Deno.test("an existing world-readable key file becomes readable by the owner only", () =>
  inScratch(async (dir) => {
    await Deno.writeTextFile(`${dir}/vapid.json`, `{}`)
    await Deno.chmod(`${dir}/vapid.json`, 0o644)
    await writeVapidKeys(`${dir}/vapid.json`)
    expect(await modeOf(`${dir}/vapid.json`)).toBe(0o600)
  }))

Deno.test("a key file from a previous run is replaced with new keys, still owner-only", () =>
  inScratch(async (dir) => {
    await writeVapidKeys(`${dir}/vapid.json`)
    const first = await Deno.readTextFile(`${dir}/vapid.json`)
    await writeVapidKeys(`${dir}/vapid.json`)
    expect(await Deno.readTextFile(`${dir}/vapid.json`)).not.toBe(first)
    expect(await modeOf(`${dir}/vapid.json`)).toBe(0o600)
  }))
