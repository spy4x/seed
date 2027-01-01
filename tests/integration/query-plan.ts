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
 * The scans Postgres picks for `statement` with every scan type allowed and the page cost
 * production sets (infra/compose): each node that reads a table or an index, as its type and the
 * index's name. The tables need enough rows and a `VACUUM ANALYZE` for the choice to mean anything.
 */
export async function chosenScans(sql: postgres.Sql, statement: Statement): Promise<string[]> {
  const [row] = await sql.begin(async (tx) => {
    await tx`SET LOCAL random_page_cost = 1.1`
    return await tx.unsafe(
      `EXPLAIN (FORMAT JSON) ${statement.query}`,
      statement.parameters as postgres.ParameterOrJSON<never>[],
    )
  })
  const [{ Plan }] = Object.values(row)[0] as { Plan: PlanNode }[]
  const scans: string[] = []
  const walk = (node: PlanNode) => {
    if (node["Relation Name"] || node["Index Name"]) {
      scans.push(`${node["Node Type"]} ${node["Index Name"] ?? node["Relation Name"]}`)
    }
    node.Plans?.forEach(walk)
  }
  walk(Plan)
  return scans
}

/**
 * A queue with a long history, enough for the planner to choose as it would in production: 100 000
 * finished job rows (1 in 100 of a repeating kind, 1 in 1000 given up) and 200 waiting ones.
 */
export async function fillJobHistory(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // The throwaway server commits without flushing, and VACUUM cannot mark unflushed rows
    // all-visible, which would rule out an index-only scan.
    await tx`SET LOCAL synchronous_commit = on`
    await tx`
      INSERT INTO outbox_events (
        id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at,
        processed_at, last_error_code, created_at
      )
      SELECT uuidv7(),
        CASE WHEN i % 100 = 0 THEN 'outbox.cleanup' ELSE 'mail.x' || (i % 30) END,
        'job', uuidv7(), 1, now() - i * interval '1 second', now() - i * interval '1 second',
        CASE WHEN i % 1000 = 0 THEN 'Boom' END, now() - i * interval '1 second'
      FROM generate_series(1, 100000) i
    `
    await tx`
      INSERT INTO outbox_events (
        id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at
      )
      SELECT uuidv7(), 'mail.x' || (i % 30), 'job', uuidv7(), 1,
        now() + (i - 100) * interval '1 minute'
      FROM generate_series(1, 200) i
    `
  })
  await sql`VACUUM ANALYZE outbox_events`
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
