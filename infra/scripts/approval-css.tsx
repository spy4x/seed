/// <reference lib="deno.ns" />
/**
 * Compiles the styles of the page at `/authorize`. The API draws that page and runs no Vite, so the
 * compiled sheet is committed as `apps/api/services/approval-page-css.ts`, holding only the
 * classes the page renders. `deno task approval:css` writes it, and the test beside it fails when
 * it is out of date.
 *
 * @module
 */

import { INK_CSS, PRESET_CSS, TOKENS_CSS } from "@spy4x/preact-theme"
import { compile } from "tailwindcss"
import tailwindCss from "tailwindcss/index.css" with { type: "text" }
import { ApiTokenAccess } from "@domain/api-tokens"
import { requestReader } from "@server/mail/reader.ts"
import {
  APPROVAL_DEAD_ENDS,
  type ApprovalDeadEndKind,
  type ApprovalScreenProps,
} from "@ui/auth/approval-screen.tsx"
import brandCss from "../../libs/ui/brand.css" with { type: "text" }
import { approvalDeadEndPage, approvalPage } from "../../apps/api/services/approval-page.tsx"

const TARGET = `apps/api/services/approval-page-css.ts`

/** The stylesheets the entry imports, in the order of `apps/spa/src/app.css`. */
const SHEETS: Record<string, string> = {
  "tailwindcss": tailwindCss,
  "tokens.css": TOKENS_CSS,
  "preset.css": PRESET_CSS,
  "ink.css": INK_CSS,
  "brand.css": brandCss,
}

const FORM: ApprovalScreenProps = {
  action: `/authorize`,
  consentId: `consent`,
  app: `app.example.com`,
  selfName: `Example`,
  signedInAs: `ada@example.com`,
  redirectHost: `app.example.com`,
  loopback: false,
  accessEnds: `1 January 2026`,
  groups: [{ id: `1`, name: `One` }],
  mayWrite: true,
  notes: true,
  needsCode: true,
}
const SEVERAL = [{ id: `1`, name: `One` }, { id: `2`, name: `Two`, replaces: `1 January 2026` }]

/** Every state of the page: a class that no state here shows gets no style. */
function pages(): string[] {
  const reader = requestReader(`en`)
  return [
    FORM,
    { ...FORM, loopback: true, groups: SEVERAL, error: `groupMissing` as const },
    { ...FORM, chosen: { access: ApiTokenAccess.WRITE }, error: `passwordInvalid` as const },
    { ...FORM, error: `codeInvalid` as const },
    { ...FORM, error: { retryAfterSeconds: 60 } },
  ].map((props) => approvalPage(props, reader)).concat(
    (Object.keys(APPROVAL_DEAD_ENDS) as ApprovalDeadEndKind[])
      .map((kind) => approvalDeadEndPage(kind, FORM.app, reader)),
  )
}

/** The class names in `html`. */
function classNames(html: string): string[] {
  return [...html.matchAll(/ class="([^"]*)"/g)].flatMap(([, names]) =>
    names.replaceAll(`&quot;`, `"`).replaceAll(`&gt;`, `>`).replaceAll(`&amp;`, `&`).split(/\s+/)
  )
}

/** The module that holds the page's compiled styles. */
export async function approvalCssModule(): Promise<string> {
  const entry = Object.keys(SHEETS).map((id) => `@import "${id}";`).join(`\n`)
  const compiler = await compile(entry, {
    loadStylesheet: (id) => {
      const content = SHEETS[id]
      if (content === undefined) throw new Error(`No stylesheet is known as "${id}"`)
      return Promise.resolve({ path: id, base: ``, content })
    },
  })
  const css = compiler.build([...new Set(pages().flatMap(classNames))].sort())
    .replace(/\/\*[\s\S]*?\*\//g, ``).replace(/\n\s*/g, `\n`)
  // Either would end the <style> element around it, or hide its end.
  if (/<[/!]/.test(css)) throw new Error(`The approval page's styles hold a closing tag`)
  return `// Written by \`deno task approval:css\`. Do not edit.\n` +
    `// deno-fmt-ignore-file\n` +
    `/** The styles of the page at \`/authorize\`, for its <style> element. */\n` +
    `export const APPROVAL_PAGE_CSS = ${JSON.stringify(css)}\n`
}

if (import.meta.main) await Deno.writeTextFile(TARGET, await approvalCssModule())
