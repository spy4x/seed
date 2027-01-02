import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { ApiTokenAccess } from "@domain/api-tokens"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { mintApiToken } from "@server/api-tokens/api-tokens.ts"
import type { FoundOperatorToken } from "@server/api-tokens/operator-tokens.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { createOperatorTokens } from "./operator-tokens.ts"

const KEY = `test-only-api-token-key-0123456789abcdef`
const TOKEN = {
  id: `0190f5a1-0000-7000-8000-0000000000aa`,
  createdBy: 7,
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  name: `Support agent`,
}

const live = await mintApiToken(KEY, `tpo_`)
const revoked = await mintApiToken(KEY, `tpo_`)
const unknown = await mintApiToken(KEY, `tpo_`)
const personal = await mintApiToken(KEY, `tpl_`)
const upload = await mintApiToken(KEY, `tpu_`)

/** The lookup over a fake table that holds a live and a revoked token, every call recorded. */
async function lookUp(presented: string | undefined) {
  const finds: string[] = []
  const audits: unknown[][] = []
  const touches: string[] = []
  const rows = new Map<string, FoundOperatorToken>([
    [live.hash, { token: TOKEN, refused: null }],
    [revoked.hash, { token: TOKEN, refused: `revoked` }],
  ])
  const db = {
    operatorTokens: {
      find: (hash: string) => (finds.push(hash), Promise.resolve(rows.get(hash) ?? null)),
      audit: (...args: unknown[]) => (audits.push(args.slice(0, 3)), Promise.resolve()),
      touch: (id: string) => (touches.push(id), Promise.resolve()),
    },
  } as unknown as AppDbBase
  const tokens = createOperatorTokens({
    db,
    key: KEY,
    checkPassword: () => Promise.resolve(true),
    countPasswordCheck: (_userId, check) => check(),
    mayAuditRefusal: () => Promise.resolve(true),
    logError: () => {},
  })
  const answer: { found?: FoundOperatorToken | null } = {}
  await new Hono().get(`/`, async (c) => {
    answer.found = await tokens.lookup(c, presented)
    return c.body(null, 204)
  }).request(`http://admin.example.com/`)
  return { found: answer.found, finds, audits, touches }
}

describe(`the operator token lookup`, () => {
  // One row per value that is no operator token: it is answered without reading the table.
  const NOT_OPERATOR_TOKENS: { name: string; presented: string | undefined }[] = [
    { name: `nothing`, presented: undefined },
    { name: `a personal API token`, presented: personal.secret },
    { name: `a blog upload token`, presented: upload.secret },
    { name: `a malformed operator token`, presented: `tpo_short` },
  ]
  for (const row of NOT_OPERATOR_TOKENS) {
    it(`answers null to ${row.name} without a query`, async () => {
      const { found, finds, audits } = await lookUp(row.presented)

      expect(found).toBeNull()
      expect(finds).toEqual([])
      expect(audits).toEqual([])
    })
  }

  it(`answers null to an operator token nobody has, and audits nothing`, async () => {
    const { found, finds, audits } = await lookUp(unknown.secret)

    expect(found).toBeNull()
    expect(finds).toEqual([unknown.hash])
    expect(audits).toEqual([])
  })

  it(`answers a live token with no refusal and records its use`, async () => {
    const { found, audits, touches } = await lookUp(live.secret)

    expect(found).toEqual({ token: TOKEN, refused: null })
    expect(audits).toEqual([])
    expect(touches).toEqual([TOKEN.id])
  })

  it(`answers a refused token with its reason, audits the refusal and records no use`, async () => {
    const { found, audits, touches } = await lookUp(revoked.secret)

    expect(found).toEqual({ token: TOKEN, refused: `revoked` })
    expect(audits).toEqual([[
      TOKEN.id,
      AuthAuditEventType.OPERATOR_TOKEN_REFUSED,
      `reason=revoked`,
    ]])
    expect(touches).toEqual([])
  })
})
