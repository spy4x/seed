import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  afterSignIn,
  afterSignUp,
  checkedNext,
  invitationTokenOf,
  isApprovalPath,
  NOTE_PATHS,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "./progressive.tsx"

describe("the next page of a sign-in", () => {
  it("keeps a page of this app", () => {
    expect(checkedNext("/notes/abc?from=link")).toBe("/notes/abc?from=link")
    expect(checkedNext("/profile/account")).toBe("/profile/account")
  })

  it("falls back to the notes list for another site, a backslash or an API path", () => {
    for (const value of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
      expect(checkedNext(value)).toBe(NOTE_PATHS.list)
    }
    expect(checkedNext("/api/auth/me")).toBe(NOTE_PATHS.list)
    expect(checkedNext("/api")).toBe(NOTE_PATHS.list)
  })

  it("reads a checked next from a query or a form, and nothing when it carries none", () => {
    expect(readNext(new URLSearchParams("next=%2Fnotes%2Fabc"))).toBe("/notes/abc")
    expect(readNext(new URLSearchParams("next=%2F%2Fevil.example"))).toBe(NOTE_PATHS.list)
    const form = new FormData()
    form.set("next", "/groups")
    expect(readNext(form)).toBe("/groups")
    expect(readNext(new URLSearchParams(""))).toBe(null)
    expect(readNext(new URLSearchParams("next="))).toBe(null)
  })

  it("puts next into a path's query, encoded, and leaves the path alone without one", () => {
    expect(withNext(SCREEN_PATHS.signIn, "/notes/abc?x=1"))
      .toBe("/sign-in?next=%2Fnotes%2Fabc%3Fx%3D1")
    expect(withNext(SCREEN_PATHS.signIn, null)).toBe("/sign-in")
  })

  it("goes to next after sign-in, or to the app's home without one", () => {
    expect(afterSignIn("/notes/abc")).toBe("/notes/abc")
    expect(afterSignIn(null)).toBe(SCREEN_PATHS.home)
  })
})

describe("the page a finished sign-up opens", () => {
  it("is the app's home after an invitation link on an invite-only server, which joined its group", () => {
    expect(afterSignUp("/invite/abc", true)).toBe(SCREEN_PATHS.home)
  })

  it("is next otherwise, so an open server's invitation page asks to accept", () => {
    expect(afterSignUp("/invite/abc", false)).toBe("/invite/abc")
    expect(afterSignUp("/notes/abc", true)).toBe("/notes/abc")
    expect(afterSignUp(null, true)).toBe(SCREEN_PATHS.home)
  })
})

describe("the invitation token of a sign-up's next page", () => {
  it("is the token of an invitation's page, decoded, without a query or a hash", () => {
    expect(invitationTokenOf("/invite/abc_DEF-123")).toBe("abc_DEF-123")
    expect(invitationTokenOf("/invite/a%2Bb?x=1#top")).toBe("a+b")
    expect(invitationTokenOf("/invite/abc/more")).toBe("abc")
  })

  it("is nothing without next, for another page, an empty token or a broken escape", () => {
    expect(invitationTokenOf(null)).toBe(null)
    expect(invitationTokenOf("/notes")).toBe(null)
    expect(invitationTokenOf("/invitations/abc")).toBe(null)
    expect(invitationTokenOf("/invite/")).toBe(null)
    expect(invitationTokenOf("/invite/%E0%A4%A")).toBe(null)
  })
})

describe("an app's approval as the next page", () => {
  it("is that exact path, with any query", () => {
    for (const path of ["/authorize", "/authorize?state=a%2Fb", "/authorize#x"]) {
      expect({ path, approval: isApprovalPath(path) }).toEqual({ path, approval: true })
    }
    const others = [
      null,
      "",
      "/authorizeX?a=1",
      "/authorize/x",
      "/notes?next=/authorize",
      "/invite/a",
    ]
    for (const path of others) {
      expect({ path, approval: isApprovalPath(path) }).toEqual({ path, approval: false })
    }
  })
})
