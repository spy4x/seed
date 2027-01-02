import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { npmFileIds } from "./npm-file-ids.ts"

const PREACT = `/repo/node_modules/.deno/preact@10.29.8/node_modules/preact/dist/preact.mjs`

/** What the plugin answers when the plugins after it resolve `preact` to `id`. */
async function resolveTo(id: string): Promise<unknown> {
  const hook = npmFileIds().resolveId as (...args: unknown[]) => Promise<unknown>
  const context = { resolve: () => Promise.resolve({ id, external: false }) }
  return await hook.call(context, `preact`, `/repo/apps/mpa/client.ts`, {})
}

describe(`npmFileIds`, () => {
  it(`names an npm file the Deno plugin loads by its plain path`, async () => {
    expect(await resolveTo(`\0deno::JavaScript::preact::${PREACT}#deno`))
      .toEqual({ id: PREACT, external: false })
  })

  it(`keeps a JSR module's Deno id`, async () => {
    const id = `\0deno::TypeScript::jsr:@spy4x/preact-ui@18.1.3/button::https://jsr.io/@spy4x/` +
      `preact-ui/18.1.3/button.tsx#deno`
    expect(await resolveTo(id)).toEqual({ id, external: false })
  })

  it(`keeps a linked checkout's JavaScript file on the Deno plugin`, async () => {
    const id = `\0deno::JavaScript::/pc/ui/x.js::/pc/ui/x.js#deno`
    expect(await resolveTo(id)).toEqual({ id, external: false })
  })

  it(`keeps a linked checkout's TypeScript file on the Deno plugin`, async () => {
    const id = `\0deno::TypeScript::/pc/ui/button.tsx::/pc/ui/button.tsx#deno`
    expect(await resolveTo(id)).toEqual({ id, external: false })
  })
})
