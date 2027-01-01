/// <reference lib="deno.ns" />
/**
 * Lists pending translations across every namespace, grouped by language. With `--strict`, exits 1
 * when any translation problem remains (used by release gates).
 *
 * ```bash
 * deno task i18n:pending
 * deno task i18n:pending --strict
 * ```
 *
 * @module
 */
import {
  type CatalogProblem,
  type CatalogProblemKind,
  checkCatalogs,
} from "@spy4x/platform/universal/i18n"
import { NAMESPACES, readCatalogs } from "./stamp.ts"

/** Problem kinds tolerated on pull requests and `main` so PRs can edit `en.ts` alone. */
export const PENDING_KINDS: ReadonlySet<CatalogProblemKind> = new Set([
  `missing`,
  `stale`,
  `extra`,
  `orphan`,
])

/** A translation problem tagged with its namespace. */
export interface NamespaceProblem {
  namespace: string
  problem: CatalogProblem
}

const PLACEHOLDER_HINT =
  ` If you changed the English placeholders, give the English message a new key instead of editing the existing one.`

/**
 * Returns only the problems that still block pull requests and `main`, adding new-key guidance to
 * placeholder mismatches.
 */
export function blockingProblems(problems: readonly CatalogProblem[]): CatalogProblem[] {
  return problems
    .filter((problem) => !PENDING_KINDS.has(problem.kind))
    .map((problem) =>
      problem.kind === `placeholder`
        ? { ...problem, message: `${problem.message}${PLACEHOLDER_HINT}` }
        : problem
    )
}

/** Parses CLI arguments for `i18n/pending.ts`; accepts only no arguments or `--strict`. */
export function parsePendingArgs(args: readonly string[]): { strict: boolean } {
  if (args.length === 0) return { strict: false }
  if (args.length === 1 && args[0] === `--strict`) return { strict: true }
  const bad = args.find((arg) => arg !== `--strict`) ?? args[1] ?? args[0]
  throw new Error(`Usage: deno task i18n:pending [--strict] (unexpected argument: ${bad})`)
}

/** Formats translation problems grouped by sorted language, or a clean status line. */
export function formatPendingReport(entries: readonly NamespaceProblem[]): string {
  if (entries.length === 0) return `No pending translations.`
  const byLanguage = new Map<string, NamespaceProblem[]>()
  for (const entry of entries) {
    const list = byLanguage.get(entry.problem.language)
    if (list) list.push(entry)
    else byLanguage.set(entry.problem.language, [entry])
  }
  const lines: string[] = []
  for (const language of [...byLanguage.keys()].sort()) {
    const items = byLanguage.get(language)!
    lines.push(`${language} (${items.length}):`)
    for (const { namespace, problem } of items) {
      lines.push(`  - ${namespace}: ${problem.message}`)
    }
  }
  return lines.join(`\n`)
}

/** Collects every `checkCatalogs` problem across all namespaces under `rootDir`. */
export async function collectCatalogProblems(
  rootDir: URL = new URL(`./`, import.meta.url),
): Promise<NamespaceProblem[]> {
  const entries: NamespaceProblem[] = []
  for (const namespace of NAMESPACES) {
    const dir = new URL(`${namespace}/`, rootDir)
    for (const folder of await readCatalogs(dir)) {
      const { source, languages } = folder
      const locks: Record<string, string> = {}
      for (const language of Object.keys(languages)) {
        locks[language] = await Deno.readTextFile(new URL(`${language}.lock`, folder.dir)).catch(
          () => ``,
        )
      }
      const problems = await checkCatalogs({ source, languages, locks })
      for (const problem of problems) entries.push({ namespace: folder.namespace, problem })
    }
  }
  return entries
}

if (import.meta.main) {
  let strict = false
  try {
    ;({ strict } = parsePendingArgs(Deno.args))
  } catch (error) {
    console.error((error as Error).message)
    Deno.exit(2)
  }
  const entries = await collectCatalogProblems(new URL(`./`, import.meta.url))
  console.log(formatPendingReport(entries))
  if (strict && entries.length > 0) Deno.exit(1)
}
