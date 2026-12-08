import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { err, type Result } from "@spy4x/platform/universal/result"
import { GroupRole } from "@domain/groups"
import type { Actor } from "@domain/identity"
import {
  ImportCheckQuery,
  ImportCommitCommand,
  ImportStatus,
  type ImportSummary,
} from "@domain/imports"
import { type ImportRead, type ImportReadContext, readRows } from "@server/imports/import-kind.ts"
import { noteImportKind } from "@server/notes/note-import.ts"
import {
  createImportCheckHandler,
  createImportCommitHandler,
  IMPORT_READS_MAX,
  type ImportHandlerDependencies,
  importReadLimit,
} from "./handlers.ts"

const GROUP_ID = uuidV7()
const STARTER = 7
const FILE = new TextEncoder().encode(`title,body\nFirst,One\n`)
const READ_CONTEXT = { tx: null, options: null } as unknown as ImportReadContext
const ACTOR = { userId: STARTER } as Actor
const MAPPING = { title: 0, body: 1 }

/** An import of {@link FILE} by {@link STARTER}, read and not saved unless `status` says else. */
function stored(status = ImportStatus.READY): ImportSummary {
  const at = new Date(`2026-11-01T09:00:00Z`)
  return {
    id: uuidV7(),
    groupId: GROUP_ID,
    kind: `notes`,
    status,
    userId: STARTER,
    fileName: `notes.csv`,
    fileSize: FILE.byteLength,
    fields: [...noteImportKind.fields],
    preview: { columns: [`title`, `body`], sample: [], mapping: MAPPING },
    rowCount: 1,
    savedCount: null,
    errorCount: null,
    skippedCount: null,
    options: null,
    input: null,
    failure: null,
    createdAt: at,
    readAt: at,
    failedAt: null,
    commitRequestedAt: null,
    committedAt: null,
    undoneAt: null,
  }
}

/**
 * The check and save handlers over stored imports whose file reads stay pending until the test
 * settles them: `reads` holds one entry per `imports.read` call, in order.
 */
function setup(role = GroupRole.EDITOR) {
  const imports = new Map<string, ImportSummary>()
  const reads: { id: string; settle: PromiseWithResolvers<Result<ImportRead, string>> }[] = []
  const readLimit = importReadLimit()
  const dependencies = {
    roleOf: () => Promise.resolve(role),
    kinds: [noteImportKind],
    readLimit,
    imports: {
      get: (_groupId: string, id: string) => Promise.resolve(imports.get(id) ?? null),
      read: (_kind: unknown, found: ImportSummary) => {
        const settle = Promise.withResolvers<Result<ImportRead, string>>()
        reads.push({ id: found.id, settle })
        return settle.promise
      },
      review: (_kind: unknown, values: readonly unknown[]) =>
        Promise.resolve(values.map(() => ({ skip: null, suggestions: {} }))),
      requestCommit: (_groupId: string, id: string) =>
        Promise.resolve({ ...imports.get(id)!, status: ImportStatus.COMMITTING }),
    },
  } as unknown as ImportHandlerDependencies
  const check = createImportCheckHandler(dependencies)
  const commit = createImportCommitHandler(dependencies)
  return {
    readLimit,
    reads,
    add(status = ImportStatus.READY) {
      const found = stored(status)
      imports.set(found.id, found)
      return found.id
    },
    check: (importId: string) =>
      check(new ImportCheckQuery({ actor: ACTOR, groupId: GROUP_ID, importId, mapping: MAPPING })),
    commit: (importId: string) =>
      commit(
        new ImportCommitCommand({ actor: ACTOR, groupId: GROUP_ID, importId, mapping: MAPPING }),
      ),
    /** Answers the oldest pending read with the file's rows. */
    async finish(index = 0) {
      reads[index].settle.resolve(await readRows(noteImportKind, FILE, READ_CONTEXT))
    },
  }
}

/** Lets the handlers run up to their pending reads. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("the read limit of import checks and saves", () => {
  it("refuses a second check of an import while the first one's read is pending", async () => {
    const t = setup()
    const id = t.add()
    const first = t.check(id)
    await settled()
    const second = t.check(id)
    await settled()
    expect(t.reads).toHaveLength(1)
    await expect(second).rejects.toMatchObject({ code: `IMPORT_BUSY` })
    await t.finish()
    await first
  })

  it("runs a second check once the first one has answered", async () => {
    const t = setup()
    const id = t.add()
    const first = t.check(id)
    await settled()
    await t.finish()
    await first
    const second = t.check(id)
    await settled()
    await t.finish(1)
    expect((await second).valid).toBe(1)
  })

  it("frees the slot when a check's read throws or refuses the file", async () => {
    const t = setup()
    const id = t.add()
    const thrown = t.check(id)
    await settled()
    t.reads[0].settle.reject(new Error(`storage is down`))
    await expect(thrown).rejects.toThrow(`storage is down`)
    const refused = t.check(id)
    await settled()
    t.reads[1].settle.resolve(err(`The file is not CSV`))
    await expect(refused).rejects.toMatchObject({ code: `IMPORT_REFUSED` })
    expect(t.readLimit.size).toBe(0)
    const next = t.check(id)
    await settled()
    expect(t.reads).toHaveLength(3)
    await t.finish(2)
    await next
  })

  it("refuses a check of one more import while IMPORT_READS_MAX others are being read", async () => {
    const t = setup()
    const pending = Array.from({ length: IMPORT_READS_MAX }, () => t.check(t.add()))
    await settled()
    const extra = t.check(t.add())
    await settled()
    expect(t.reads).toHaveLength(IMPORT_READS_MAX)
    await expect(extra).rejects.toMatchObject({ code: `IMPORT_BUSY` })
    for (let i = 0; i < IMPORT_READS_MAX; i++) await t.finish(i)
    await Promise.all(pending)
  })

  it("lets a save read an import whose check is still running", async () => {
    const t = setup()
    const id = t.add()
    const check = t.check(id)
    await settled()
    const save = t.commit(id)
    await settled()
    expect(t.reads.map((read) => read.id)).toEqual([id, id])
    await t.finish(1)
    expect((await save).status).toBe(ImportStatus.COMMITTING)
    await t.finish(0)
    await check
  })

  it("refuses a second save of an import while the first one's read is pending", async () => {
    const t = setup()
    const id = t.add()
    const first = t.commit(id)
    await settled()
    const second = t.commit(id)
    await settled()
    expect(t.reads).toHaveLength(1)
    await expect(second).rejects.toMatchObject({ code: `IMPORT_BUSY` })
    await t.finish()
    await first
  })

  it("asks for no slot to save an import that is not read, since it reads no file", async () => {
    const t = setup()
    const id = t.add(ImportStatus.FAILED)
    t.readLimit.tryEnter(`commit:${id}`)
    expect((await t.commit(id)).status).toBe(ImportStatus.COMMITTING)
    expect(t.reads).toHaveLength(0)
  })

  it("asks for no slot before refusing a check for its role, its status or a missing import", async () => {
    // Every slot is taken, so a check that asked for one would answer IMPORT_BUSY instead.
    const full = (t: ReturnType<typeof setup>) => {
      for (let i = 0; i < IMPORT_READS_MAX; i++) t.readLimit.tryEnter(`other:${i}`)
      return t
    }
    const viewer = full(setup(GroupRole.VIEWER))
    await expect(viewer.check(viewer.add())).rejects.toMatchObject({ code: `ROLE_INSUFFICIENT` })
    const t = full(setup())
    await expect(t.check(t.add(ImportStatus.FAILED))).rejects.toMatchObject({
      code: `VERSION_CONFLICT`,
    })
    await expect(t.check(uuidV7())).rejects.toMatchObject({ code: `ITEM_NOT_FOUND` })
    expect([viewer.reads.length, t.reads.length]).toEqual([0, 0])
  })
})
