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

Deno.test("a start and a read-only call both run with the settings hashes", async () => {
  const engine = engineCalls({ SETTINGS_VECTOR_YML: `abc123` })
  // `run` prints to the terminal, so only its exit code tells: 1 when the variable is unset.
  expect(await engine.run(`printenv`, [`SETTINGS_VECTOR_YML`])).toBe(0)
  const asked = await engine.ask(`printenv`, [`SETTINGS_VECTOR_YML`], 5_000)
  expect(asked.stdout).toBe(`abc123\n`)
})
