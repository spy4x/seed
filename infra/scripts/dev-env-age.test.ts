/// <reference lib="deno.ns" />
/**
 * Holds Seed's committed dev env file, `infra/envs/.env.age`, to the variables Compose needs, so
 * a fresh worktree starts after `deno task env:decrypt` (https://github.com/spy4x/seed/issues/1337).
 * Only the values in that file are encrypted; its key names are plain text.
 */
import { expect } from "@std/expect"
import { parseEnvValues } from "./env-file.ts"

/** The names a Compose file reads as `${NAME}` or `${NAME:?…}`, outside comments and `$${…}`. */
function requiredVariables(compose: string): Set<string> {
  const code = compose.replace(/^\s*#.*$/gm, ``)
  return new Set([...code.matchAll(/(?<!\$)\$\{(\w+)(?::\?[^}]*)?\}/g)].map((match) => match[1]))
}

Deno.test("only variables read without a default, outside comments, count as required", () => {
  const compose = [
    "a: ${PLAIN}-${WITH_ERROR:?set it}",
    "b: ${DEFAULTED:-x} ${OUTER:-${NESTED}-files}",
    "c: $${ESCAPED} $$SHELL",
    "  # ${COMMENTED}",
  ].join(`\n`)
  expect([...requiredVariables(compose)]).toEqual([`PLAIN`, `WITH_ERROR`, `NESTED`])
})

Deno.test("the committed dev env file has every variable Compose reads without a default", async () => {
  const path = `infra/envs/.env.age`
  const encrypted = await Deno.readTextFile(path).catch((error) => {
    // A product deletes Seed's encrypted env files (docs/development.md, "Env files").
    if (error instanceof Deno.errors.NotFound) return null
    throw error
  })
  if (encrypted === null) return

  const required = requiredVariables(await Deno.readTextFile(`infra/compose/compose.shared.yml`))
  // Compose sets this one itself.
  required.delete(`COMPOSE_PROJECT_NAME`)
  const missing = [...required.difference(new Set(Object.keys(parseEnvValues(encrypted, path))))]
  expect(
    missing,
    `${path} lacks ${
      missing.join(`, `)
    }, which infra/compose/compose.shared.yml reads without a default. Add each to infra/envs/.env and run \`deno task env:encrypt\`.`,
  ).toEqual([])
})
