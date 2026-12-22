/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { askEngine } from "./compose.ts"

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
