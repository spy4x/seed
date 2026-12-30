import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FREE_PLAN_ID } from "@domain/billing"
import { GroupImportCommand, type MoveAllAllowances } from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { TEST_PLANS, testLimits } from "../../../../libs/domain/billing/test-plans.ts"
import { createGroupFileDependencies } from "./file-dependencies.ts"
import { createGroupImportHandler } from "./files.ts"
import { createFreeGroupCap, createFreeImportCap } from "./free-group-cap.ts"

const USER = 42
const [free, pro] = TEST_PLANS
/** The test catalog with a free plan that allows nothing. */
const NOTHING_FREE = [
  { ...free, entitlements: { ...free.entitlements, limits: testLimits(0, { maxMembers: 1 }) } },
  pro,
]

/** Imports a file as a person with this many live Free groups and stored Free imports. */
async function importWith({ live = 0, stored = 0 }: { live?: number; stored?: number }) {
  const given: MoveAllAllowances[] = []
  const caps = {
    billingEnabled: true,
    planOf: () => Promise.resolve(FREE_PLAN_ID),
    ownedGroupIds: () => Promise.resolve(Array.from({ length: live }, (_, n) => `live-${n}`)),
    importedGroupIds: () =>
      Promise.resolve(Array.from({ length: stored }, (_, n) => `imported-${n}`)),
  }
  const notUsed = () => Promise.reject(new Error("Not used"))
  const handler = createGroupImportHandler(createGroupFileDependencies({
    billingEnabled: true,
    plans: NOTHING_FREE,
    roleOf: notUsed,
    porter: {
      exportGroup: notUsed,
      check: () => {
        throw new Error("Not used")
      },
      importGroup: (_input, _actorId, allowances) => {
        given.push(allowances)
        return Promise.resolve({ group: { id: "new" } as never, parts: [], skipped: [] })
      },
    },
    freeGroupCap: createFreeGroupCap(caps),
    freeImportCap: createFreeImportCap(caps),
  }))
  const code = await handler(
    new GroupImportCommand({
      actor: {
        userId: USER,
        userMfa: UserMFAStatus.NOT_CONFIGURED,
        sessionSecondFactor: SecondFactorStatus.NotRequired,
      },
      file: {},
      name: null,
      requestId: "req-import",
    }),
  ).then(() => null, (error) => error.code)
  return { code, given }
}

describe("what an import of a group runs on", () => {
  it("leaves the file's notes uncapped when the free plan allows nothing", async () => {
    const { code, given } = await importWith({ live: 2, stored: 9 })

    expect(code).toBeNull()
    expect(given).toHaveLength(1)
    expect(given[0].maxNotes).toBeNull()
  })

  it("refuses a person whose stored Free imports are used up, and imports nothing", async () => {
    expect(await importWith({ stored: 10 })).toEqual({
      code: "FREE_IMPORT_LIMIT_REACHED",
      given: [],
    })
  })

  it("names the live groups first when both caps are used up", async () => {
    expect(await importWith({ live: 3, stored: 10 })).toEqual({
      code: "FREE_GROUP_LIMIT_REACHED",
      given: [],
    })
  })
})
