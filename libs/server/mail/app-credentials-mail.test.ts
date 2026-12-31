import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { appCredentialsMail } from "./app-credentials-mail.ts"
import { ENGLISH_READER } from "./mail.ts"

describe("appCredentialsMail", () => {
  const mail = appCredentialsMail({ webAppUrl: "https://app.example.com" }, {
    to: "ann@example.com",
    name: "My assistant",
    redirectHost: "assistant.example.org",
    at: new Date("2027-01-02T10:00:00Z"),
    reader: ENGLISH_READER,
  })

  it("names the credentials, when they were created and where the app sends the person", () => {
    expect(mail.subject).toBe("New app credentials on your app.example.com account")
    expect(mail.text).toMatch(
      /Credentials named "\S?My assistant\S?" were created on January 2, 2027/,
    )
    expect(mail.text).toMatch(/It will send you back to \S?assistant\.example\.org/)
  })

  it("says that nothing is readable yet and what to do if it was somebody else", () => {
    expect(mail.text).toContain("Nothing can read your data until you approve it.")
    expect(mail.text).toContain(
      "If this wasn't you, change your password and delete the credentials in your profile.",
    )
    expect(mail.text).toContain("https://app.example.com/")
  })
})
