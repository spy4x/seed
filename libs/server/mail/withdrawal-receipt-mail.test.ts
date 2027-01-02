import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { withdrawalReceiptMail } from "./withdrawal-receipt-mail.ts"
import type { MailReader } from "./mail.ts"

const EN: MailReader = { language: "en", locale: "en-US", timeZone: "UTC", hourCycle: "h23" }
const brand = { webAppUrl: "https://app.example.com" }

describe("withdrawalReceiptMail", () => {
  it("includes buyer name, contract id, full statement and exact UTC timestamp", () => {
    const submittedAt = new Date("2027-01-02T04:05:06.789Z")
    const statement = `I, Ada <Admin>, hereby withdraw from Pro (subscription sub_42) for "Family".`
    const message = withdrawalReceiptMail(brand, {
      to: "ada@example.com",
      buyerName: "Ada <Admin>",
      groupName: "Family",
      contractKind: "subscription",
      contractId: "sub_42",
      statement,
      submittedAt,
      reader: EN,
    })

    expect(message.to).toBe("ada@example.com")
    expect(message.text).toContain("Ada <Admin>")
    expect(message.text).toContain("sub_42")
    expect(message.text).toContain(statement)
    expect(message.text).toContain("2027-01-02T04:05:06.789Z")
    expect(message.html).toContain("Ada &lt;Admin&gt;")
    expect(message.html).toContain("sub_42")
    expect(message.html).toContain("2027-01-02T04:05:06.789Z")
  })
})
