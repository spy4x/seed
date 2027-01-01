/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { CatalogProblem } from "@spy4x/platform/universal/i18n"
import {
  blockingProblems,
  formatPendingReport,
  parsePendingArgs,
  PENDING_KINDS,
} from "./pending.ts"
import { selectStampLanguages } from "./stamp.ts"

function problem(kind: CatalogProblem["kind"], language = `de`, key = `App.k`): CatalogProblem {
  return {
    kind,
    language,
    key,
    message: `${language} "${key}" is ${kind}.`,
  }
}

Deno.test(`blockingProblems tolerates missing, stale, extra and orphan`, () => {
  expect([...PENDING_KINDS].sort()).toEqual([`extra`, `missing`, `orphan`, `stale`])
  const pending = [
    problem(`missing`),
    problem(`stale`),
    problem(`extra`),
    problem(`orphan`),
  ]
  expect(blockingProblems(pending)).toEqual([])
})

Deno.test(`blockingProblems keeps empty, tag and plural`, () => {
  const blocking = [
    problem(`empty`),
    problem(`tag`),
    problem(`plural`),
  ]
  expect(blockingProblems(blocking)).toEqual(blocking)
})

Deno.test(`blockingProblems keeps placeholder and suggests a new English key`, () => {
  const [result] = blockingProblems([problem(`placeholder`)])
  expect(result.kind).toBe(`placeholder`)
  expect(result.message).toContain(`placeholder`)
  expect(result.message).toContain(`new key`)
})

Deno.test(`parsePendingArgs accepts no args or --strict and rejects unknown arguments`, () => {
  expect(parsePendingArgs([])).toEqual({ strict: false })
  expect(parsePendingArgs([`--strict`])).toEqual({ strict: true })
  expect(() => parsePendingArgs([`--foo`])).toThrow(/Usage: deno task i18n:pending \[--strict\]/)
  expect(() => parsePendingArgs([`--strict`, `extra`])).toThrow(
    /Usage: deno task i18n:pending \[--strict\]/,
  )
})

Deno.test(`formatPendingReport returns clean message when no problems exist`, () => {
  expect(formatPendingReport([])).toBe(`No pending translations.`)
})

Deno.test(`formatPendingReport groups problems by sorted language with namespace and message`, () => {
  const report = formatPendingReport([
    { namespace: `site`, problem: problem(`stale`, `fr`, `Site.title`) },
    { namespace: `app`, problem: problem(`missing`, `de`, `App.save`) },
    { namespace: `admin`, problem: problem(`extra`, `de`, `Admin.old`) },
  ])
  expect(report).toBe(
    [
      `de (2):`,
      `  - app: de "App.save" is missing.`,
      `  - admin: de "Admin.old" is extra.`,
      `fr (1):`,
      `  - site: fr "Site.title" is stale.`,
    ].join(`\n`),
  )
})

Deno.test(`selectStampLanguages returns all translated languages when no args are given`, () => {
  expect(selectStampLanguages([], [`de`, `es`, `fr`])).toEqual([`de`, `es`, `fr`])
})

Deno.test(`selectStampLanguages selects and deduplicates requested languages`, () => {
  expect(selectStampLanguages([`fr`, `de`, `fr`], [`de`, `es`, `fr`])).toEqual([`fr`, `de`])
})

Deno.test(`selectStampLanguages rejects flags, en and unknown languages`, () => {
  expect(() => selectStampLanguages([`en`], [`de`, `fr`])).toThrow(/de, fr/)
  expect(() => selectStampLanguages([`xx`], [`de`, `fr`])).toThrow(/de, fr/)
  expect(() => selectStampLanguages([`--bad`], [`de`, `fr`])).toThrow(/de, fr/)
  expect(() => selectStampLanguages([`de`, `xx`], [`de`, `fr`])).toThrow(/xx/)
})
