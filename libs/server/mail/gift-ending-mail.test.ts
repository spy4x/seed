import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { PRO_PLAN_ID } from "@domain/billing"
import { TEST_FREE_PLAN, TEST_PLANS, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { giftEndingMail } from "./gift-ending-mail.ts"
import type { MailReader } from "./mail.ts"

const EN: MailReader = { language: "en", locale: "en-US", timeZone: "UTC", hourCycle: "h23" }
const brand = { webAppUrl: "https://app.example.com" }
const link = "https://app.example.com/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/billing"

const mail = (reader: MailReader, plans = TEST_PLANS) =>
  giftEndingMail(brand, {
    to: "ann@example.com",
    groupName: "Tea <club>",
    planId: PRO_PLAN_ID,
    endsAt: new Date("2026-10-15T23:30:00Z"),
    link,
    reader,
    plans,
  })

describe("giftEndingMail", () => {
  it("names the plan and the UTC end day, and says the group goes back to its own plan", () => {
    const message = mail(EN)

    expect(message.to).toBe("ann@example.com")
    expect(message.subject).toBe("Your free Pro plan ends on October 15, 2026")
    expect(message.text).toContain("ends on October 15, 2026")
    expect(message.text).toContain("the free plan, unless you subscribe")
    expect(message.text).toContain(link)
    expect(message.html).toContain("Tea &lt;club&gt;")
  })

  it("names the plan as the product's catalog does", () => {
    const message = mail(EN, [TEST_FREE_PLAN, { ...TEST_PRO_PLAN, name: "Household" }])
    expect(message.subject).toBe("Your free Household plan ends on October 15, 2026")
  })

  it("writes in the owner's language, right to left in Arabic", () => {
    const arabic = mail({ language: "ar", locale: "ar", timeZone: null, hourCycle: null })
    expect(arabic.html).toContain(`dir="rtl"`)
    expect(arabic.subject).not.toContain("Your free")
  })
})
