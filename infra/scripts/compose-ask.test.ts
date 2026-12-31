/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { askEngine, engineCalls } from "./compose.ts"

Deno.test("askEngine stops a command that misses its deadline and says it did not answer", async () => {
  // Without the signal, `sleep 30` runs to its end; the guard turns that into a failure.
  let guard: ReturnType<typeof setTimeout> | undefined
  const stuck = new Promise<never>((_, reject) => {
    guard = setTimeout(() => reject(new Error("askEngine did not stop the command")), 5_000)
  })
  try {
    const result = await Promise.race([
      askEngine("sleep", ["30"], 200).then(() => "answered", (error: Error) => error.message),
      stuck,
    ])
    expect(result).toContain("did not answer within")
  } finally {
    clearTimeout(guard)
  }
})

Deno.test("askEngine returns what a command printed and its exit code", async () => {
  const result = await askEngine("sleep", ["0"], 5_000)
  expect(result).toEqual({ code: 0, stdout: "", stderr: "" })
})

Deno.test("askEngine answers when a command ends without reading its input", async () => {
  // More than a pipe holds, so the write is still open when `printenv` exits.
  const input = "x".repeat(4_000_000)
  const asked = await askEngine("printenv", ["MARK"], 5_000, { MARK: "yes" }, input)
  expect(asked).toEqual({ code: 0, stdout: "yes\n", stderr: "" })
})

Deno.test("a start and a read-only call both run with the settings hashes", async () => {
  const engine = engineCalls({ SETTINGS_VECTOR_YML: `abc123` }, {})
  // `run` prints to the terminal, so only its exit code tells: 1 when the variable is unset.
  expect(await engine.run(`printenv`, [`SETTINGS_VECTOR_YML`])).toBe(0)
  const asked = await engine.ask(`printenv`, [`SETTINGS_VECTOR_YML`], 5_000)
  expect(asked.stdout).toBe(`abc123\n`)
})

Deno.test("Compose uses the file's project, database and profiles over conflicting overrides", async () => {
  const overrides = {
    PROJECT: `other`,
    COMPOSE_PROJECT_NAME: `other`,
    DB_NAME: `other_db`,
    COMPOSE_PROFILES: `backup`,
    SPA: `false`,
  }
  const file = { PROJECT: `example`, DB_NAME: `app_dev`, SPA: `true` }
  const engine = engineCalls(overrides, file)
  const asked = await engine.ask(`printenv`, Object.keys(overrides), 5_000)
  expect(asked.stdout).toBe(`example\nexample\napp_dev\n\nfalse\n`)
  const enabled = engineCalls({}, { ...file, COMPOSE_PROFILES: `backup` })
  const names = [`PROJECT`, `COMPOSE_PROJECT_NAME`, `DB_NAME`, `COMPOSE_PROFILES`]
  expect(await enabled.run(`printenv`, names)).toBe(0)
  expect((await enabled.ask(`printenv`, [`COMPOSE_PROFILES`], 5_000)).stdout).toBe(`backup\n`)
})
