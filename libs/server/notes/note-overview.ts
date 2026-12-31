import type postgres from "postgres"
import type { DateRange } from "@spy4x/time/date"
import { NoteError, type NoteOverviewRepository } from "@domain/notes"

/**
 * The note widgets' numbers in Postgres. The counts go through the partial `group_id` indexes: of
 * the live notes, only those created around the range have their rows read, and older ones are
 * counted from `created_at` in the index; the deleted notes, which are purged in time, are all
 * read. The days are cut at midnight in the person's zone. A purged note (deleted
 * long enough ago for `purgeDeletedNotes`) is gone from the past days too: the table keeps no
 * other trace of it.
 */
export class PostgresNoteOverview implements NoteOverviewRepository {
  constructor(private readonly sql: postgres.Sql | postgres.TransactionSql) {}

  /**
   * Runs one statement. A zone the runtime's `Intl` knows and Postgres refuses (`22023`, "time zone
   * … not recognized") is the same validation error as an unknown zone.
   */
  private async run<T>(statement: PromiseLike<T>): Promise<T> {
    try {
      return await statement
    } catch (error) {
      if (
        error instanceof Error && (error as { code?: string }).code === "22023" &&
        error.message.includes("time zone")
      ) {
        throw new NoteError("INVALID_REQUEST", "The time zone is unknown", {
          timeZone: { code: "timeZone" },
        })
      }
      throw error
    }
  }

  /**
   * The instants the range's notes were created between, a day wider on each side. It only narrows
   * what the index reads: the days themselves are cut by `::date`, because a midnight can come
   * twice in a zone and `AT TIME ZONE` picks one of the two.
   */
  private around(range: DateRange, timeZone: string) {
    return {
      since: this.sql`(${range.from}::date - 1)::timestamp AT TIME ZONE ${timeZone}`,
      until: this.sql`(${range.to}::date + 2)::timestamp AT TIME ZONE ${timeZone}`,
    }
  }

  /**
   * Every note adds one on the day it was created and takes one away on the day it was deleted;
   * a day's total is the sum of every change up to that day.
   */
  async dailyTotals(groupId: string, range: DateRange, timeZone: string): Promise<number[]> {
    const { since, until } = this.around(range, timeZone)
    const rows = await this.run(this.sql<{ total: number }[]>`
      WITH changes AS (
        SELECT (created_at AT TIME ZONE ${timeZone})::date AS day, 1 AS delta
          FROM notes WHERE group_id = ${groupId} AND deleted_at IS NULL
            AND created_at >= ${since} AND created_at < ${until}
        UNION ALL
        SELECT (created_at AT TIME ZONE ${timeZone})::date, 1
          FROM notes WHERE group_id = ${groupId} AND deleted_at IS NOT NULL
        UNION ALL
        SELECT (deleted_at AT TIME ZONE ${timeZone})::date, -1
          FROM notes WHERE group_id = ${groupId} AND deleted_at IS NOT NULL
      ),
      days AS (
        SELECT day::date AS day
          FROM generate_series(${range.from}::date, ${range.to}::date, interval '1 day') AS day
      ),
      per_day AS (
        SELECT day, sum(delta) AS delta FROM changes WHERE day >= ${range.from}::date GROUP BY day
      )
      SELECT (
        (SELECT count(*) FROM notes
          WHERE group_id = ${groupId} AND deleted_at IS NULL AND created_at < ${since})
        + (SELECT coalesce(sum(delta), 0) FROM changes WHERE day < ${range.from}::date)
        + sum(coalesce(per_day.delta, 0)) OVER (ORDER BY days.day)
      )::int AS total
      FROM days LEFT JOIN per_day USING (day)
      ORDER BY days.day
    `)
    return rows.map((row) => row.total)
  }

  async added(groupId: string, range: DateRange, timeZone: string): Promise<number> {
    const { since, until } = this.around(range, timeZone)
    // A live and a deleted half: each partial index serves only a query that says which it wants.
    const [row] = await this.run(this.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM (
        SELECT created_at FROM notes WHERE group_id = ${groupId} AND deleted_at IS NULL
          AND created_at >= ${since} AND created_at < ${until}
        UNION ALL
        SELECT created_at FROM notes WHERE group_id = ${groupId} AND deleted_at IS NOT NULL
      ) AS added
      WHERE (created_at AT TIME ZONE ${timeZone})::date BETWEEN ${range.from}::date
        AND ${range.to}::date
    `)
    return row.count
  }

  async startDay(groupId: string, timeZone: string): Promise<string | null> {
    const [row] = await this.run(this.sql<{ day: string }[]>`
      SELECT to_char((created_at AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS day
      FROM groups WHERE id = ${groupId}
    `)
    return row?.day ?? null
  }
}
