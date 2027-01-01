import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { IMPORT_CHECK_ROWS_MAX, IMPORT_REVIEW_ROWS_MAX } from "@domain/imports"
import { noteImportKind } from "@server/notes/note-import.ts"
import type { ImportRow } from "./import-kind.ts"
import {
  checkRowStream,
  IMPORT_BATCH_CHARACTERS,
  IMPORT_BATCH_ROWS,
  rowBatches,
} from "./import-stream.ts"

async function* each(rows: Iterable<ImportRow>): AsyncGenerator<ImportRow> {
  yield* rows
}

async function batches(rows: ImportRow[]): Promise<ImportRow[][]> {
  const all: ImportRow[][] = []
  for await (const batch of rowBatches(each(rows))) all.push(batch)
  return all
}
const sizes = async (rows: ImportRow[]) => (await batches(rows)).map((batch) => batch.length)

describe("the batches of a streamed file", () => {
  it("end at the row cap and keep the last, shorter one", async () => {
    const rows = Array.from({ length: IMPORT_BATCH_ROWS * 2 + 1 }, (_, index) => [String(index)])
    expect(await sizes(rows)).toEqual([IMPORT_BATCH_ROWS, IMPORT_BATCH_ROWS, 1])
    expect((await batches(rows)).flat()).toEqual(rows)
  })

  it("end before the text cap, and hold a longer row alone", async () => {
    const half = [`x`.repeat(IMPORT_BATCH_CHARACTERS / 2)]
    const over = [`x`.repeat(IMPORT_BATCH_CHARACTERS + 1)]
    expect(await sizes([half, half, [`a`], over, [`b`]])).toEqual([2, 1, 1, 1])
  })

  it("have none for a file without rows", async () => {
    expect(await sizes([])).toEqual([])
  })
})

describe("checking a streamed file", () => {
  const mapping = { title: 0 }

  it("numbers refused and valid rows across batches and caps what it answers", async () => {
    const rows = Array.from(
      { length: IMPORT_REVIEW_ROWS_MAX + 2_000 },
      (_, index) => [index === 0 || index >= 6_800 ? `` : `T${index}`],
    )
    const { shown, result } = await checkRowStream(noteImportKind, each(rows), mapping, null)
    expect(result).toMatchObject({ rowCount: 7_000, valid: 6_799, withErrors: 201 })
    expect(result.rows).toHaveLength(IMPORT_CHECK_ROWS_MAX)
    expect(result.rows.slice(0, 2).map(({ row }) => row)).toEqual([1, 6_801])
    expect(shown).toHaveLength(IMPORT_REVIEW_ROWS_MAX)
    expect(shown[1_500]).toMatchObject({ row: 1_502, cells: [`T1501`] })
  })

  it("keeps fewer rows for the review when their text is long, and none without a review", async () => {
    const long = `x`.repeat(IMPORT_BATCH_CHARACTERS / 4)
    const rows = Array.from({ length: 10 }, (_, index) => [`T${index}`, long])
    const kept = await checkRowStream(noteImportKind, each(rows), mapping, null)
    expect(kept.shown).toHaveLength(4)
    expect(kept.result.valid).toBe(10)
    const plain = { ...noteImportKind, review: undefined }
    expect((await checkRowStream(plain, each(rows), mapping, null)).shown).toEqual([])
  })
})
