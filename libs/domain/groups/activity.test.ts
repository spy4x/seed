/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { assertCanViewActivity, type GroupError, GroupRole } from "./+lib.ts"

function codeOf(role: GroupRole | null): string | undefined {
  try {
    assertCanViewActivity(role)
  } catch (error) {
    return (error as GroupError).code
  }
}

Deno.test("activity: only an admin or the owner may read the log", () => {
  expect(codeOf(GroupRole.OWNER)).toBeUndefined()
  expect(codeOf(GroupRole.ADMIN)).toBeUndefined()
  expect(codeOf(GroupRole.EDITOR)).toBe("ROLE_INSUFFICIENT")
  expect(codeOf(GroupRole.VIEWER)).toBe("ROLE_INSUFFICIENT")
  expect(codeOf(null)).toBe("GROUP_NOT_FOUND")
})
