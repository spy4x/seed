/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { validate } from "@spy4x/validation"
import {
  userBaseSchema,
  UserMFAStatus,
  userMFAStatusValues,
  UserRole,
  userRoleNamed,
  userRoleValues,
} from "@domain/identity"

Deno.test("userBaseSchema: refuses a role's name and keeps a role's number", () => {
  for (const role of ["ADMIN", "VIEWER", "administrator"]) {
    const result = validate(userBaseSchema, { role })
    expect(Object.keys(result.error?.errors ?? {})).toEqual(["role"])
  }
  const result = validate(userBaseSchema, { role: UserRole.ADMIN })
  expect(result.error).toBeNull()
  expect(result.data?.role).toBe(UserRole.ADMIN)
})

Deno.test("userRoleValues holds every role's number and no name", () => {
  expect(userRoleValues).toEqual([
    UserRole.VIEWER,
    UserRole.OPERATOR,
    UserRole.SUPERVISOR,
    UserRole.ADMIN,
  ])
  expect(userRoleNamed("Administrator")).toBe(UserRole.ADMIN)
  expect(userRoleNamed("ADMIN")).toBeNull()
})

Deno.test("userBaseSchema: refuses an MFA status's name and keeps its number", () => {
  expect(userMFAStatusValues).toEqual([
    UserMFAStatus.NOT_CONFIGURED,
    UserMFAStatus.CONFIGURATION_NOT_FINISHED,
    UserMFAStatus.CONFIGURED,
  ])
  const refused = validate(userBaseSchema, { mfa: "CONFIGURED" })
  expect(Object.keys(refused.error?.errors ?? {})).toEqual(["mfa"])
  const kept = validate(userBaseSchema, { mfa: UserMFAStatus.CONFIGURED })
  expect(kept.error).toBeNull()
  expect(kept.data?.mfa).toBe(UserMFAStatus.CONFIGURED)
})
