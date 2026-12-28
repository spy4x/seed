import type postgres from "postgres"
import { NoteError, type NoteSearchHit, trimNoteSnippet } from "@domain/notes"

/** The most words of a search that reach the query; the rest are dropped. */
const MAX_WORDS = 8

/**
 * How many of the newest matching notes a search ranks. A common word matches a third of a large
 * group, and ranking every match took over half a second at a million notes; the newest few
 * thousand cost the same at any size, because each group's newest matches are read in the order of
 * its notes list and the read stops at the limit. So a note older than all of them is never found by a word
 * that many newer notes hold.
 */
export const SEARCH_CANDIDATES = 2000

/**
 * How long Postgres may work on one search before it gives up. The slowest search measured takes a
 * small part of it; the limit keeps a search nobody measured from holding its connection.
 */
export const SEARCH_TIMEOUT_MS = 3000

/** Postgres' code for a statement that its time limit ended. */
const QUERY_CANCELED = "57014"

/** How many words a snippet holds, and how many of them at most come before the match. */
const SNIPPET_WORDS = 14
const WORDS_BEFORE = 6
/** How many words of the body's start a note shows when only its title matched. */
const WORDS_WITHOUT_MATCH = 6
/** How far before the match a snippet may start, so that long words cannot push the match out. */
const LENGTH_BEFORE = 60

/**
 * The words of a search, each the start of a word to find, lower-cased: at most {@link MAX_WORDS}.
 * Only letters and digits pass, so nothing a person types can add an operator to the query. A
 * repeated word is dropped, and so is one that another word starts with: a note with "planning"
 * always has "plan" too.
 */
export function searchWords(text: string): string[] {
  const words = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])]
  return words
    .filter((word) => !words.some((other) => other !== word && other.startsWith(word)))
    .slice(0, MAX_WORDS)
}

/**
 * The part of `body` a hit shows: a few words around the first word that starts with one of
 * `words` ({@link searchWords}), or the body's start when none does. It is cut at whitespace, so a
 * link, a time or an accented letter stays whole. The body is read once, so the time grows only
 * with its length.
 */
export function noteSnippet(body: string, words: string[]): string {
  const text = body.trim()
  // The words hold only letters and digits, so none can change the pattern.
  const match = text.search(new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])(?:${words.join("|")})`, "iu"))
  const start = Math.max(match, 0)
  const before = text.slice(Math.max(start - LENGTH_BEFORE, 0), start).split(/\s+/)
  // The first piece may be the end of a longer word. The last is what touches the match, as "(".
  if (start > LENGTH_BEFORE) before.shift()
  const startsBody = start <= LENGTH_BEFORE && before.length <= WORDS_BEFORE + 1
  const lead = before.slice(-WORDS_BEFORE - 1)
  const count = match === -1 ? WORDS_WITHOUT_MATCH : SNIPPET_WORDS - Math.max(lead.length - 1, 0)
  const after = text.slice(start).split(/\s+/, count + 1)
  return trimNoteSnippet(
    lead.join(" ") + after.slice(0, count).join(" "),
    startsBody,
    after.length <= count,
  )
}

/** A row of the search query: the hit with its whole body, which the snippet is cut from. */
interface SearchRow extends Omit<NoteSearchHit, "snippet"> {
  body: string
}

/**
 * The live notes matching `text` in the groups `userId` is an active member of: the best of the
 * newest {@link SEARCH_CANDIDATES} matches, best first. The membership join, the live-group and
 * live-user checks and the deleted-note check are in the same statement as the match and the
 * candidate limit, so a note of another group can never be counted, ranked or returned. Only the
 * returned rows' bodies are read. With `groupId` the membership join keeps that one group, so a
 * group the user is not in still gives nothing.
 *
 * A note must hold every word, but it is ranked by the same words joined with OR: `ts_rank` then
 * reads each word's places once, where AND makes it compare the places of every pair of words.
 *
 * The search runs in a transaction of its own, because the time limit is set for that transaction
 * alone: PgBouncer hands the connection to someone else after it.
 *
 * A search past the time limit fails with `SEARCH_TOO_SLOW`. Any other failure is rethrown without
 * the database's error, which can carry the query's parameters, the searched text among them:
 * whatever logs it must not log what a person searched for.
 */
export async function searchNotesForMember(
  sql: postgres.Sql,
  userId: number,
  text: string,
  limit: number,
  groupId?: string,
): Promise<NoteSearchHit[]> {
  const words = searchWords(text)
  if (words.length === 0) return []
  const prefixes = words.map((word) => `${word}:*`)
  let rows: SearchRow[]
  try {
    rows = await sql.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL statement_timeout = ${SEARCH_TIMEOUT_MS}`)
      return await tx<SearchRow[]>`
        SELECT
          candidates.id,
          candidates.group_id,
          candidates.title,
          candidates.updated_at,
          candidates.body
        FROM (
          SELECT newest.*
          FROM to_tsquery('simple', ${prefixes.join(" & ")}) AS search(query)
          INNER JOIN group_members ON group_members.user_id = ${userId}
            ${groupId === undefined ? tx`` : tx`AND group_members.group_id = ${groupId}`}
          INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
          INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
          CROSS JOIN LATERAL (
            SELECT
              notes.id,
              notes.group_id,
              notes.title,
              notes.body,
              notes.updated_at,
              notes.search_vector
            FROM notes
            WHERE notes.group_id = group_members.group_id AND notes.deleted_at IS NULL
              AND notes.search_vector @@ search.query
            ORDER BY notes.updated_at DESC, notes.id
            LIMIT ${SEARCH_CANDIDATES}
          ) AS newest
          ORDER BY newest.updated_at DESC, newest.id
          LIMIT ${SEARCH_CANDIDATES}
        ) AS candidates
        ORDER BY
          ts_rank(candidates.search_vector, to_tsquery('simple', ${prefixes.join(" | ")})) DESC,
          candidates.updated_at DESC,
          candidates.id
        LIMIT ${limit}
      `
    })
  } catch (error) {
    if ((error as { code?: string }).code === QUERY_CANCELED) {
      throw new NoteError(
        "SEARCH_TOO_SLOW",
        "The search took too long. Try fewer or different words",
      )
    }
    throw new Error("The note search failed")
  }
  return rows.map(({ body, ...hit }) => ({ ...hit, snippet: noteSnippet(body, words) }))
}
