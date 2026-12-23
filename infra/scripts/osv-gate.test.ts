/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { join } from "@std/path"
import { gate } from "./osv-gate.ts"

interface Vuln {
  id: string
  severity: string
  fixed?: string
  dbSeverity?: string
}

/** One package with one group per vulnerability, in osv-scanner's JSON shape. */
function report(vulns: Vuln[]): string {
  const ecosystem = `Alpine:v3.20`
  return JSON.stringify({
    results: vulns.length === 0 ? [] : [{
      source: { path: `/lib/apk/db/installed`, type: `os` },
      packages: [{
        package: { name: `musl`, os_package_name: `musl`, version: `1.0`, ecosystem },
        groups: vulns.map((v) => ({ ids: [v.id], aliases: [v.id], max_severity: v.severity })),
        vulnerabilities: vulns.map((v) => ({
          id: v.id,
          database_specific: v.dbSeverity ? { severity: v.dbSeverity } : {},
          affected: [{
            package: { ecosystem, name: `musl` },
            ranges: [{
              type: `ECOSYSTEM`,
              events: [{ introduced: `0` }, ...(v.fixed ? [{ fixed: v.fixed }] : [])],
            }],
          }],
        })),
      }],
    }],
  })
}

async function run(files: Record<string, string>) {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-osv-gate-` })
  try {
    const paths = []
    for (const [name, text] of Object.entries(files)) {
      await Deno.writeTextFile(join(dir, name), text)
      paths.push(join(dir, name))
    }
    return await gate(paths)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test("fails on a fixable critical vulnerability", async () => {
  const result = await run({
    "base.json": report([{ id: `CVE-1`, severity: `9.8`, fixed: `2.0` }]),
  })
  expect(result.ok).toBe(false)
  expect(result.lines.join(`\n`)).toContain(`base`)
  expect(result.lines.join(`\n`)).toContain(`CVE-1`)
})

Deno.test("fails on a fixable high vulnerability, at exactly 7.0", async () => {
  const result = await run({
    "base.json": report([{ id: `CVE-2`, severity: `7.0`, fixed: `2.0` }]),
  })
  expect(result.ok).toBe(false)
})

Deno.test("passes on a high vulnerability that has no fix, and counts it", async () => {
  const result = await run({ "base.json": report([{ id: `CVE-3`, severity: `8.1` }]) })
  expect(result.ok).toBe(true)
  expect(result.lines.join(`\n`)).toContain(`1 `)
})

Deno.test("passes on a fixable medium vulnerability", async () => {
  const result = await run({
    "base.json": report([{ id: `CVE-4`, severity: `6.9`, fixed: `2.0` }]),
  })
  expect(result.ok).toBe(true)
})

Deno.test("passes on a vulnerability with no severity data, and lists it", async () => {
  const result = await run({ "base.json": report([{ id: `CVE-5`, severity: ``, fixed: `2.0` }]) })
  expect(result.ok).toBe(true)
  expect(result.lines.join(`\n`)).toContain(`CVE-5`)
})

Deno.test("falls back to the database's own rating when there is no score", async () => {
  const high = await run({
    "base.json": report([{ id: `GHSA-1`, severity: ``, fixed: `2.0`, dbSeverity: `HIGH` }]),
  })
  expect(high.ok).toBe(false)
  const low = await run({
    "base.json": report([{ id: `GHSA-2`, severity: ``, fixed: `2.0`, dbSeverity: `LOW` }]),
  })
  expect(low.ok).toBe(true)
})

Deno.test("passes on an empty result", async () => {
  const result = await run({ "base.json": report([]) })
  expect(result.ok).toBe(true)
})

Deno.test("fails on a file that is not JSON", async () => {
  const result = await run({ "base.json": `not json` })
  expect(result.ok).toBe(false)
  expect(result.lines.join(`\n`)).toContain(`base.json`)
})

Deno.test("fails on JSON that has no results list", async () => {
  const result = await run({ "base.json": `{}` })
  expect(result.ok).toBe(false)
})

Deno.test("fails on a file that is missing", async () => {
  const result = await gate([`/nonexistent/osv-gate/api-node.json`])
  expect(result.ok).toBe(false)
  expect(result.lines.join(`\n`)).toContain(`api-node.json`)
})

Deno.test("fails when no file is given", async () => {
  expect((await gate([])).ok).toBe(false)
})

Deno.test("with several images, one bad one fails and is named", async () => {
  const result = await run({
    "good.json": report([]),
    "bad.json": report([{ id: `CVE-9`, severity: `9.0`, fixed: `2.0` }]),
  })
  expect(result.ok).toBe(false)
  const text = result.lines.join(`\n`)
  expect(text).toContain(`bad: CVE-9`)
  expect(text).not.toContain(`good: CVE`)
})
