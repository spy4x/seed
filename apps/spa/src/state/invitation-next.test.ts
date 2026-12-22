/**
 * The invitation page kept across a provider's round trip: only a checked `/invite/<token>` comes
 * back, so a value written into `sessionStorage` by hand never steers the page after sign-up.
 */
import { expect } from "@std/expect"
import { afterAll, beforeEach, describe, it } from "@std/testing/bdd"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { INVITATION_NEXT_KEY, keepInvitationNext, readInvitationNext } from "./invitation-next.ts"

const own = Object.getOwnPropertyDescriptor(globalThis, `sessionStorage`)
let tabKept: Pick<Storage, `getItem` | `setItem` | `removeItem`> = memoryStorage()

beforeEach(() => {
  tabKept = memoryStorage()
  Object.defineProperty(globalThis, `sessionStorage`, { configurable: true, get: () => tabKept })
})

afterAll(() => {
  if (own) Object.defineProperty(globalThis, `sessionStorage`, own)
  else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
})

describe(`readInvitationNext`, () => {
  const rows: [string, string | null, string | null][] = [
    [`gives back a kept invitation page`, `/invite/abc`, `/invite/abc`],
    [`gives null when nothing is kept`, null, null],
    [`refuses a kept address on another site`, `//evil.example/invite/x`, null],
    [`refuses a kept invitation path that resolves into the API`, `/invite/../api/x`, null],
  ]
  for (const [name, stored, read] of rows) {
    it(name, () => {
      if (stored !== null) tabKept.setItem(INVITATION_NEXT_KEY, stored)
      expect(readInvitationNext()).toBe(read)
    })
  }

  it(`gives null when the tab's storage is blocked`, () => {
    Object.defineProperty(globalThis, `sessionStorage`, {
      configurable: true,
      get: () => {
        throw new DOMException(`blocked`, `SecurityError`)
      },
    })
    expect(readInvitationNext()).toBe(null)
  })
})

describe(`keepInvitationNext`, () => {
  it(`forgets a kept invitation when a page opens for another next`, () => {
    keepInvitationNext(`/invite/abc`)
    keepInvitationNext(`/notes/1`)
    expect(readInvitationNext()).toBe(null)
  })
})
