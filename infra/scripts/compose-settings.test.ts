/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { settingsHashes } from "./compose-settings.ts"

/** Runs `check` on a directory of its own that holds `files`. */
async function withDir(files: Record<string, string>, check: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-settings-` })
  try {
    for (const [name, text] of Object.entries(files)) {
      await Deno.writeTextFile(`${dir}/${name}`, text)
    }
    await check(dir)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test("a changed file changes its own variable and no other", async () => {
  await withDir({ "vector.yml": `a`, "vmagent-relabel.yml": `b` }, async (dir) => {
    const before = await settingsHashes(dir)
    expect(Object.keys(before).sort()).toEqual([
      `SETTINGS_VECTOR_YML`,
      `SETTINGS_VMAGENT_RELABEL_YML`,
    ])
    await Deno.writeTextFile(`${dir}/vector.yml`, `changed`)
    const after = await settingsHashes(dir)
    expect(after.SETTINGS_VECTOR_YML).not.toBe(before.SETTINGS_VECTOR_YML)
    expect(after.SETTINGS_VMAGENT_RELABEL_YML).toBe(before.SETTINGS_VMAGENT_RELABEL_YML)
  })
})

Deno.test("a file replaced with the same content keeps its value, a short SHA-256", async () => {
  await withDir({ "a.yml": `abc` }, async (dir) => {
    await Deno.writeTextFile(`${dir}/next`, `abc`)
    await Deno.rename(`${dir}/next`, `${dir}/a.yml`)
    // The first 16 hex digits of the SHA-256 of "abc" (FIPS 180-2, appendix B.1).
    expect(await settingsHashes(dir)).toEqual({ SETTINGS_A_YML: `ba7816bf8f01cfea` })
  })
})

Deno.test("vapid.json, a private key, is never read and a folder gets no variable", async () => {
  await withDir({ "vapid.json": `key` }, async (dir) => {
    // A read of the key would now fail.
    await Deno.chmod(`${dir}/vapid.json`, 0o000)
    await Deno.mkdir(`${dir}/folder`)
    expect(await settingsHashes(dir)).toEqual({})
  })
})

Deno.test("two files that would share a variable are refused by name", async () => {
  await withDir({ "a.yml": `1`, "a-yml": `2` }, async (dir) => {
    await expect(settingsHashes(dir)).rejects.toThrow(`SETTINGS_A_YML`)
  })
})

Deno.test("a missing directory gives no variables; any other read error is thrown", async () => {
  await withDir({ "file": `` }, async (dir) => {
    expect(await settingsHashes(`${dir}/missing`)).toEqual({})
    await expect(settingsHashes(`${dir}/file`)).rejects.toThrow()
  })
})
