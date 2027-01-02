import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { CommandBus } from "@spy4x/platform/cqrs"
import { createIdempotencyMiddleware, MemoryIdempotencyStore } from "@spy4x/server/idempotency"
import { FREE_PLAN_ID, PlanError } from "@domain/billing"
import { GroupInvitationCreateCommand, GroupRole } from "@domain/groups"
import { GuestRefusalError, UserMFAStatus } from "@domain/identity"
import { NoteCreateCommand } from "@domain/notes"
import { useCommandMiddleware } from "./command-middleware.ts"
import { createEntitlementGate } from "./entitlement-gate.ts"
import { createGuestGate } from "./guest-gate.ts"
import { ENTITLEMENT_NEEDS } from "./entitlement-needs.ts"
import { TEST_FREE_PLAN, TEST_PLANS, testUsage } from "../../../libs/domain/billing/test-plans.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"
const FREE_NOTES = TEST_FREE_PLAN.entitlements.limits.maxNotes!

/** The API's command middleware on a free group that counts its notes in memory. */
function bus(
  notes: number,
  isGuest = () => Promise.resolve(false),
  store = new MemoryIdempotencyStore({}),
) {
  const group = { notes, writes: 0 }
  const commands = new CommandBus()
  useCommandMiddleware(commands, {
    guests: createGuestGate({ isGuest }),
    idempotency: createIdempotencyMiddleware({ store }),
    entitlements: createEntitlementGate({
      billingEnabled: true,
      planOf: () => Promise.resolve({ planId: FREE_PLAN_ID, ownerPlanId: null }),
      roleOf: () => Promise.resolve(GroupRole.OWNER),
      usage: testUsage({ maxNotes: () => Promise.resolve(group.notes) }),
      plans: TEST_PLANS,
    }, ENTITLEMENT_NEEDS),
  })
  commands.register(NoteCreateCommand, (command) => {
    group.notes++
    group.writes++
    return Promise.resolve({ note: { id: command.data.id } as never, created: true })
  })
  commands.register(GroupInvitationCreateCommand, () => {
    group.writes++
    return Promise.resolve({ invitation: {} as never, token: "", mailSent: false })
  })
  return { commands, group }
}

const create = (id: string, idempotencyKey: string) =>
  new NoteCreateCommand({
    actor: { userId: 1, userMfa: UserMFAStatus.NOT_CONFIGURED } as never,
    groupId,
    id,
    title: "A",
    body: "",
    idempotencyKey,
  })

describe("the command bus's middleware", () => {
  it("answers a group at its cap that retries a create which already landed with the first result", async () => {
    const { commands, group } = bus(FREE_NOTES - 1)
    const id = uuidV7()

    const first = await commands.execute(create(id, "create-last"))
    expect(group.notes).toBe(FREE_NOTES)
    const retried = await commands.execute(create(id, "create-last"))

    expect(retried).toEqual(first)
    expect(group.writes).toBe(1)
    // A new create at the cap is still refused: the gate is on this bus.
    await expect(commands.execute(create(uuidV7(), "create-next")))
      .rejects.toThrow(PlanError)
  })

  it("refuses a guest's command before it reaches the key store", async () => {
    let guest = true
    const store = new MemoryIdempotencyStore({})
    const begin = store.begin.bind(store)
    let claims = 0
    store.begin = (claim) => {
      claims++
      return begin(claim)
    }
    const { commands, group } = bus(0, () => Promise.resolve(guest), store)
    const invite = () =>
      new GroupInvitationCreateCommand({
        actor: { userId: 1, userMfa: UserMFAStatus.NOT_CONFIGURED },
        groupId,
        idempotencyKey: "invite-once",
      } as never)

    await expect(commands.execute(invite())).rejects.toThrow(GuestRefusalError)
    expect(claims).toBe(0)
    guest = false
    await commands.execute(invite())

    expect(claims).toBe(1)
    expect(group.writes).toBe(1)
  })
})
