import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupImportError } from "@domain/groups"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type postgres from "postgres"
import { tagPortable } from "./tag-portable.ts"

function fakeSql(error: unknown): postgres.TransactionSql {
  const fn = (...args: unknown[]) => {
    if (Array.isArray(args[0]) && "raw" in args[0]) {
      return Promise.reject(error)
    }
    return args[0]
  }
  return fn as unknown as postgres.TransactionSql
}

const context = {
  groupId: uuidV7(),
  actorId: 1,
  changeSequence: "1",
  newIdOf: () => undefined,
}

const entry = {
  id: uuidV7(),
  name: "Cafe",
  color: "#1d4ed8",
  createdAt: new Date("2026-10-01T09:00:00.000Z"),
  updatedAt: new Date("2026-10-01T09:00:00.000Z"),
}

describe("tagPortable.write", () => {
  it("turns a Postgres lower(name) unique violation into GroupImportError (422)", async () => {
    const sql = fakeSql({ code: "23505", constraint_name: "idx_tags_group_name" })
    try {
      await tagPortable.write(sql, [entry], context)
      throw new Error("Expected GroupImportError")
    } catch (error) {
      expect(error).toBeInstanceOf(GroupImportError)
      expect((error as GroupImportError).problems).toEqual([{
        kind: "invalid",
        where: "Tags",
        problem: "another tag in the file is called this",
        place: { part: "tags" },
        issue: { code: "duplicateTagName" },
      }])
    }
  })

  it("rethrows a unique violation on another constraint unchanged", async () => {
    const dbError = Object.assign(new Error("pk conflict"), {
      code: "23505",
      constraint_name: "tags_pkey",
    })
    await expect(tagPortable.write(fakeSql(dbError), [entry], context)).rejects.toBe(dbError)
  })

  it("rethrows other database errors unchanged", async () => {
    const dbError = Object.assign(new Error("timeout"), { code: "57014" })
    await expect(tagPortable.write(fakeSql(dbError), [entry], context)).rejects.toBe(dbError)
  })
})
