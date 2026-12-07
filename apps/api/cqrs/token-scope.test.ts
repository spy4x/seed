import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ApiTokenError } from "@domain/api-tokens"
import {
  assertTokenMayDispatch,
  type MessageConstructor,
  tokenMessagesOf,
  TokenNeed,
} from "./token-scope.ts"

const GROUP = `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003`

class SharedCommand {
  constructor(public data: { groupId: string }) {}
}

function resource(need: TokenNeed): { messages: ReadonlyMap<MessageConstructor, TokenNeed> } {
  return { messages: new Map<MessageConstructor, TokenNeed>([[SharedCommand, need]]) }
}

describe(`tokenMessagesOf`, () => {
  for (
    const [order, needs] of [
      [`read first`, [TokenNeed.READ, TokenNeed.WRITE]],
      [`write first`, [TokenNeed.WRITE, TokenNeed.READ]],
    ] as const
  ) {
    it(`gives a message two resources name the stricter need, so a read-only token is refused (${order})`, () => {
      const messages = tokenMessagesOf(needs.map(resource))
      expect(messages.get(SharedCommand)).toBe(TokenNeed.WRITE)
      const send = (canWrite: boolean) =>
        assertTokenMayDispatch(
          new SharedCommand({ groupId: GROUP }),
          { tokenId: `token-1`, groupId: GROUP, canWrite },
          messages,
        )
      const error = (() => {
        try {
          send(false)
        } catch (error) {
          return error
        }
      })()
      expect(error).toBeInstanceOf(ApiTokenError)
      expect((error as ApiTokenError).code).toBe(`TOKEN_SCOPE`)
      send(true)
    })
  }
})
