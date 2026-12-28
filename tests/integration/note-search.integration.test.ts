/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { NOTE_SEARCH_LIMIT, type NoteError } from "@domain/notes"
import { SEARCH_CANDIDATES, SEARCH_TIMEOUT_MS } from "@server/notes/note-search.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { team, withSchema } from "./group-team.ts"

/**
 * The note search against Postgres, built from `schema.sql` (the schema-snapshot test holds it
 * equal to the migrations). What it proves is who sees what: the membership is part of the search
 * query, so these steps search as people in, out of and removed from a group. Needs `DB_HOST`,
 * `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are
 * missing.
 */

Deno.test("the note search against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const notes = new PostgresNoteRepository(sql)
    const titles = async (userId: number, text: string) =>
      (await notes.searchForMember(userId, text, NOTE_SEARCH_LIMIT)).map((hit) => hit.title)
    const write = async (groupId: string, by: number, title: string, body = "") =>
      (await notes.create({ groupId, id: uuidV7(), title, body }, by, null)).note

    await t.step("a member finds a note by a word of its title or the start of one", async () => {
      const { groupId, owner, viewer } = await team(sql)
      await write(groupId, owner, "Quarterly roadmap")

      expect(await titles(viewer, "roadmap")).toEqual(["Quarterly roadmap"])
      expect(await titles(viewer, "quar road")).toEqual(["Quarterly roadmap"])
      expect(await titles(viewer, "roadmaps")).toEqual([])
    })

    await t.step("a person never finds a note of a group they are not in", async () => {
      const { groupId, owner, stranger } = await team(sql)
      await write(groupId, owner, "Payroll secrets", "salaries for the team")

      expect(await titles(stranger, "payroll")).toEqual([])
      expect(await titles(stranger, "salaries")).toEqual([])
    })

    await t.step(
      "a removed member finds nothing of the group from the moment they leave",
      async () => {
        const { repository, groupId, owner, editor } = await team(sql)
        await write(groupId, owner, "Hiring plan")
        expect(await titles(editor, "hiring")).toEqual(["Hiring plan"])

        await repository.removeMember(groupId, editor, owner)

        expect(await titles(editor, "hiring")).toEqual([])
      },
    )

    await t.step("no one finds a note of a deleted group", async () => {
      const { groupId, owner } = await team(sql)
      await write(groupId, owner, "Archive index")
      await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`

      expect(await titles(owner, "archive")).toEqual([])
    })

    await t.step("a person whose account is deleted finds nothing", async () => {
      const { groupId, owner, viewer } = await team(sql)
      await write(groupId, owner, "Office keys")
      expect(await titles(viewer, "keys")).toEqual(["Office keys"])

      // The row stays while the deletion waits; only `deleted_at` says the account is gone.
      await sql`UPDATE users SET deleted_at = now() WHERE id = ${viewer}`

      expect(await titles(viewer, "keys")).toEqual([])
    })

    await t.step("a deleted note is not found, and found again once restored", async () => {
      const { groupId, owner } = await team(sql)
      const note = await write(groupId, owner, "Vendor contract")
      await notes.delete({ groupId, id: note.id, expectedVersion: 1 }, owner)

      expect(await titles(owner, "vendor")).toEqual([])

      await notes.restore({ groupId, id: note.id }, owner, null)
      expect(await titles(owner, "vendor")).toEqual(["Vendor contract"])
    })

    await t.step("an edited note is found by its new words only", async () => {
      const { groupId, owner } = await team(sql)
      const note = await write(groupId, owner, "Draft", "lighthouse")
      await notes.update(
        { groupId, id: note.id, title: "Draft", body: "harbour", expectedVersion: 1 },
        owner,
      )

      expect(await titles(owner, "lighthouse")).toEqual([])
      expect(await titles(owner, "harbour")).toEqual(["Draft"])
    })

    await t.step("a title match ranks above a body match", async () => {
      const { groupId, owner } = await team(sql)
      // The body match is the newer note, so only the rank can put the title match first.
      await write(groupId, owner, "Budget", "")
      await write(groupId, owner, "Notes", "the budget is due")

      expect(await titles(owner, "budget")).toEqual(["Budget", "Notes"])
    })

    await t.step("a search answers at most the limit", async () => {
      const { groupId, owner } = await team(sql)
      for (let i = 0; i < NOTE_SEARCH_LIMIT + 3; i++) await write(groupId, owner, `Invoice ${i}`)

      expect((await titles(owner, "invoice")).length).toBe(NOTE_SEARCH_LIMIT)
    })

    await t.step("the snippet is plain text around the match, cut with an ellipsis", async () => {
      const { groupId, owner } = await team(sql)
      const words = Array.from({ length: 40 }, (_, i) => `word${i}`)
      words[25] = "zeppelin"
      await write(groupId, owner, "Long one", words.join(" "))

      const [hit] = await notes.searchForMember(owner, "zeppelin", NOTE_SEARCH_LIMIT)

      expect(hit.snippet.startsWith("…")).toBe(true)
      expect(hit.snippet.endsWith("…")).toBe(true)
      expect(hit.snippet).toContain("word24 zeppelin word26")
      expect(hit.snippet).not.toContain("<b>")
      expect(hit.snippet).not.toContain("word0 ")
    })

    await t.step(
      "a snippet that holds the whole body keeps its punctuation and no ellipsis",
      async () => {
        const { groupId, owner } = await team(sql)
        await write(groupId, owner, "Plan", "(Draft) Budget for the roadmap items.")

        const [hit] = await notes.searchForMember(owner, "roadmap", NOTE_SEARCH_LIMIT)

        expect(hit.snippet).toBe("(Draft) Budget for the roadmap items.")
      },
    )

    await t.step(
      "a snippet of a whole body that starts with a path has no ellipsis",
      async () => {
        const { groupId, owner } = await team(sql)
        await write(groupId, owner, "Paths", "/usr/bin holds the tools of /opt/")

        const [hit] = await notes.searchForMember(owner, "tools", NOTE_SEARCH_LIMIT)

        expect(hit.snippet).toBe("/usr/bin holds the tools of /opt/")
      },
    )

    await t.step(
      "a note found by its title shows its short body whole, a path's punctuation included",
      async () => {
        const { groupId, owner } = await team(sql)
        // With no match in the body, the snippet is the body's start with its punctuation kept.
        await write(groupId, owner, "Paths", "/usr/bin holds the tools.")

        const [hit] = await notes.searchForMember(owner, "paths", NOTE_SEARCH_LIMIT)

        expect(hit.snippet).toBe("/usr/bin holds the tools.")
      },
    )

    await t.step(
      "a search limited to one group finds only that group's notes, and none of a stranger's",
      async () => {
        const { groupId, owner, stranger } = await team(sql)
        const groupOf = async (userId: number, except = uuidV7()) =>
          (await sql<{ groupId: string }[]>`
            SELECT group_id FROM group_members WHERE user_id = ${userId} AND group_id <> ${except}
          `)[0].groupId
        const homeId = await groupOf(owner, groupId)
        const strangersId = await groupOf(stranger)
        await write(groupId, owner, "Team kayak")
        await write(homeId, owner, "Home kayak")
        await write(strangersId, stranger, "Stranger kayak")
        const titlesIn = async (group: string) =>
          (await notes.searchForMember(owner, "kayak", NOTE_SEARCH_LIMIT, group))
            .map((hit) => hit.title)

        expect((await titles(owner, "kayak")).sort()).toEqual(["Home kayak", "Team kayak"])
        expect(await titlesIn(groupId)).toEqual(["Team kayak"])
        expect(await titlesIn(homeId)).toEqual(["Home kayak"])
        expect(await titlesIn(strangersId)).toEqual([])
      },
    )

    /**
     * `count` live notes of `groupId` whose body holds "kayak", numbered from 1, note 1 the newest
     * (one second apart, ending now); with `oldestTitle` the oldest one has "Kayak" as its title,
     * so its rank is the highest.
     */
    const fill = (groupId: string, count: number, oldestTitle: boolean) =>
      sql`
        INSERT INTO notes (id, group_id, title, body, change_sequence, updated_at)
        SELECT uuidv7(), ${groupId}::uuid,
          CASE WHEN ${oldestTitle} AND i = ${count} THEN 'Kayak' ELSE 'Note ' || i END,
          'kayak', i, now() - i * interval '1 second'
        FROM generate_series(1, ${count}::int) AS i
      `

    await t.step("matches that tie in rank come newest first", async () => {
      const { groupId, owner } = await team(sql)
      await fill(groupId, 3, false)

      expect(await titles(owner, "kayak")).toEqual(["Note 1", "Note 2", "Note 3"])
    })

    await t.step("with exactly as many matches as candidates, the best rank is first", async () => {
      const { groupId, owner } = await team(sql)
      await fill(groupId, SEARCH_CANDIDATES, true)

      const found = await titles(owner, "kayak")

      expect(found[0]).toBe("Kayak")
      expect(found.length).toBe(NOTE_SEARCH_LIMIT)
    })

    await t.step(
      "past the candidates, the oldest match is not ranked, even with the best rank",
      async () => {
        const { groupId, owner } = await team(sql)
        await fill(groupId, SEARCH_CANDIDATES + 1, true)

        const found = await titles(owner, "kayak")

        expect(found).not.toContain("Kayak")
        expect(found).toEqual(
          Array.from({ length: NOTE_SEARCH_LIMIT }, (_, i) => `Note ${i + 1}`),
        )
      },
    )

    await t.step("without a group, the candidates are the newest across the groups", async () => {
      const { groupId, owner } = await team(sql)
      const [{ groupId: homeId }] = await sql<{ groupId: string }[]>`
        SELECT group_id FROM group_members WHERE user_id = ${owner} AND group_id <> ${groupId}
      `
      // The team's notes fill the candidates; the home group's one note is older than all of them.
      await fill(groupId, SEARCH_CANDIDATES, false)
      await write(homeId, owner, "Kayak")
      await sql`UPDATE notes SET updated_at = now() - interval '1 day' WHERE group_id = ${homeId}`

      const all = await titles(owner, "kayak")
      const home = (await notes.searchForMember(owner, "kayak", NOTE_SEARCH_LIMIT, homeId))
        .map((hit) => hit.title)

      expect(all).not.toContain("Kayak")
      expect(home).toEqual(["Kayak"])
    })

    await t.step("a note with more matches ranks above a newer one with fewer", async () => {
      const { groupId, owner } = await team(sql)
      await write(groupId, owner, "Many", "kayak trip, kayak shed, kayak paint")
      await write(groupId, owner, "One", "a kayak trip with friends")

      expect(await titles(owner, "kayak")).toEqual(["Many", "One"])
      expect(await titles(owner, "kayak trip")).toEqual(["Many", "One"])
    })

    await t.step("a title that holds every word ranks above a body that does", async () => {
      const { groupId, owner } = await team(sql)
      await write(groupId, owner, "Kayak trip", "")
      await write(groupId, owner, "Notes", "the kayak trip is due")

      expect(await titles(owner, "kayak trip")).toEqual(["Kayak trip", "Notes"])
    })

    await t.step("a note needs every word of the search, wherever each one is", async () => {
      const { groupId, owner } = await team(sql)
      await write(groupId, owner, "Kayak", "a trip")
      await write(groupId, owner, "Kayak", "a shed")

      expect((await notes.searchForMember(owner, "kayak trip", NOTE_SEARCH_LIMIT)).length).toBe(1)
    })

    await t.step("a body in any script gives a snippet around its match", async () => {
      const { groupId, owner } = await team(sql)
      const snippetOf = async (body: string, text: string) => {
        await write(groupId, owner, "Scripts", body)
        return (await notes.searchForMember(owner, text, NOTE_SEARCH_LIMIT))[0]?.snippet
      }

      expect(await snippetOf("ประชุม งบประมาณ วันจันทร์", "งบ")).toBe("ประชุม งบประมาณ วันจันทร์")
      expect(await snippetOf("会议记录 预算 星期一", "预算")).toBe("会议记录 预算 星期一")
      expect(await snippetOf("Le résumé du café", "CAFÉ")).toBe("Le résumé du café")
    })

    /** Runs a search and checks that it ended within the time a search may take. */
    const quickly = async (userId: number, text: string) => {
      const started = performance.now()
      const hits = await notes.searchForMember(userId, text, NOTE_SEARCH_LIMIT)
      expect(performance.now() - started).toBeLessThan(SEARCH_TIMEOUT_MS)
      return hits
    }

    /** `count` notes of `groupId` whose body is `words`, repeated up to a body's full length. */
    const repeat = (groupId: string, count: number, words: string) =>
      sql`
        INSERT INTO notes (id, group_id, title, body, change_sequence)
        SELECT uuidv7(), ${groupId}::uuid, 'Note ' || i,
          left(repeat(${`${words} `}, 5000), 10000), i
        FROM generate_series(1, ${count}::int) AS i
      `

    await t.step("notes of one repeated letter are found quickly by one word", async () => {
      const { groupId, owner } = await team(sql)
      await repeat(groupId, NOTE_SEARCH_LIMIT, "a")

      const hits = await quickly(owner, "a")

      expect(hits.length).toBe(NOTE_SEARCH_LIMIT)
      expect(hits[0].snippet).toBe("a a a a a a a a a a a a a a…")
    })

    await t.step("notes of one repeated letter are found quickly by eight words", async () => {
      const { groupId, owner } = await team(sql)
      await repeat(groupId, NOTE_SEARCH_LIMIT, "a")

      expect((await quickly(owner, "a a a a a a a a")).length).toBe(NOTE_SEARCH_LIMIT)
    })

    await t.step("many long notes of eight repeated words are found quickly", async () => {
      const { groupId, owner } = await team(sql)
      const words = "ab cd ef gh ij kl mn op"
      await repeat(groupId, SEARCH_CANDIDATES, words)

      expect((await quickly(owner, words)).length).toBe(NOTE_SEARCH_LIMIT)
    })

    await t.step(
      "a search the database cannot finish in time is refused as too slow, without its text",
      async () => {
        const { owner } = await team(sql)
        const release = Promise.withResolvers<void>()
        const locked = Promise.withResolvers<void>()
        // The search waits for this lock, so only its time limit can end it before the release.
        const lock = sql.begin(async (tx) => {
          await tx`LOCK TABLE notes`
          locked.resolve()
          await release.promise
        })
        const timer = setTimeout(release.resolve, SEARCH_TIMEOUT_MS * 3)
        try {
          await locked.promise
          const failure = await notes.searchForMember(owner, "harpsichord", NOTE_SEARCH_LIMIT)
            .then(() => null, (error: NoteError) => error)

          expect(failure?.code).toBe("SEARCH_TOO_SLOW")
          expect(Deno.inspect(failure)).not.toContain("harpsichord")
        } finally {
          clearTimeout(timer)
          release.resolve()
          await lock
        }
      },
    )

    await t.step("the time limit ends with the search", async () => {
      const { owner } = await team(sql)
      await titles(owner, "kayak")

      // As many at once as the pool has connections, so the one the search used answers too.
      const limits = await Promise.all(
        Array.from({ length: 10 }, () => sql`SHOW statement_timeout`),
      )
      expect(new Set(limits.map(([row]) => row.statementTimeout))).toEqual(new Set(["0"]))
    })
  })
})
