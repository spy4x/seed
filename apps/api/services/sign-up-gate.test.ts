import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { sha256Hex } from "@spy4x/platform/tokens"
import { PlanError } from "@domain/billing"
import { GroupError, GroupRole, InvitationError } from "@domain/groups"
import type { InvitationLookup } from "@server/groups/postgres-invitation-repository.ts"
import { joinInvitedGroup, signUpAllowed, SignUpClosedError } from "./sign-up-gate.ts"

const TOKEN = `a`.repeat(43)

/** A store holding one working invitation, found only by the hash of {@link TOKEN}. */
function storeWith(email: string | null) {
  const asked: InvitationLookup[] = []
  return {
    asked,
    async usable(ref: InvitationLookup) {
      asked.push(ref)
      return "tokenHash" in ref && ref.tokenHash === await sha256Hex(TOKEN) ? { email } : null
    },
  }
}

describe(`signUpAllowed`, () => {
  it(`lets anyone in on an open server, without looking up an invitation`, async () => {
    const store = storeWith(`ada@example.com`)
    expect(await signUpAllowed(`open`, store, null, `eve@example.com`)).toBe(true)
    expect(store.asked).toEqual([])
  })

  it(`refuses a sign-up with no invitation where sign-up is by invitation`, async () => {
    expect(await signUpAllowed(`invite`, storeWith(null), null, `ada@example.com`)).toBe(false)
    expect(await signUpAllowed(`invite`, storeWith(null), ``, `ada@example.com`)).toBe(false)
  })

  it(`admits the address an invitation names, whatever its case and spaces`, async () => {
    const store = storeWith(`ada@example.com`)
    expect(await signUpAllowed(`invite`, store, TOKEN, ` Ada@Example.COM `)).toBe(true)
  })

  it(`refuses another address, or none, for an invitation tied to an address`, async () => {
    const store = storeWith(`ada@example.com`)
    expect(await signUpAllowed(`invite`, store, TOKEN, `eve@example.com`)).toBe(false)
    expect(await signUpAllowed(`invite`, store, TOKEN, null)).toBe(false)
  })

  it(`admits any address, or none, with a link invitation`, async () => {
    const store = storeWith(null)
    expect(await signUpAllowed(`invite`, store, TOKEN, `eve@example.com`)).toBe(true)
    expect(await signUpAllowed(`invite`, store, TOKEN, null)).toBe(true)
  })

  it(`refuses a token the store does not find working, and looks it up by its hash`, async () => {
    const store = storeWith(null)
    expect(await signUpAllowed(`invite`, store, `b`.repeat(43), `ada@example.com`)).toBe(false)
    expect(store.asked).toEqual([{ tokenHash: await sha256Hex(`b`.repeat(43)) }])
  })
})

describe(`joinInvitedGroup`, () => {
  /** Joins user 7. The store holds the invitation if `known`, and its accept fails with `failure`. */
  function join(
    mode: `open` | `invite`,
    joinWhenOpen: boolean,
    { failure, known = true, invitation = TOKEN }: {
      failure?: Error
      known?: boolean
      invitation?: string | null
    } = {},
  ) {
    const accepted: number[] = []
    const store = {
      find: () => Promise.resolve(known ? { id: `i`, groupId: `g`, email: null } : null),
      accept: (_ref: InvitationLookup, userId: number) => {
        if (failure) return Promise.reject(failure)
        accepted.push(userId)
        const selected = { groupId: `g`, version: 1 }
        return Promise.resolve({ groupId: `g`, role: GroupRole.VIEWER, selected })
      },
    }
    const planOf = () => Promise.resolve({ maxMembers: null, memberRoles: true })
    return {
      accepted,
      joined: joinInvitedGroup(mode, joinWhenOpen, store, planOf, invitation, 7),
    }
  }

  const refusals = [
    { known: false },
    { failure: new InvitationError(`INVITATION_USED_UP`, `used up`) },
    { failure: new GroupError(`GROUP_NOT_FOUND`, `gone`) },
    { failure: new PlanError(`PLAN_LIMIT_REACHED`, `maxMembers`, 1, false, `full`) },
  ]

  it(`joins on an open server only when told to, and only with an invitation`, async () => {
    const told = join(`open`, true)
    expect(await told.joined).toBe(true)
    expect(told.accepted).toEqual([7])

    const untold = join(`open`, false)
    expect(await untold.joined).toBe(false)
    expect(untold.accepted).toEqual([])
    expect(await join(`open`, true, { invitation: null }).joined).toBe(false)
  })

  it(`answers that a refused invitation did not join on an open server, without failing`, async () => {
    for (const refusal of refusals) {
      expect(await join(`open`, true, refusal).joined).toBe(false)
    }
  })

  it(`refuses a missing or refused invitation where sign-up is by invitation`, async () => {
    expect(await join(`invite`, false).joined).toBe(true)
    for (const joinWhenOpen of [true, false]) {
      for (const refusal of [{ invitation: null }, ...refusals]) {
        await expect(join(`invite`, joinWhenOpen, refusal).joined).rejects.toThrow(
          SignUpClosedError,
        )
      }
    }
  })

  it(`never hides a fault of the accept, on either server`, async () => {
    const failure = new Error(`the database went away`)
    await expect(join(`open`, true, { failure }).joined).rejects.toBe(failure)
    await expect(join(`invite`, true, { failure }).joined).rejects.toBe(failure)
  })
})
