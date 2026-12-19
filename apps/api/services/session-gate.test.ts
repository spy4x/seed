import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { ApiTokenError } from "@domain/api-tokens"
import { type Actor, UserMFAStatus } from "@domain/identity"
import { NoteCreateCommand, NoteListQuery } from "@domain/notes"
import { NOTES_ON } from "@server/notes/setup.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { fillTokenMessages, sessionGate } from "./session-gate.ts"

const GROUP = `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111004`

class UnlistedQuery {
  constructor(public data: { actor: Actor; groupId: string }) {}
}

function tokenActor(canWrite: boolean): Actor {
  return {
    userId: 1,
    userMfa: UserMFAStatus.NOT_CONFIGURED,
    sessionSecondFactor: SecondFactorStatus.Completed,
    token: { tokenId: `token-1`, groupId: GROUP, canWrite },
  }
}

/** Sends `message` through the app's gate: `served`, or the refusal's code. */
async function send(message: { data: unknown }): Promise<string> {
  try {
    await sessionGate(message as never, () => Promise.resolve(`handled`))
    return `served`
  } catch (error) {
    if (error instanceof ApiTokenError) return error.code
    throw error
  }
}

const list = (canWrite: boolean) =>
  new NoteListQuery({ actor: tokenActor(canWrite), groupId: GROUP } as never)
const create = (canWrite: boolean) =>
  new NoteCreateCommand({ actor: tokenActor(canWrite), groupId: GROUP } as never)

// The steps share the module's one map, so they run in order: before the fill, the fill, after it.
describe(`the app's session gate`, () => {
  it(`refuses a token every message before the token API's resources fill it`, async () => {
    expect(await send(list(true))).toBe(`TOKEN_SCOPE`)
  })

  it(`lets a token send what the filled resources name, at their need, and nothing else`, async () => {
    fillTokenMessages(
      createTokenApiResources({
        notes: NOTES_ON,
        filesOn: true,
        noteListCursor: {
          encode: () => Promise.resolve(`cursor`),
          decode: () => Promise.reject(new Error(`no cursor`)),
        },
        activityCursor: {
          encode: () => Promise.resolve(`cursor`),
          decode: () => Promise.reject(new Error(`no cursor`)),
        },
        exportByUser: (_c, next) => next(),
      }),
    )
    expect(await send(list(false))).toBe(`served`)
    expect(await send(create(false))).toBe(`TOKEN_SCOPE`)
    expect(await send(create(true))).toBe(`served`)
    expect(await send(new UnlistedQuery({ actor: tokenActor(true), groupId: GROUP }))).toBe(
      `TOKEN_SCOPE`,
    )
  })

  it(`throws on a second fill, so a startup that fills it twice fails loudly`, () => {
    expect(() => fillTokenMessages([])).toThrow(`already filled`)
  })
})
