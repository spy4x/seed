/// <reference lib="deno.ns" />
/**
 * The gate of the weekly image scan (.woodpecker/image-scan.yml): reads the JSON files that
 * `osv-scanner scan image --format json` wrote, one per image, and exits 1 when any image has a
 * high or critical vulnerability that a newer package version fixes.
 *
 * osv-scanner cannot filter by severity or fix, only report every finding. High is a CVSS score of
 * 7.0 or more (`max_severity`); a finding with no score takes the database's own rating
 * (`database_specific.severity`, such as GitHub's `HIGH`). A finding with neither is listed, never
 * blocking. A file that is missing or cannot be read fails the gate: a broken scan is not a clean
 * one.
 *
 * Usage: `deno run --allow-read infra/scripts/osv-gate.ts <image>.json...`
 */
import { basename } from "@std/path"
import { type } from "arktype"

const Report = type({
  results: type({
    packages: type({
      package: { name: `string`, version: `string`, ecosystem: `string` },
      groups: type({ ids: `string[]`, max_severity: `string` }).array(),
      vulnerabilities: type({
        id: `string`,
        "database_specific?": { "severity?": `string` },
        "affected?": type({
          "package?": { "name?": `string`, "ecosystem?": `string` },
          "ranges?": type({ events: type({ "fixed?": `string` }).array() }).array(),
        }).array(),
      }).array(),
    }).array(),
  }).array(),
})

type Vulnerability = (typeof Report.infer)["results"][number]["packages"][number][
  "vulnerabilities"
][number]

/** Whether a vulnerability has a fixed version for this package in this ecosystem. */
function isFixable(vuln: Vulnerability, name: string, ecosystem: string): boolean {
  return (vuln.affected ?? []).some((a) =>
    a.package?.name === name && a.package?.ecosystem === ecosystem &&
    (a.ranges ?? []).some((r) => r.events.some((e) => e.fixed))
  )
}

/** Whether a score (`7.5`) or a rating (`HIGH`) is high or critical; undefined without either. */
function isHigh(score: string, rating?: string): boolean | undefined {
  if (score !== ``) return Number(score) >= 7
  if (rating) return /^(high|critical)$/i.test(rating)
  return undefined
}

/**
 * Checks each file and says why it failed. `lines` is the output to print: one line per blocking
 * finding, one per finding with no severity, and one count of the rest per image.
 */
export async function gate(paths: string[]): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = []
  let ok = paths.length > 0
  if (!ok) lines.push(`No scan file given: the scan steps wrote nothing.`)
  for (const path of paths) {
    const image = basename(path, `.json`)
    let report
    try {
      const parsed = Report(JSON.parse(await Deno.readTextFile(path)))
      if (parsed instanceof type.errors) throw new Error(parsed.summary)
      report = parsed
    } catch (error) {
      ok = false
      lines.push(`${image}: cannot read ${path}: ${(error as Error).message}`)
      continue
    }
    let others = 0
    for (
      const { package: pkg, groups, vulnerabilities } of report.results.flatMap((r) => r.packages)
    ) {
      for (const group of groups) {
        const vulns = vulnerabilities.filter((v) => group.ids.includes(v.id))
        const high = isHigh(
          group.max_severity,
          vulns.map((v) => v.database_specific?.severity).find(Boolean),
        )
        const fixable = vulns.some((v) => isFixable(v, pkg.name, pkg.ecosystem))
        const label = `${image}: ${group.ids[0]} in ${pkg.name} ${pkg.version}`
        if (high && fixable) {
          ok = false
          lines.push(
            `${label} is high or critical (${group.max_severity || `rated`}) and fixed upstream`,
          )
        } else if (high === undefined) {
          lines.push(`${label} has no severity data (not blocking)`)
        } else others++
      }
    }
    lines.push(`${image}: ${others} unfixable or lower findings, not blocking`)
  }
  // Binary packages of one source (busybox, busybox-binsh) report the same finding.
  return { ok, lines: [...new Set(lines)] }
}

if (import.meta.main) {
  const { ok, lines } = await gate(Deno.args)
  console.log(lines.join(`\n`))
  if (!ok) Deno.exit(1)
}
