import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserRole } from "@domain/identity"
import {
  OPERATOR_TOKEN_PREFIX,
  OperatorTokenError,
  operatorTokenRoleAllowed,
  parseOperatorTokenCreate,
} from "./+lib.ts"

const CREATE = {
  name: ` Support agent `,
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  expiresInDays: 30,
  password: `secret-password`,
}

/** The code `parse` throws, or `ok`. */
function outcome(parse: () => unknown): string {
  try {
    parse()
    return `ok`
  } catch (error) {
    if (error instanceof OperatorTokenError) return error.code
    throw error
  }
}

describe(`parseOperatorTokenCreate`, () => {
  it(`trims the name and keeps the role, the access and the lifetime`, () => {
    expect(parseOperatorTokenCreate(CREATE)).toEqual({ ...CREATE, name: `Support agent` })
  })

  // One row per body: what it holds, and what the parse answers.
  const ROWS: { name: string; body: unknown; expected: string }[] = [
    { name: `a supervisor's write token`, body: { ...CREATE, role: 3, access: 2 }, expected: `ok` },
    { name: `an administrator's token`, body: { ...CREATE, role: UserRole.ADMIN }, expected: `ok` },
    { name: `a name of 60 characters`, body: { ...CREATE, name: `é`.repeat(60) }, expected: `ok` },
    { name: `a lifetime of a year`, body: { ...CREATE, expiresInDays: 365 }, expected: `ok` },
    {
      name: `the viewer role`,
      body: { ...CREATE, role: UserRole.VIEWER },
      expected: `INVALID_REQUEST`,
    },
    { name: `a role no one has`, body: { ...CREATE, role: 5 }, expected: `INVALID_REQUEST` },
    { name: `an unknown access`, body: { ...CREATE, access: 3 }, expected: `INVALID_REQUEST` },
    { name: `an empty name`, body: { ...CREATE, name: `   ` }, expected: `INVALID_REQUEST` },
    {
      name: `a name of 61 characters`,
      body: { ...CREATE, name: `a`.repeat(61) },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a line break in the name`,
      body: { ...CREATE, name: `a\nb` },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a lifetime not offered`,
      body: { ...CREATE, expiresInDays: 7 },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `no lifetime (every token expires)`,
      body: { ...CREATE, expiresInDays: null },
      expected: `INVALID_REQUEST`,
    },
    { name: `no password`, body: { ...CREATE, password: undefined }, expected: `INVALID_REQUEST` },
    {
      name: `a password over 50 characters`,
      body: { ...CREATE, password: `p`.repeat(51) },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a field it does not know`,
      body: { ...CREATE, extra: 1 },
      expected: `INVALID_REQUEST`,
    },
  ]
  for (const row of ROWS) {
    it(`answers ${row.expected} to ${row.name}`, () => {
      expect(outcome(() => parseOperatorTokenCreate(row.body))).toBe(row.expected)
    })
  }
})

describe(`operatorTokenRoleAllowed`, () => {
  // One row per maker role and token role: whether the maker may hold a token of that role.
  const ROWS: [maker: UserRole, token: UserRole, allowed: boolean][] = [
    [UserRole.OPERATOR, UserRole.OPERATOR, true],
    [UserRole.OPERATOR, UserRole.SUPERVISOR, false],
    [UserRole.SUPERVISOR, UserRole.OPERATOR, true],
    [UserRole.ADMIN, UserRole.ADMIN, true],
    [UserRole.VIEWER, UserRole.VIEWER, false],
    [UserRole.VIEWER, UserRole.OPERATOR, false],
  ]
  for (const [maker, token, allowed] of ROWS) {
    it(`answers ${allowed} for a maker of role ${maker} and a token of role ${token}`, () => {
      expect(operatorTokenRoleAllowed(maker, token)).toBe(allowed)
    })
  }
})

it(`starts an operator token with its own prefix, neither a personal nor an upload token's`, () => {
  expect(OPERATOR_TOKEN_PREFIX).toBe(`tpo_`)
})
