import type postgres from "postgres"

/** A statement as the client sent it, from `postgres`'s `debug` callback. */
export interface Statement {
  query: string
  parameters: unknown[]
}

interface PlanNode {
  "Node Type": string
  "Relation Name"?: string
  "Index Name"?: string
  "Index Cond"?: string
  Plans?: PlanNode[]
}

/**
 * How Postgres reads `relation` to answer `statement`: each scan's index, or its node type without
 * one, with " by `column`" when the index condition names it. Small tables make the planner prefer
 * a sequential scan, so those are priced out: this shows what the indexes can answer.
 */
export async function scansOf(
  sql: postgres.Sql,
  statement: Statement,
  relation: string,
  column: string,
): Promise<string[]> {
  const [row] = await sql.begin(async (tx) => {
    await tx`SET LOCAL enable_seqscan = off`
    await tx`SET LOCAL enable_bitmapscan = off`
    return await tx.unsafe(
      `EXPLAIN (FORMAT JSON) ${statement.query}`,
      statement.parameters as postgres.ParameterOrJSON<never>[],
    )
  })
  const [{ Plan }] = Object.values(row)[0] as { Plan: PlanNode }[]
  const scans: string[] = []
  const walk = (node: PlanNode) => {
    if (node["Relation Name"] === relation) {
      const by = node["Index Cond"]?.includes(column) ? ` by ${column}` : ""
      scans.push(`${node["Index Name"] ?? node["Node Type"]}${by}`)
    }
    node.Plans?.forEach(walk)
  }
  walk(Plan)
  return scans
}
