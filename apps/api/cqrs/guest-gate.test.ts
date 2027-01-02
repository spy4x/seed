import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Command, CommandBus, type CommandConstructor } from "@spy4x/platform/cqrs"
import {
  BillingCheckoutCommand,
  BillingPurchaseCommand,
  PersonalBillingCheckoutCommand,
} from "@domain/billing"
import { GroupImportCommand, GroupInvitationCreateCommand } from "@domain/groups"
import {
  type GuestLimitedAction,
  GuestRefusalError,
  PictureConfirmCommand,
  PictureSignCommand,
  UserMFAStatus,
} from "@domain/identity"
import {
  ImportCreateCommand,
  ImportUploadCompleteCommand,
  ImportUploadPartCommand,
  ImportUploadStartCommand,
} from "@domain/imports"
import { NoteCreateCommand } from "@domain/notes"
import { PushRegisterCommand } from "./commands.ts"
import { createGuestGate, type GuestGateDependencies } from "./guest-gate.ts"

const GUEST = 1
const KEPT = 2

type AnyCommandClass = CommandConstructor<Command<unknown, unknown>>

/** A bus with the gate, where user 1 is a guest, and handlers that only record that they ran. */
function bus(overrides: Partial<GuestGateDependencies> = {}) {
  const ran: string[] = []
  const asked: number[] = []
  const refused: [GuestLimitedAction, number][] = []
  const commands = new CommandBus()
  commands.use(createGuestGate({
    isGuest: (userId) => {
      asked.push(userId)
      return Promise.resolve(userId === GUEST)
    },
    onRefused: (action, userId) => {
      refused.push([action, userId])
      return Promise.resolve()
    },
    ...overrides,
  }))
  for (
    const commandClass of [...LIMITED.map(([commandClass]) => commandClass), NoteCreateCommand]
  ) {
    commands.register(commandClass as AnyCommandClass, () => {
      ran.push(commandClass.name)
      return Promise.resolve({})
    })
  }
  return { commands, ran, asked, refused }
}

const send = (commandClass: AnyCommandClass, userId: number | null) =>
  new commandClass({
    actor: userId === null ? undefined : { userId, userMfa: UserMFAStatus.NOT_CONFIGURED },
  })

/** Each command a guest may not send, with the action its refusal names. */
const LIMITED: [AnyCommandClass, GuestLimitedAction][] = [
  [PushRegisterCommand, "push"],
  [GroupInvitationCreateCommand, "invite"],
  [GroupImportCommand, "upload"],
  [ImportCreateCommand, "upload"],
  [ImportUploadStartCommand, "upload"],
  [ImportUploadPartCommand, "upload"],
  [ImportUploadCompleteCommand, "upload"],
  [BillingCheckoutCommand, "billing"],
  [BillingPurchaseCommand, "billing"],
  [PersonalBillingCheckoutCommand, "billing"],
  [PictureSignCommand, "picture"],
  [PictureConfirmCommand, "picture"],
]

describe("the guest gate", () => {
  for (const [commandClass, action] of LIMITED) {
    it(`refuses ${commandClass.name} to a guest as "${action}" before its handler runs`, async () => {
      const { commands, ran } = bus()
      const error = await commands.execute(send(commandClass, GUEST))
        .then(() => null, (error: GuestRefusalError) => error)
      expect(error).toBeInstanceOf(GuestRefusalError)
      expect(error?.action).toBe(action)
      expect(ran).toEqual([])
    })

    it(`runs ${commandClass.name} for an account with a sign-in method`, async () => {
      const { commands, ran } = bus()
      await commands.execute(send(commandClass, KEPT))
      expect(ran).toEqual([commandClass.name])
    })
  }

  it("runs any other command of a guest without asking whether it is one", async () => {
    const { commands, ran, asked } = bus()
    await commands.execute(send(NoteCreateCommand, GUEST))
    expect(ran).toEqual([NoteCreateCommand.name])
    expect(asked).toEqual([])
  })

  it("passes a limited command with no user actor to its handler without asking", async () => {
    const { commands, ran, asked } = bus()
    await commands.execute(send(PushRegisterCommand, null))
    expect(ran).toEqual([PushRegisterCommand.name])
    expect(asked).toEqual([])
  })

  it("tells onRefused once which action it refused, and to whom", async () => {
    const { commands, refused } = bus()
    await commands.execute(send(GroupInvitationCreateCommand, GUEST)).catch(() => {})
    await commands.execute(send(PushRegisterCommand, GUEST)).catch(() => {})
    await commands.execute(send(GroupInvitationCreateCommand, KEPT))
    expect(refused).toEqual([["invite", GUEST], ["push", GUEST]])
  })

  it("still refuses when onRefused fails", async () => {
    const { commands, ran } = bus({ onRefused: () => Promise.reject(new Error("no inbox")) })
    await expect(commands.execute(send(GroupInvitationCreateCommand, GUEST)))
      .rejects.toThrow(GuestRefusalError)
    expect(ran).toEqual([])
  })
})
