import type postgres from "postgres"

/**
 * A sample query: how many days ago it was searched, then its sessions, the sessions that found
 * nothing, and the picks at positions 1, 2, 3 and 4 or more (`picked` is their sum).
 */
type Sample = readonly [
  query: string,
  daysAgo: number,
  sessions: number,
  empty: number,
  picks: readonly [number, number, number, number],
]

/** Top queries, two that find nothing (`dark mode`, `export pdf`) and picks across positions. */
const SAMPLES: readonly Sample[] = [
  [`invoice`, 0, 9, 0, [5, 2, 1, 0]],
  [`invoice`, 1, 12, 0, [7, 2, 1, 1]],
  [`invoice`, 3, 8, 0, [4, 2, 0, 1]],
  [`new group`, 0, 6, 0, [4, 1, 0, 0]],
  [`new group`, 2, 7, 0, [3, 2, 1, 0]],
  [`shopping list`, 1, 5, 0, [2, 1, 1, 1]],
  [`shopping list`, 4, 4, 0, [1, 1, 0, 1]],
  [`password`, 0, 4, 0, [1, 1, 1, 0]],
  [`password`, 5, 3, 0, [2, 0, 0, 0]],
  [`dark mode`, 0, 5, 5, [0, 0, 0, 0]],
  [`dark mode`, 2, 4, 4, [0, 0, 0, 0]],
  [`export pdf`, 1, 3, 3, [0, 0, 0, 0]],
  [`export pdf`, 6, 2, 2, [0, 0, 0, 0]],
  [`billing`, 3, 3, 0, [0, 1, 1, 1]],
  [`invite`, 4, 2, 0, [1, 0, 0, 0]],
]

/**
 * Writes the sample search counts of the last week, so the admin's Search page has top queries,
 * two that found nothing and picks across positions. Days are the database's, as the purge's. The
 * wipe empties the table, so the seed runs on an empty one.
 */
export async function seedSearchCounts(sql: postgres.Sql): Promise<void> {
  for (const [query, daysAgo, sessions, empty, picks] of SAMPLES) {
    const [first, second, third, fourthPlus] = picks
    await sql`
      INSERT INTO search_counts
        (day, query, sessions, empty, picked, picked_1, picked_2, picked_3, picked_4_plus)
      VALUES
        (current_date - ${daysAgo}::int, ${query}, ${sessions}, ${empty},
         ${first + second + third + fourthPlus}, ${first}, ${second}, ${third}, ${fourthPlus})
      ON CONFLICT (day, query) DO NOTHING`
  }
}
