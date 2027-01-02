/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

function missingSettings(example: string, guide: string): string[] {
  const names = new Set(Array.from(example.matchAll(/^#?[ \t]*([A-Z][A-Z0-9_]*)=/gm), (m) => m[1]))
  const documented = new Set(Array.from(guide.matchAll(/`([A-Z][A-Z0-9_]*)`/g), (m) => m[1]))
  return [...names.difference(documented)]
}

Deno.test(`the settings guide names every active and optional example setting`, async () => {
  const example = await Deno.readTextFile(new URL(`../infra/envs/.env.example`, import.meta.url))
  const guide = await Deno.readTextFile(new URL(`../docs/settings.md`, import.meta.url))
  const missing = missingSettings(example, guide)
  if (missing.length) {
    throw new Error(
      `In docs/settings.md, document each infra/envs/.env.example name in backticks: ` +
        missing.join(`, `),
    )
  }
})

Deno.test(`only exact backticked names count, even when grouped in prose`, () => {
  const example = `EMPTY=\nPORT=80\nPORT=81\n# OPTIONAL=\n\n# Set HOST= here\nHOST_NAME=\nPORT_2=`
  const guide = `Set \`HOST_NAME\` and \`PORT_2\` together. OPTIONAL is available.`
  expect(missingSettings(example, guide)).toEqual([`EMPTY`, `PORT`, `OPTIONAL`])
})
