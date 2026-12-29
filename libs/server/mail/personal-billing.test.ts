import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { BillingNoticeKind, PRO_PLAN_ID } from "@domain/billing"
import { LANGUAGES } from "@domain/identity"
import { TEST_FREE_PLAN, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { billingNoticeMail, type MailReader } from "./mail.ts"

const brand = { webAppUrl: "https://app.example.com" }
const reader: MailReader = { language: "en", locale: "en-US", timeZone: "UTC", hourCycle: "h23" }
const personal = {
  to: "ann@example.com",
  reader,
  groupName: null,
  link: "https://app.example.com/profile",
  planId: PRO_PLAN_ID,
  plans: [TEST_FREE_PLAN, { ...TEST_PRO_PLAN, name: "Pro <Plus>" }],
  at: new Date("2026-10-15T23:30:00Z"),
  trialHasCard: true,
  planKeptUntil: null,
}

for (
  const [options, explanation, action] of [
    [
      { kind: BillingNoticeKind.TrialEnding },
      "October 15, 2026",
      "your card is charged automatically",
    ],
    [
      { kind: BillingNoticeKind.TrialEnding, trialHasCard: false },
      "October 15, 2026",
      "Without a card, you switch to the free plan.",
    ],
    [
      { kind: BillingNoticeKind.PaymentFailed, planKeptUntil: new Date("2026-10-22T23:30:00Z") },
      "October 22, 2026",
      "while we retry the payment",
    ],
    [{ kind: BillingNoticeKind.PaymentFailed }, "failed", "You are now on the free plan."],
    [{ kind: BillingNoticeKind.PlanEnding }, "October 15, 2026", "Renew it in your profile"],
  ] as const
) {
  it(`explains a personal plan change in text and HTML: ${action}`, () => {
    for (const language of LANGUAGES) {
      const mail = billingNoticeMail(brand, {
        ...personal,
        ...options,
        reader: { ...reader, language },
      })
      expect(mail.subject).toContain("Pro <Plus>")
      expect(mail.text).toContain("Pro <Plus>")
      expect(mail.text).toContain(personal.link)
      expect(mail.html).toContain("Pro &lt;Plus&gt;")
      expect(mail.html).toContain(`href="${personal.link}"`)
      for (const body of [mail.text, mail.html!]) {
        expect(body).not.toMatch(/\b\w+Mail\.\w+|\{\w+\}/)
        expect(body).not.toMatch(/group|gruppe|grupo|групп|المجموعة|群组|グループ/i)
        if (language === "en") {
          expect(body).toContain(explanation)
          expect(body).toContain(action)
        }
      }
      if (language === "en") expect(mail.html).toContain(">Open your profile</a>")
    }
  })
}

it("keeps the group link and instructions even for an empty group name", () => {
  const link = "https://app.example.com/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
  const mail = billingNoticeMail(brand, {
    ...personal,
    kind: BillingNoticeKind.PlanEnding,
    groupName: "",
    link,
  })
  expect(mail.text).toContain("Renew it on the group's page")
  expect(mail.text).toContain(link)
  expect(mail.html).toContain(`href="${link}">Open the group</a>`)
})

it("tells a Japanese payer that a card added to a group trial is charged when the trial ends", () => {
  const link = "https://app.example.com/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/billing"
  const mail = billingNoticeMail(brand, {
    ...personal,
    kind: BillingNoticeKind.TrialEnding,
    reader: { ...reader, language: "ja", locale: "ja-JP" },
    groupName: "Tea club",
    link,
    trialHasCard: false,
  })
  for (const body of [mail.text, mail.html!]) {
    expect(body).toContain(
      "無料トライアルの終了時にサブスクリプションが始まり、カードに請求されます。",
    )
    expect(body).toContain("カードを登録しない場合、グループは無料プランに切り替わります。")
    expect(body).toContain(link)
  }
})
