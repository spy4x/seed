import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { appApprovedMail } from "./app-approved-mail.ts"
import { ENGLISH_READER } from "./mail.ts"

/** The isolate marks a value gets in the text part. */
const iso = (value: string) => `\u2068${value}\u2069`

describe("appApprovedMail", () => {
  const mail = (canWrite: boolean) =>
    appApprovedMail({ webAppUrl: "https://app.example.com" }, {
      to: "ann@example.com",
      app: "client.example.org",
      groupName: "Family",
      canWrite,
      at: new Date("2027-01-02T10:00:00Z"),
      expiresAt: new Date("2027-04-02T10:00:00Z"),
      reader: ENGLISH_READER,
    })

  it("names the app, when it was approved, its group and its access", () => {
    expect(mail(true).subject).toBe("An app was approved to use your account")
    expect(mail(true).text).toMatch(
      /client\.example\.org\S? was approved for your account at app\.example\.com on January 2, 2027/,
    )
    expect(mail(true).text).toContain(
      `It can read and change the group "${iso("Family")}" until April 2, 2027.`,
    )
    expect(mail(false).text).toContain(
      `It can read the group "${iso("Family")}" until April 2, 2027.`,
    )
  })

  it("says where the data goes and how to end the access", () => {
    expect(mail(false).text).toContain("What it reads is sent to the company behind it.")
    expect(mail(false).text).toContain("If this wasn't you, revoke its access in your profile")
    expect(mail(false).text).toContain("Changing it revokes every API token and app.")
    expect(mail(false).text).toContain("https://app.example.com/")
  })
})
