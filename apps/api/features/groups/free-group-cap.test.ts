import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FREE_PLAN_ID, PRO_PLAN_ID } from "@domain/billing"
import { GroupError } from "@domain/groups"
import { createFreeGroupCap, createFreeImportCap } from "./free-group-cap.ts"

const USER = 42

/** A cap over owned groups named `free-<n>` and `pro-<n>`, each on the plan its name says. */
function capFor(billingEnabled: boolean, free: number, pro: number) {
  const ids = [
    ...Array.from({ length: free }, (_, n) => `free-${n}`),
    ...Array.from({ length: pro }, (_, n) => `pro-${n}`),
  ]
  const reads: number[] = []
  const cap = createFreeGroupCap({
    billingEnabled,
    ownedGroupIds: (userId) => {
      reads.push(userId)
      return Promise.resolve(ids)
    },
    planOf: (groupId) => Promise.resolve(groupId.startsWith("free") ? FREE_PLAN_ID : PRO_PLAN_ID),
    max: 3,
  })
  return { cap, reads }
}

async function refusal(promise: Promise<void>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    if (error instanceof GroupError) return error.code
    throw error
  }
}

describe("the Free plan's cap on groups one person owns", () => {
  it("lets anyone make a group while billing is off, without reading their groups", async () => {
    const { cap, reads } = capFor(false, 5, 0)

    expect(await refusal(cap(USER))).toBeNull()
    expect(reads).toEqual([])
  })

  it("lets a person who owns no group make one", async () => {
    const { cap, reads } = capFor(true, 0, 0)

    expect(await refusal(cap(USER))).toBeNull()
    expect(reads).toEqual([USER])
  })

  it("lets a person who owns one Free group fewer than the cap make one", async () => {
    expect(await refusal(capFor(true, 2, 0).cap(USER))).toBeNull()
  })

  it("refuses a person who owns as many Free groups as the cap", async () => {
    expect(await refusal(capFor(true, 3, 0).cap(USER))).toBe("FREE_GROUP_LIMIT_REACHED")
  })

  it("refuses a person at the cap of Free groups who also owns paid ones", async () => {
    expect(await refusal(capFor(true, 3, 2).cap(USER))).toBe("FREE_GROUP_LIMIT_REACHED")
  })

  it("does not count paid groups toward the cap", async () => {
    expect(await refusal(capFor(true, 2, 3).cap(USER))).toBeNull()
  })
})

describe("the cap on one person's stored Free imports", () => {
  /** A cap over stored imports, `free` of them on the free plan and `pro` on the paid one. */
  function importCapFor(billingEnabled: boolean, free: number, pro = 0) {
    const reads: number[] = []
    const cap = createFreeImportCap({
      billingEnabled,
      importedGroupIds: (userId) => {
        reads.push(userId)
        return Promise.resolve([
          ...Array(free).fill(FREE_PLAN_ID),
          ...Array(pro).fill(PRO_PLAN_ID),
        ])
      },
      planOf: (groupId) => Promise.resolve(groupId),
    })
    return { cap, reads }
  }

  it("lets anyone import while billing is off, without reading their imports", async () => {
    const { cap, reads } = importCapFor(false, 50)

    expect(await refusal(cap(USER))).toBeNull()
    expect(reads).toEqual([])
  })

  it("lets a person with 9 stored Free imports make one more", async () => {
    const { cap, reads } = importCapFor(true, 9)

    expect(await refusal(cap(USER))).toBeNull()
    expect(reads).toEqual([USER])
  })

  it("refuses a person with 10 stored Free imports", async () => {
    expect(await refusal(importCapFor(true, 10).cap(USER))).toBe("FREE_IMPORT_LIMIT_REACHED")
  })

  it("does not count a stored import that is on a paid plan", async () => {
    expect(await refusal(importCapFor(true, 9, 1).cap(USER))).toBeNull()
  })
})
