import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { type Command, CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { AccessError, type Actor, UserMFAStatus } from "@domain/identity"
import { ApiTokenError } from "@domain/api-tokens"
import { AttachmentListQuery } from "@domain/attachments"
import { NoteListQuery, NoteLocateQuery, NoteMoveCommand } from "@domain/notes"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { ATTACHMENT_TOKEN_MESSAGES } from "../features/attachments/token-resource.ts"
import { NOTE_TOKEN_MESSAGES } from "../features/notes/token-resource.ts"
import { TAG_TOKEN_MESSAGES } from "../features/tags/token-resource.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { assertSecondFactorSatisfied, createSessionGate, refuseViewOnly } from "./session-gate.ts"
import { tokenMessagesOf, TokenNeed } from "./token-scope.ts"

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    userId: 1,
    userMfa: UserMFAStatus.NOT_CONFIGURED,
    sessionSecondFactor: SecondFactorStatus.NotRequired,
    ...overrides,
  }
}

class GuardedCommand implements Command<{ actor: Actor }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor }) {}
}

class SignInCommand implements Command<{ username: string }, string> {
  readonly __resultType?: string
  constructor(public data: { username: string }) {}
}

/** A user-facing command whose author forgot to pass an actor. */
class MiswiredCommand implements Command<{ note: string }, string> {
  readonly __resultType?: string
  constructor(public data: { note: string }) {}
}

function busWith(exempt: Parameters<typeof createSessionGate>[0]) {
  const handled: string[] = []
  const commandBus = new CommandBus()
  commandBus.use(createSessionGate(exempt))
  commandBus.register(GuardedCommand, () => {
    handled.push("GuardedCommand")
    return Promise.resolve("handled")
  })
  commandBus.register(SignInCommand, () => {
    handled.push("SignInCommand")
    return Promise.resolve("handled")
  })
  commandBus.register(MiswiredCommand, () => {
    handled.push("MiswiredCommand")
    return Promise.resolve("handled")
  })
  return { commandBus, handled }
}

describe("createSessionGate", () => {
  it("lets a guarded message through when its session is satisfied", async () => {
    const { commandBus, handled } = busWith([])
    expect(await commandBus.execute(new GuardedCommand({ actor: actor() }))).toBe("handled")
    expect(handled).toEqual(["GuardedCommand"])
  })

  it("rejects a guarded message whose session has not completed MFA", async () => {
    const { commandBus, handled } = busWith([])
    const command = new GuardedCommand({
      actor: actor({
        userMfa: UserMFAStatus.CONFIGURED,
        sessionSecondFactor: SecondFactorStatus.Pending,
      }),
    })

    await expect(commandBus.execute(command)).rejects.toThrow(AccessError)
    expect(handled).toEqual([])
  })

  it("runs an explicitly anonymous message that has no actor", async () => {
    const { commandBus, handled } = busWith([SignInCommand])
    expect(await commandBus.execute(new SignInCommand({ username: "ada" }))).toBe("handled")
    expect(handled).toEqual(["SignInCommand"])
  })

  it("rejects an unlisted message that carries no actor, rather than waving it through", async () => {
    const { commandBus, handled } = busWith([SignInCommand])

    await expect(commandBus.execute(new MiswiredCommand({ note: "oops" })))
      .rejects.toThrow("not registered as anonymous")
    // Deny by default: forgetting to guard must fail loudly, not silently pass.
    expect(handled).toEqual([])
  })

  it("names the offending message so the wiring bug is findable", async () => {
    const { commandBus } = busWith([])
    await expect(commandBus.execute(new MiswiredCommand({ note: "oops" })))
      .rejects.toThrow("MiswiredCommand")
  })

  it("exempting one message does not exempt the others", async () => {
    const { commandBus, handled } = busWith([SignInCommand])
    await commandBus.execute(new SignInCommand({ username: "ada" }))
    await expect(commandBus.execute(new MiswiredCommand({ note: "oops" }))).rejects.toThrow(
      AccessError,
    )
    expect(handled).toEqual(["SignInCommand"])
  })
})

class ReadGroupQuery implements Command<{ actor: Actor; groupId: string }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor; groupId: string }) {}
}

class WriteGroupCommand implements Command<{ actor: Actor; groupId: string }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor; groupId: string }) {}
}

class UnlistedGroupCommand implements Command<{ actor: Actor; groupId: string }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor; groupId: string }) {}
}

const TOKEN_GROUP = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const OTHER_GROUP = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"

function tokenActor(canWrite: boolean): Actor {
  return actor({
    sessionSecondFactor: SecondFactorStatus.Completed,
    token: { tokenId: "token-1", groupId: TOKEN_GROUP, canWrite },
  })
}

function tokenBus() {
  const handled: string[] = []
  const commandBus = new CommandBus()
  commandBus.use(
    createSessionGate(
      [],
      new Map([[ReadGroupQuery, TokenNeed.READ], [WriteGroupCommand, TokenNeed.WRITE]]),
    ),
  )
  for (const message of [ReadGroupQuery, WriteGroupCommand, UnlistedGroupCommand]) {
    commandBus.register(message, () => {
      handled.push(message.name)
      return Promise.resolve("handled")
    })
  }
  return { commandBus, handled }
}

async function scopeRefusal(run: Promise<unknown>): Promise<string> {
  try {
    await run
  } catch (error) {
    if (error instanceof ApiTokenError) return error.code
    throw error
  }
  throw new Error("the gate let the message through")
}

describe("createSessionGate with an API token", () => {
  it("lets a token read and write in its own group", async () => {
    const { commandBus, handled } = tokenBus()
    const writer = tokenActor(true)
    await commandBus.execute(new ReadGroupQuery({ actor: writer, groupId: TOKEN_GROUP }))
    await commandBus.execute(new WriteGroupCommand({ actor: writer, groupId: TOKEN_GROUP }))
    expect(handled).toEqual(["ReadGroupQuery", "WriteGroupCommand"])
  })

  it("refuses a token in another group, even for a read", async () => {
    const { commandBus, handled } = tokenBus()
    expect(
      await scopeRefusal(
        commandBus.execute(new ReadGroupQuery({ actor: tokenActor(true), groupId: OTHER_GROUP })),
      ),
    ).toBe("TOKEN_SCOPE")
    expect(handled).toEqual([])
  })

  it("lets a read-only token read but refuses its write", async () => {
    const { commandBus, handled } = tokenBus()
    const reader = tokenActor(false)
    await commandBus.execute(new ReadGroupQuery({ actor: reader, groupId: TOKEN_GROUP }))
    expect(
      await scopeRefusal(
        commandBus.execute(new WriteGroupCommand({ actor: reader, groupId: TOKEN_GROUP })),
      ),
    ).toBe("TOKEN_SCOPE")
    expect(handled).toEqual(["ReadGroupQuery"])
  })

  it("refuses a token any message that is not listed, while a session still sends it", async () => {
    const { commandBus, handled } = tokenBus()
    expect(
      await scopeRefusal(
        commandBus.execute(
          new UnlistedGroupCommand({ actor: tokenActor(true), groupId: TOKEN_GROUP }),
        ),
      ),
    ).toBe("TOKEN_SCOPE")
    await commandBus.execute(new UnlistedGroupCommand({ actor: actor(), groupId: TOKEN_GROUP }))
    expect(handled).toEqual(["UnlistedGroupCommand"])
  })

  it("refuses a token every message when it is given no token messages", async () => {
    const handled: string[] = []
    const commandBus = new CommandBus()
    commandBus.use(createSessionGate([]))
    commandBus.register(ReadGroupQuery, () => (handled.push("read"), Promise.resolve("handled")))
    expect(
      await scopeRefusal(
        commandBus.execute(new ReadGroupQuery({ actor: tokenActor(true), groupId: TOKEN_GROUP })),
      ),
    ).toBe("TOKEN_SCOPE")
    expect(handled).toEqual([])
  })

  it("names the note reads as READ and the note writes as WRITE in the notes' resource", () => {
    expect([...NOTE_TOKEN_MESSAGES].map(([message, need]) => [message.name, need])).toEqual([
      ["NoteListQuery", TokenNeed.READ],
      ["NoteGetQuery", TokenNeed.READ],
      ["NoteSearchQuery", TokenNeed.READ],
      ["NoteTotalWidgetQuery", TokenNeed.READ],
      ["NoteAddedWidgetQuery", TokenNeed.READ],
      ["NoteSeriesWidgetQuery", TokenNeed.READ],
      ["NoteCreateCommand", TokenNeed.WRITE],
      ["NoteUpdateCommand", TokenNeed.WRITE],
      ["NoteDeleteCommand", TokenNeed.WRITE],
      ["NoteRestoreCommand", TokenNeed.WRITE],
    ])
  })

  it("names the file reads as READ and the file writes as WRITE in the attachments' resource", () => {
    expect([...ATTACHMENT_TOKEN_MESSAGES].map(([message, need]) => [message.name, need])).toEqual([
      ["AttachmentListQuery", TokenNeed.READ],
      ["AttachmentDownloadQuery", TokenNeed.READ],
      ["AttachmentSignCommand", TokenNeed.WRITE],
      ["AttachmentConfirmCommand", TokenNeed.WRITE],
      ["AttachmentCancelCommand", TokenNeed.WRITE],
      ["AttachmentRemoveCommand", TokenNeed.WRITE],
    ])
  })

  it("names the tag reads as READ and the tag writes as WRITE in the tags' resource", () => {
    expect([...TAG_TOKEN_MESSAGES].map(([message, need]) => [message.name, need])).toEqual([
      ["TagListQuery", TokenNeed.READ],
      ["TagGetQuery", TokenNeed.READ],
      ["TagCreateCommand", TokenNeed.WRITE],
      ["TagUpdateCommand", TokenNeed.WRITE],
      ["TagDeleteCommand", TokenNeed.WRITE],
    ])
  })
})

describe("the app's session gate", () => {
  /** A token's NoteListQuery through the gate built from the resource list for `notes`. */
  function listNotes(notes: NotesSetup): Promise<string> {
    return send(new NoteListQuery({ actor: tokenActor(false), groupId: TOKEN_GROUP } as never), {
      notes,
      filesOn: true,
    })
  }

  /** A token's AttachmentListQuery through the gate built from the resource list for `filesOn`. */
  function listFiles(filesOn: boolean): Promise<string> {
    const data = { actor: tokenActor(false), groupId: TOKEN_GROUP, recordId: TOKEN_GROUP }
    return send(new AttachmentListQuery({ ...data, kind: `note` }), { notes: NOTES_ON, filesOn })
  }

  /** `query` through the gate built from the resource list for `setup`. */
  async function send(
    query: NoteListQuery | AttachmentListQuery,
    setup: { notes: NotesSetup; filesOn: boolean },
  ): Promise<string> {
    const queryBus = new QueryBus()
    const resources = createTokenApiResources({
      ...setup,
      noteListCursor: cursor,
      activityCursor: cursor,
      exportByUser: pass,
    })
    queryBus.use(createSessionGate([], tokenMessagesOf(resources)))
    queryBus.register(NoteListQuery, () => Promise.resolve({ notes: [] } as never))
    queryBus.register(AttachmentListQuery, () => Promise.resolve({} as never))
    try {
      await queryBus.execute(query)
      return "served"
    } catch (error) {
      if (error instanceof ApiTokenError) return error.code
      throw error
    }
  }
  const cursor = {
    encode: () => Promise.resolve(`cursor`),
    decode: () => Promise.reject(new Error(`no cursor`)),
  }
  const pass: MiddlewareHandler = (_c, next) => next()

  it("lets a token list notes while the notes are on", async () => {
    expect(await listNotes(NOTES_ON)).toBe("served")
  })

  it("refuses a token's NoteListQuery with TOKEN_SCOPE while the notes are off", async () => {
    expect(await listNotes(NOTES_OFF)).toBe("TOKEN_SCOPE")
  })

  it("lets a token list a note's files while the files are on, and refuses it while they are off", async () => {
    expect(await listFiles(true)).toBe("served")
    expect(await listFiles(false)).toBe("TOKEN_SCOPE")
  })

  it("refuses a read-write token's NoteMoveCommand and NoteLocateQuery with TOKEN_SCOPE", async () => {
    const bus = new CommandBus()
    const resources = createTokenApiResources({
      notes: NOTES_ON,
      filesOn: true,
      noteListCursor: cursor,
      activityCursor: cursor,
      exportByUser: pass,
    })
    bus.use(createSessionGate([], tokenMessagesOf(resources)))
    const handled: string[] = []
    bus.register(NoteMoveCommand, () => (handled.push("move"), Promise.resolve({} as never)))
    bus.register(NoteLocateQuery, () => (handled.push("locate"), Promise.resolve({} as never)))
    const actor = tokenActor(true)
    const move = new NoteMoveCommand(
      { actor, groupId: TOKEN_GROUP, toGroupId: OTHER_GROUP, noteIds: [] } as never,
    )
    const locate = new NoteLocateQuery({ actor, id: TOKEN_GROUP })

    expect(await scopeRefusal(bus.execute(move))).toBe("TOKEN_SCOPE")
    expect(await scopeRefusal(bus.execute(locate))).toBe("TOKEN_SCOPE")
    expect(handled).toEqual([])
  })
})

describe("assertSecondFactorSatisfied", () => {
  it("allows a user who has not configured a second factor", () => {
    assertSecondFactorSatisfied(actor())
    assertSecondFactorSatisfied(actor({ userMfa: UserMFAStatus.CONFIGURATION_NOT_FINISHED }))
  })

  it("allows a configured user whose session completed the second factor", () => {
    assertSecondFactorSatisfied(actor({
      userMfa: UserMFAStatus.CONFIGURED,
      sessionSecondFactor: SecondFactorStatus.Completed,
    }))
  })

  it("rejects a configured user whose session has not completed the second factor", () => {
    for (
      const sessionSecondFactor of [SecondFactorStatus.NotRequired, SecondFactorStatus.Pending]
    ) {
      const call = () =>
        assertSecondFactorSatisfied(
          actor({ userMfa: UserMFAStatus.CONFIGURED, sessionSecondFactor }),
        )
      expect(call).toThrow(AccessError)
      expect(call).toThrow("Second factor")
    }
  })

  it("rejects a session still owing a second factor, whatever the user's setting says", () => {
    const call = () =>
      assertSecondFactorSatisfied(actor({ sessionSecondFactor: SecondFactorStatus.Pending }))
    expect(call).toThrow(AccessError)
  })

  it("rejects a second-factor status it does not know", () => {
    const call = () =>
      assertSecondFactorSatisfied(actor({ sessionSecondFactor: 99 as SecondFactorStatus }))
    expect(call).toThrow(AccessError)
  })

  it("carries a code the transport can map to a status", () => {
    try {
      assertSecondFactorSatisfied(actor({
        userMfa: UserMFAStatus.CONFIGURED,
        sessionSecondFactor: SecondFactorStatus.Pending,
      }))
      throw new Error("expected AccessError")
    } catch (error) {
      expect(error).toBeInstanceOf(AccessError)
      expect((error as AccessError).code).toBe("MFA_REQUIRED")
    }
  })
})

describe("refuseViewOnly", () => {
  const viewing = actor({ viewAs: { operatorId: 7 } })

  it("refuses a command from a view-as session with VIEW_ONLY, before its handler", async () => {
    const commandBus = new CommandBus()
    commandBus.use(refuseViewOnly)
    let handled = false
    commandBus.register(GuardedCommand, () => {
      handled = true
      return Promise.resolve("handled")
    })

    const refused = commandBus.execute(new GuardedCommand({ actor: viewing }))

    await expect(refused).rejects.toThrow(AccessError)
    await refused.catch((error) => expect(error.code).toBe("VIEW_ONLY"))
    expect(handled).toBe(false)
  })

  it("lets a command from an ordinary session through", async () => {
    const commandBus = new CommandBus()
    commandBus.use(refuseViewOnly)
    commandBus.register(GuardedCommand, () => Promise.resolve("handled"))

    expect(await commandBus.execute(new GuardedCommand({ actor: actor() }))).toBe("handled")
  })
})
