/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { NoteError } from "@domain/notes"
import { PostgresNoteOverview } from "@server/notes/note-overview.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { scansOf } from "./query-plan.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * The note widgets' numbers against Postgres, built from `schema.sql`. Notes are written through
 * the repository, then their creation and deletion times are set, so each day's total is known.
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when
 * they are missing.
 */

Deno.test("the note widgets' numbers against Postgres", async (t) => {
  await withSchema(async (sql, _queries, sent) => {
    const notes = new PostgresNoteRepository(sql)
    const overview = new PostgresNoteOverview(sql)
    /** A note of `groupId` created at `createdAt`, and deleted at `deletedAt` when given. */
    const note = async (groupId: string, by: number, createdAt: string, deletedAt?: string) => {
      const { note } = await notes.create({ groupId, id: uuidV7(), title: "N", body: "" }, by, null)
      await sql`
        UPDATE notes SET created_at = ${createdAt}, deleted_at = ${deletedAt ?? null}
        WHERE id = ${note.id}
      `
    }
    const range = { from: "2026-10-10", to: "2026-10-13" }

    await t.step(
      "a day's total counts the notes created by its end and not yet deleted",
      async () => {
        const { groupId, owner } = await team(sql)
        await note(groupId, owner, "2026-10-01T09:00:00Z")
        await note(groupId, owner, "2026-10-11T09:00:00Z")
        await note(groupId, owner, "2026-10-11T10:00:00Z", "2026-10-13T08:00:00Z")
        await note(groupId, owner, "2026-10-20T10:00:00Z")

        expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([1, 3, 3, 2])
      },
    )

    await t.step("never counts a note of another group", async () => {
      const { groupId, owner } = await team(sql)
      const other = await team(sql)
      await note(groupId, owner, "2026-10-11T09:00:00Z")
      await note(other.groupId, other.owner, "2026-10-01T09:00:00Z")
      await note(other.groupId, other.owner, "2026-10-11T09:00:00Z")

      expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([0, 1, 1, 1])
      expect(await overview.added(groupId, range, "UTC")).toBe(1)
      expect(await overview.added(other.groupId, range, "UTC")).toBe(1)
    })

    await t.step("cuts the days at midnight in the zone asked for", async () => {
      const { groupId, owner } = await team(sql)
      // 23:30 UTC on the 10th is 01:30 on the 11th in Berlin.
      await note(groupId, owner, "2026-10-10T23:30:00Z")

      expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([1, 1, 1, 1])
      expect(await overview.dailyTotals(groupId, range, "Europe/Berlin")).toEqual([0, 1, 1, 1])
      expect(await overview.added(groupId, { from: "2026-10-11", to: "2026-10-11" }, "UTC"))
        .toBe(0)
      expect(
        await overview.added(groupId, { from: "2026-10-11", to: "2026-10-11" }, "Europe/Berlin"),
      ).toBe(1)
    })

    await t.step("counts a deleted note among the notes added in its range", async () => {
      const { groupId, owner } = await team(sql)
      await note(groupId, owner, "2026-10-12T09:00:00Z", "2026-10-12T10:00:00Z")
      await note(groupId, owner, "2026-10-09T09:00:00Z")

      expect(await overview.added(groupId, range, "UTC")).toBe(1)
    })

    await t.step("counts a note around the range once, on its own day", async () => {
      const { groupId, owner } = await team(sql)
      await note(groupId, owner, "2026-10-01T12:00:00Z")
      await note(groupId, owner, "2026-10-09T12:00:00Z")
      await note(groupId, owner, "2026-10-12T12:00:00Z")
      await note(groupId, owner, "2026-10-14T12:00:00Z")

      expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([2, 2, 3, 3])
      expect(await overview.added(groupId, range, "UTC")).toBe(1)
    })

    await t.step("takes a deleted note off the totals from the day it was deleted", async () => {
      const { groupId, owner } = await team(sql)
      await note(groupId, owner, "2026-10-01T09:00:00Z", "2026-10-05T09:00:00Z")
      await note(groupId, owner, "2026-10-02T09:00:00Z", "2026-10-11T09:00:00Z")
      await note(groupId, owner, "2026-10-02T09:00:00Z", "2026-10-20T09:00:00Z")

      expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([2, 1, 1, 1])
      expect(await overview.added(groupId, range, "UTC")).toBe(0)
    })

    await t.step("keeps a day whole far east, far west and at a repeated midnight", async () => {
      /** The notes added on `day` and its total, for a group with notes made at `createdAt`. */
      const oneDay = async (timeZone: string, day: string, createdAt: string[]) => {
        const { groupId, owner } = await team(sql)
        for (const at of createdAt) await note(groupId, owner, at)
        const only = { from: day, to: day }
        return [
          await overview.added(groupId, only, timeZone),
          ...await overview.dailyTotals(groupId, only, timeZone),
        ]
      }
      // The 11th is 10:00Z on the 10th to 10:00Z on the 11th at +14.
      expect(
        await oneDay("Pacific/Kiritimati", "2026-10-11", [
          "2026-10-10T09:59:00Z",
          "2026-10-10T10:00:00Z",
          "2026-10-11T10:00:00Z",
        ]),
      ).toEqual([1, 2])
      // And 11:00Z on the 11th to 11:00Z on the 12th at -11.
      expect(
        await oneDay("Pacific/Pago_Pago", "2026-10-11", [
          "2026-10-11T10:59:00Z",
          "2026-10-12T10:59:00Z",
          "2026-10-12T11:00:00Z",
        ]),
      ).toEqual([1, 2])
      // Havana's clocks go from 01:00 back to 00:00 on November 1st, so that midnight comes at
      // 04:00Z and again at 05:00Z; 04:30Z is already the 1st.
      const havana = ["2015-11-01T03:59:00Z", "2015-11-01T04:30:00Z"]
      expect(await oneDay("America/Havana", "2015-11-01", havana)).toEqual([1, 2])
      expect(await oneDay("America/Havana", "2015-10-31", havana)).toEqual([1, 1])
    })

    await t.step("reads only the range's live notes and the deleted ones", async () => {
      const { groupId, owner } = await team(sql)
      await note(groupId, owner, "2026-10-11T09:00:00Z")
      await note(groupId, owner, "2026-10-11T09:00:00Z", "2026-10-12T09:00:00Z")
      // Many notes on either side of the range, so the planner knows that a date narrows them.
      await sql`
        INSERT INTO notes (id, group_id, title, body, change_sequence, created_at)
        SELECT uuidv7(), ${groupId}, 'N', '', 1,
          timestamptz '2026-10-11' + (n - 1000.5) * interval '1 day'
        FROM generate_series(1, 2000) AS n
      `
      await sql`ANALYZE notes`
      const scans = async (read: () => Promise<unknown>) => {
        sent.length = 0
        await read()
        expect(sent.length).toBe(1)
        return new Set(await scansOf(sql, sent[0], "notes", "created_at"))
      }
      const bounded = new Set([
        "idx_notes_group_created_active by created_at",
        "idx_notes_group_updated_id_deleted",
      ])

      expect(await scans(() => overview.dailyTotals(groupId, range, "UTC"))).toEqual(bounded)
      expect(await scans(() => overview.added(groupId, range, "UTC"))).toEqual(bounded)
    })

    await t.step("answers zeros for a group with no notes, one per day", async () => {
      const { groupId } = await team(sql)

      expect(await overview.dailyTotals(groupId, range, "UTC")).toEqual([0, 0, 0, 0])
      expect(await overview.added(groupId, range, "UTC")).toBe(0)
    })

    await t.step("refuses a zone Postgres does not know as the unknown-zone error", async () => {
      const { groupId, owner } = await team(sql)
      // A group with no notes may never reach the zone, so the group needs one.
      await note(groupId, owner, "2026-10-11T09:00:00Z", "2026-10-12T09:00:00Z")
      const refused = {
        name: "NoteError",
        code: "INVALID_REQUEST",
        message: "The time zone is unknown",
        fields: { timeZone: { code: "timeZone" } },
      }

      for (
        const read of [
          () => overview.dailyTotals(groupId, range, "Not/AZone"),
          () => overview.added(groupId, range, "Not/AZone"),
          () => overview.startDay(groupId, "Not/AZone"),
        ]
      ) {
        const error = await read().then(() => null, (error) => error)
        expect(error).toBeInstanceOf(NoteError)
        expect(error).toMatchObject(refused)
      }
    })

    await t.step("lets any other database error through unchanged", async () => {
      const error = await overview.added("not-a-uuid", range, "UTC").then(() => null, (e) => e)
      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(NoteError)
      expect(error.code).toBe("22P02")
    })

    await t.step("names the day the group was created on, or null for no group", async () => {
      const { groupId } = await team(sql)
      await sql`UPDATE groups SET created_at = '2026-10-10T23:30:00Z' WHERE id = ${groupId}`

      expect(await overview.startDay(groupId, "UTC")).toBe("2026-10-10")
      expect(await overview.startDay(groupId, "Europe/Berlin")).toBe("2026-10-11")
      expect(await overview.startDay(uuidV7(), "UTC")).toBeNull()
    })
  })
})
