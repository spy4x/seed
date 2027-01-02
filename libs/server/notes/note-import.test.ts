import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import { NOTE_IMPORT_KIND, NOTE_TITLE_MAX_LENGTH } from "@domain/notes"
import { checkRows, type ImportReadContext, readRows } from "@server/imports/import-kind.ts"
import { NOTE_IMPORT_MAX_COLUMNS, NOTE_IMPORT_MAX_ROWS, noteImportKind } from "./note-import.ts"

const utf8 = (text: string) => new TextEncoder().encode(text)

/** `text` as UTF-16 little-endian with its byte-order mark, as Excel saves "Unicode text". */
function utf16le(text: string): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2)
  bytes.set([0xff, 0xfe])
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    bytes[2 + index * 2] = code & 0xff
    bytes[3 + index * 2] = code >> 8
  }
  return bytes
}

/** The notes reader needs no transaction. */
const CONTEXT: ImportReadContext = {
  tx: null as unknown as ImportReadContext[`tx`],
  importId: `0199a000-0000-7000-8000-000000000001`,
  groupId: `0199a000-0000-7000-8000-000000000002`,
  actorId: 1,
  options: null,
}

async function settings(raw: Record<string, string>) {
  return await noteImportKind.readOptions!(CONTEXT.tx, raw, { ...CONTEXT, role: GroupRole.EDITOR })
}

async function read(bytes: Uint8Array, options: unknown = null) {
  const result = await readRows(noteImportKind, bytes, { ...CONTEXT, options })
  if (!result.ok) throw new Error(`not read: ${result.error}`)
  return result.value
}

describe("the notes kind's limits", () => {
  it("takes the files the SPA's picker offers: the same id, types and size", () => {
    expect(noteImportKind.id).toBe(NOTE_IMPORT_KIND.id)
    expect(noteImportKind.accept).toEqual(NOTE_IMPORT_KIND.accept)
    expect(noteImportKind.maxBytes).toBe(NOTE_IMPORT_KIND.maxBytes)
    expect(NOTE_IMPORT_MAX_ROWS).toBe(NOTE_IMPORT_KIND.maxRows)
  })
})

describe("notes CSV settings", () => {
  const hello = new Uint8Array([207, 240, 232, 226, 229, 242])
  const encoding = `windows-1251`
  const name = utf8(`Name\nJane`)
  const titel = utf8(`Titel\nJane`)
  const cases = [
    [`keeps Name with no header`, name, { header: `false` }, null, [[`Name`], [`Jane`]]],
    [`skips Titel with a header`, titel, { header: `true` }, [`Titel`], [[`Jane`]]],
    [`guesses Name is a header`, name, {}, [`Name`], [[`Jane`]]],
    [`guesses Titel is data`, titel, {}, null, [[`Titel`], [`Jane`]]],
    [`defaults to Windows-1252`, hello, {}, null, [[`Ïðèâåò`]]],
    [`reads Windows-1251`, hello, { encoding }, null, [[`Привет`]]],
    [`prefers UTF-8`, utf8(`你好`), { encoding }, null, [[`你好`]]],
    [`prefers a byte-order mark`, utf16le(`你好`), { encoding }, null, [[`你好`]]],
  ] as const
  for (const [what, bytes, raw, columns, rows] of cases) {
    it(what, async () => {
      const options = await settings(raw)
      expect(options).toEqual(Object.keys(raw).length ? raw : null)
      expect(await read(bytes, options)).toEqual({ columns, rows, mapping: { title: 0 } })
    })
  }

  it("uses both settings on every read with the same column mapping", async () => {
    const bytes = new Uint8Array([...utf8(`Body,Name\nx,`), ...hello])
    const options = await settings({ header: `false`, encoding })
    const first = await read(bytes, options)
    expect(first).toEqual({
      columns: null,
      rows: [[`Body`, `Name`], [`x`, `Привет`]],
      mapping: { title: 0, body: 1 },
    })
    expect(await read(bytes, options)).toEqual(first)
  })

  for (const [key, value] of [[`header`, `yes`], [`encoding`, `utf-8`], [`account`, `Main`]]) {
    const raw = { [key]: value }
    it(`refuses ${JSON.stringify(raw)}`, async () => {
      await expect(settings(raw)).rejects.toMatchObject({ code: `INVALID_REQUEST` })
    })
  }
})

describe("reading a notes file", () => {
  it("reads a header, guesses each field's column from its name and keeps the rows", async () => {
    const file = await read(utf8(`Tags,Body,Title\r\nx,First body,First\r\ny,,Second\r\n`))
    expect(file.columns).toEqual([`Tags`, `Body`, `Title`])
    expect(file.mapping).toEqual({ title: 2, body: 1 })
    expect(file.rows).toEqual([[`x`, `First body`, `First`], [`y`, ``, `Second`]])
  })

  it("reads a file without a header as title then body", async () => {
    const file = await read(utf8(`Buy milk,Two litres\nCall mum,\n`))
    expect(file.columns).toBeNull()
    expect(file.mapping).toEqual({ title: 0, body: 1 })
    expect(file.rows).toHaveLength(2)
  })

  it("reads UTF-16 with its byte-order mark and a semicolon delimiter", async () => {
    const file = await read(utf16le(`title;body\r\nПривет;Ünïcödé body\r\n`))
    expect(file.rows).toEqual([[`Привет`, `Ünïcödé body`]])
  })

  it("keeps a cell that looks like a formula or HTML as the text it is", async () => {
    const file = await read(utf8(`title,body\n"=HYPERLINK(""x"")",<img src=x onerror=alert(1)>\n`))
    const { values } = checkRows(noteImportKind, file.rows, file.mapping)
    expect(values).toEqual([{ title: `=HYPERLINK("x")`, body: `<img src=x onerror=alert(1)>` }])
  })

  it("refuses a file past the row or column limit, saying which", async () => {
    const rows = await noteImportKind.read(
      utf8(`title\n${`a\n`.repeat(NOTE_IMPORT_MAX_ROWS + 1)}`),
      CONTEXT,
    )
    expect(rows).toEqual({
      ok: false,
      error: expect.stringContaining(`${NOTE_IMPORT_MAX_ROWS} rows`),
    })
    const wide = await noteImportKind.read(
      utf8(`${`a,`.repeat(NOTE_IMPORT_MAX_COLUMNS)}a\n`),
      CONTEXT,
    )
    expect(wide).toEqual({ ok: false, error: expect.stringContaining(`columns`) })
  })

  it("refuses an empty file or one with only a forced header", async () => {
    const options = await settings({ header: `true` })
    for (const text of [``, `Titel\n`]) {
      expect(await noteImportKind.read(utf8(text), { ...CONTEXT, options }))
        .toEqual({ ok: false, error: `The file has no rows to import.` })
    }
  })

  it("refuses a file with only a header, and one whose quote never closes", async () => {
    expect(await noteImportKind.read(utf8(`title,body\n`), CONTEXT))
      .toEqual({ ok: false, error: `The file has no rows to import.` })
    expect(await noteImportKind.read(utf8(`title\n"open\n`), CONTEXT))
      .toEqual({ ok: false, error: expect.stringContaining(`never closed`) })
  })

  it("refuses a binary file named as a CSV, whose NUL bytes Postgres cannot store", async () => {
    expect(await noteImportKind.read(utf8(`title,body\nA\0B,x\n`), CONTEXT))
      .toEqual({ ok: false, error: `The file is not a text file.` })
  })

  it("ignores the group and unrelated options of another kind", async () => {
    const file = utf8(`title,body\nFirst,One\n`)
    const other = { ...CONTEXT, groupId: `0199a000-0000-7000-8000-000000000003`, options: { a: 1 } }
    expect(await noteImportKind.read(file, other)).toEqual(await noteImportKind.read(file, CONTEXT))
  })
})

describe("reading a notes file sent in parts", () => {
  /** The file `chunk` bytes at a time, read as often as the kind opens it. */
  async function stream(bytes: Uint8Array, options: unknown = null, chunk = 3) {
    const answer = await noteImportKind.readStream!(async function* () {
      for (let at = 0; at < bytes.length; at += chunk) yield bytes.subarray(at, at + chunk)
    }, { ...CONTEXT, options })
    if (`needsInput` in answer) throw new Error(`asked for input`)
    const { columns, mapping } = answer
    const rows: string[][] = []
    for await (const row of answer.rows) rows.push([...row])
    return { columns, mapping, rows }
  }
  const words = (run: Promise<unknown>) => run.then(() => `read`, (error: Error) => error.message)

  it("reads what a whole file reads, with characters and quoted lines split across parts", async () => {
    const text = `title,body\r\n"Zoë 🌱, ""x""","one\ntwo"\r\nŁódź,=1+1\r\n`
    const cyrillic = Uint8Array.of(0xcf, 0xf0, 0xe8, 0x2c, 0xe2, 0x0a, 0xe5, 0x2c, 0xf2, 0x0a)
    const files: [Uint8Array, unknown][] = [
      [utf8(text), null],
      [utf8(`\uFEFF${text}`), null],
      [utf16le(text.replaceAll(`,`, `;`)), null],
      [utf8(text), { header: `false` }],
      [cyrillic, { encoding: `windows-1251` }],
      [cyrillic, null],
      [utf8(`Milk\nBread`), null],
    ]
    for (const [bytes, options] of files) {
      expect(await stream(bytes, options)).toEqual(await read(bytes, options))
    }
  })

  it("has no row limit", async () => {
    const lines = Array.from({ length: NOTE_IMPORT_MAX_ROWS + 1 }, (_, index) => `T${index}`)
    const { rows } = await stream(utf8(`title\n${lines.join(`\n`)}`), null, 4096)
    expect(rows).toHaveLength(NOTE_IMPORT_MAX_ROWS + 1)
    expect(rows.at(-1)).toEqual([`T${NOTE_IMPORT_MAX_ROWS}`])
  })

  it("refuses a file that is not text, has no rows or is malformed near its end, in words", async () => {
    const many = `title\n${`Note\n`.repeat(100)}`
    expect(await words(stream(utf8(`${many}A\0B`)))).toBe(`The file is not a text file.`)
    expect(await words(stream(Uint8Array.of(0xff, 0xfe, 0x00, 0xd8, 0x41, 0x00))))
      .toBe(`The file is not a text file.`)
    expect(await words(stream(utf8(`title,body\n`)))).toBe(`The file has no rows to import.`)
    expect(await words(stream(utf8(`${many}"open`))))
      .toBe(`A quote on line 102 is never closed.`)
  })
})

describe("checking a note row", () => {
  it("refuses a row without a title and one whose title is too long, in words", () => {
    const { result } = checkRows(noteImportKind, [[``, `body`], [
      `x`.repeat(NOTE_TITLE_MAX_LENGTH + 1),
    ]], {
      title: 0,
      body: 1,
    })
    expect(result.withErrors).toBe(2)
    expect(result.rows.map((row) => row.row)).toEqual([1, 2])
    expect(result.rows.every((row) => row.errors.length === 1)).toBe(true)
  })

  it("lets only an editor or above import notes", () => {
    expect(noteImportKind.canCreate(GroupRole.VIEWER)).toBe(false)
    expect(noteImportKind.canCreate(GroupRole.EDITOR)).toBe(true)
  })
})
