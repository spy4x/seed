import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { Sql } from "@spy4x/server/db"
import { BillingNoticeKind, PRO_PLAN_ID } from "@domain/billing"
import { TEST_FREE_PLAN, TEST_PLANS, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { GroupRole } from "@domain/groups"
import { LANGUAGES } from "@domain/identity"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import {
  accountDeletionMail,
  accountRestoredMail,
  apiTokenCreatedMail,
  billingNoticeMail,
  compose,
  createMailSender,
  dataExportReadyMail,
  emailChangedMail,
  emailCodeMail,
  invitationMail,
  LRM,
  mailOffWarning,
  type MailReader,
  MailTransport,
  messageHtml,
  passwordResetMail,
  passwordResetNoticeMail,
  readMailSetup,
  signInCodeMail,
  signInMethodChangedMail,
  SMTP_KEYS,
} from "./mail.ts"
import { weeklyDigestMail } from "./weekly-digest-mail.ts"
import { appApprovedMail } from "./app-approved-mail.ts"
import { appCredentialsMail } from "./app-credentials-mail.ts"

/** An English reader in UTC with a 24-hour clock: the dates these tests pin. */
const EN: MailReader = { language: "en", locale: "en-US", timeZone: "UTC", hourCycle: "h23" }

/** A value as a mail's text part writes it: isolated between FSI and PDI. */
const iso = (value: string) => `\u2068${value}\u2069`

const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

const SMTP = {
  SMTP_HOST: "smtp.example.com",
  SMTP_PORT: "587",
  SMTP_USER: "mailer",
  SMTP_PASS: "not-a-real-password",
  SMTP_FROM: "App <hi@example.com>",
}

describe("readMailSetup", () => {
  it("uses the console in development, even with SMTP set", () => {
    expect(readMailSetup(env({ ENV: "dev", ...SMTP }))).toEqual({
      transport: MailTransport.Console,
    })
  })

  it("uses SMTP in production when every SMTP key is set", () => {
    expect(readMailSetup(env({ ENV: "prod", ...SMTP }))).toEqual({
      transport: MailTransport.Smtp,
      smtp: {
        host: "smtp.example.com",
        port: 587,
        user: "mailer",
        pass: "not-a-real-password",
        from: "App <hi@example.com>",
      },
    })
  })

  it("turns mail off in production without SMTP, never falling back to the console", () => {
    for (const ENV of ["prod", "staging", ""]) {
      expect(readMailSetup(env({ ENV }))).toEqual({
        transport: MailTransport.Off,
        missing: [...SMTP_KEYS],
      })
    }
  })

  it("names only the missing keys, and counts a port that is not one as missing", () => {
    const setup = readMailSetup(env({ ENV: "prod", ...SMTP, SMTP_PORT: "smtp", SMTP_PASS: " " }))

    expect(setup).toEqual({ transport: MailTransport.Off, missing: ["SMTP_PORT", "SMTP_PASS"] })
  })
})

describe("mailOffWarning", () => {
  it("names the missing keys and carries none of the values that are set", () => {
    const setup = readMailSetup(env({ ENV: "prod", SMTP_PASS: "not-a-real-password" }))

    const warning = mailOffWarning(setup)!

    for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_FROM"]) {
      expect(warning).toContain(key)
    }
    expect(warning).not.toContain("not-a-real-password")
  })

  it("says nothing when mail is sent", () => {
    expect(mailOffWarning(readMailSetup(env({ ENV: "prod", ...SMTP })))).toBe(null)
    expect(mailOffWarning(readMailSetup(env({ ENV: "dev" })))).toBe(null)
  })
})

/** A stand-in for the Postgres client that records every statement's values. */
function recordingSql(): { sql: Sql; rows: unknown[][] } {
  const rows: unknown[][] = []
  const sql = ((_strings: TemplateStringsArray, ...values: unknown[]) => {
    rows.push(values)
    return Promise.resolve([])
  }) as unknown as Sql
  return { sql, rows }
}

describe("createMailSender", () => {
  it("sends nothing when mail is off", () => {
    const { sql } = recordingSql()

    expect(createMailSender({ transport: MailTransport.Off, missing: ["SMTP_HOST"] }, sql)).toBe(
      null,
    )
  })

  it("keeps a copy of each development mail in dev_mail for the e2e specs", async () => {
    const { sql, rows } = recordingSql()
    const sender = createMailSender({ transport: MailTransport.Console }, sql)!

    const result = await sender.send({ to: "ann@example.com", subject: "Hi", text: "Hello" })

    expect(result.ok).toBe(true)
    expect(rows).toEqual([["ann@example.com", "Hi", "Hello"]])
  })
})

describe("passwordResetMail", () => {
  const mail = passwordResetMail(
    { webAppUrl: "https://app.example.com" },
    { to: "ann@example.com", reader: EN, code: "a<b-C9_z", validMinutes: 10 },
  )

  it("carries the code and how long it works in the text and the escaped HTML, with no link", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("Your code to reset your password")
    expect(mail.text).toContain("\na<b-C9_z\n")
    expect(mail.text).toContain("for 10 minutes. Using it signs you out on every device.")
    expect(mail.text).toContain("Don't share this code. app.example.com will never ask you for it.")
    expect(mail.html).toContain("a&lt;b-C9_z")
    expect(mail.html).not.toContain('href="https://app.example.com/')
  })

  it("never puts the code in the subject", () => {
    expect(mail.subject).not.toContain("a<b-C9_z")
  })
})

describe("passwordResetNoticeMail", () => {
  const link = "https://app.example.com/forgot-password"
  const mail = passwordResetNoticeMail(
    { webAppUrl: "https://app.example.com" },
    { to: "ann@example.com", reader: EN, link },
  )

  it("links to the page that asks for a code, and carries no code", () => {
    expect(mail.subject).toBe("Reset your password")
    expect(mail.text).toContain(link)
    expect(mail.html).toContain(`href="${link}"`)
    expect(mail.text).not.toMatch(/\n[A-Za-z0-9_-]{8}\n/)
  })
})

describe("signInCodeMail", () => {
  const mail = signInCodeMail(
    { webAppUrl: "https://app.example.com" },
    {
      to: "ann@example.com",
      reader: EN,
      code: "Ab3-x_9Z",
      validMinutes: 10,
      at: new Date("2026-10-23T14:03:00Z"),
    },
  )

  it("carries the code, its ten minutes and when it was asked for, with no link", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("Your sign-in code for app.example.com")
    expect(mail.text).toContain("\nAb3-x_9Z\n")
    expect(mail.text).toContain("for 10 minutes")
    expect(mail.text).toContain("on October 23, 2026 at 14:03. Enter this code in the tab")
    expect(mail.html).toContain("Ab3-x_9Z")
    expect(mail.html).not.toContain('href="https://app.example.com/')
  })

  it("never puts the code in the subject", () => {
    expect(mail.subject).not.toContain("Ab3-x_9Z")
  })

  it("draws the code in a monospace box that selects whole", () => {
    const box = mail.html!.match(/<span dir="ltr" style="([^"]*)">Ab3-x_9Z<\/span>/)
    expect(box?.[1]).toContain("monospace")
    expect(box?.[1]).toMatch(/(^|;)user-select:all/)
  })

  it("says the code creates an account for a new address, and warns against sharing it", () => {
    expect(mail.text).toContain("If no account uses this email yet, it creates one.")
    expect(mail.text).toContain("Don't share this code.")
  })
})

describe("accountDeletionMail", () => {
  const mail = accountDeletionMail(
    { webAppUrl: "https://app.example.com" },
    { to: "ann@example.com", reader: EN, deleteAfter: new Date("2026-10-11T09:30:00Z") },
  )

  it("names the day the account goes and says that signing in before then keeps it", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("Your account will be deleted on October 11, 2026")
    expect(mail.text).toContain("deleted for good on October 11, 2026")
    expect(mail.text).toContain("Sign in before then to keep your account.")
    expect(mail.text).toContain("https://app.example.com/sign-in")
    expect(mail.html).toContain(`href="https://app.example.com/sign-in"`)
  })
})

describe("apiTokenCreatedMail", () => {
  const input = {
    to: "ann@example.com",
    reader: EN,
    name: `Zapier <script>`,
    groupName: "Family & co",
    canWrite: true,
    expiresAt: new Date("2027-01-02T10:00:00Z"),
  }
  const mail = apiTokenCreatedMail({ webAppUrl: "https://app.example.com" }, input)

  it("names the token, its group, what it can do and when it expires", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("A new API token was created")
    expect(mail.text).toContain(`An API token named "${iso("Zapier <script>")}" was created`)
    expect(mail.text).toContain(
      `It can read and change the group "${iso("Family & co")}" and expires on January 2, 2027.`,
    )
  })

  it("says a read-only token that never expires is just that", () => {
    const readOnly = apiTokenCreatedMail({ webAppUrl: "https://app.example.com" }, {
      ...input,
      canWrite: false,
      expiresAt: null,
    })
    expect(readOnly.text).toContain(
      `It can read the group "${iso("Family & co")}" and never expires.`,
    )
  })

  it("says what to do if it was someone else: revoke it and change the password", () => {
    expect(mail.text).toContain("If this wasn't you, revoke the token in your profile")
    expect(mail.text).toContain("change your password. Changing it revokes every API token")
    expect(mail.text).toContain("https://app.example.com/")
  })

  it("escapes the token's and the group's name in the HTML", () => {
    expect(mail.html).toContain("Zapier &lt;script&gt;")
    expect(mail.html).toContain("Family &amp; co")
    expect(mail.html).not.toContain("<script>")
  })
})

describe("accountRestoredMail", () => {
  const mail = accountRestoredMail({ webAppUrl: "https://app.example.com" }, {
    to: "ann@example.com",
    reader: EN,
  })

  it("says a sign-in restored the account and what to do if it was someone else", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("Your account won't be deleted")
    expect(mail.text).toContain(
      "Someone signed in to your account at app.example.com, so it won't be deleted",
    )
    expect(mail.text).toContain(
      "If this wasn't you, sign in, change your password and delete your account again",
    )
    expect(mail.html).toContain(`href="https://app.example.com/sign-in"`)
  })
})

describe("dataExportReadyMail", () => {
  const mail = dataExportReadyMail({ webAppUrl: "https://app.example.com" }, {
    to: "ann@example.com",
    reader: EN,
    expiresAt: new Date("2026-10-30T10:00:00Z"),
  })

  it("says until when the file waits, links to the profile and never to the file", () => {
    expect(mail.subject).toBe("Your data is ready")
    expect(mail.text).toContain("Download it from your profile until")
    expect(mail.text).toContain("2026")
    expect(mail.html).toContain(`href="https://app.example.com/profile/account#your-data"`)
    expect(`${mail.text}${mail.html}`).not.toContain("data-export")
    expect(mail.text).toContain("If you didn't ask for this, change your password")
  })
})

describe("signInMethodChangedMail", () => {
  const brand = { webAppUrl: "https://app.example.com" }
  const at = new Date("2026-10-15T14:03:00Z")

  it("names the linked provider and the time, and says to unlink it if it was someone else", () => {
    const mail = signInMethodChangedMail(brand, {
      to: "ann@example.com",
      reader: EN,
      provider: "Google",
      linked: true,
      at,
    })
    expect(mail.to).toBe("ann@example.com")
    expect(mail.subject).toBe("Google was linked to your account")
    expect(mail.text).toContain(
      `${
        iso("Google")
      } was linked to your account at app.example.com on October 15, 2026 at 14:03.`,
    )
    expect(mail.text).toContain(`If this wasn't you, unlink ${iso("Google")} in your profile`)
    expect(mail.html).toContain(`href="https://app.example.com/"`)
  })

  it("names the unlinked provider and the time, and says to change the password if it was someone else", () => {
    const mail = signInMethodChangedMail(brand, {
      to: "ann@example.com",
      reader: EN,
      provider: "GitHub",
      linked: false,
      at,
    })
    expect(mail.subject).toBe("GitHub was unlinked from your account")
    expect(mail.text).toContain(
      `${
        iso("GitHub")
      } was unlinked from your account at app.example.com on October 15, 2026 at 14:03.`,
    )
    expect(mail.text).toContain(
      `If this wasn't you, sign in, change your password and link ${iso("GitHub")} again.`,
    )
  })
})

describe("signInMethodChangedMail for a passkey", () => {
  const brand = { webAppUrl: "https://app.example.com" }
  const at = new Date("2026-10-15T14:03:00Z")

  it("says a passkey was added, and to remove it and change the password if it was someone else", () => {
    const mail = signInMethodChangedMail(brand, {
      to: "ann@example.com",
      reader: EN,
      provider: "A passkey",
      linked: true,
      at,
      passkey: true,
    })
    expect(mail.subject).toBe("A passkey was added to your account")
    expect(mail.text).toContain(
      "A passkey was added to your account at app.example.com on October 15, 2026 at 14:03.",
    )
    expect(mail.text).toContain(
      "If this wasn't you, remove the passkey in your profile and change your password.",
    )
    expect(mail.html).toContain(`href="https://app.example.com/"`)
  })

  it("says a passkey was removed, and to add it again if it was someone else", () => {
    const mail = signInMethodChangedMail(brand, {
      to: "ann@example.com",
      reader: EN,
      provider: "A passkey",
      linked: false,
      at,
      passkey: true,
    })
    expect(mail.subject).toBe("A passkey was removed from your account")
    expect(mail.text).toContain(
      "If this wasn't you, sign in, change your password and add your passkey again.",
    )
  })
})

describe("emailChangedMail", () => {
  const brand = { webAppUrl: "https://app.example.com" }
  const at = new Date("2026-10-15T14:03:00Z")

  it("tells the old address when the sign-in email changed and what to do if it was someone else", () => {
    const mail = emailChangedMail(brand, { to: "old@example.com", at, reader: EN })
    expect(mail.to).toBe("old@example.com")
    expect(mail.subject).toBe("Your sign-in email was changed")
    expect(mail.text).toContain(
      "The sign-in email for your account at app.example.com was changed on October 15, 2026 at 14:03.",
    )
    expect(mail.text).toContain(
      "If this wasn't you, sign in with another method to change it back and change your password, or contact the team behind app.example.com.",
    )
    expect(mail.html).toContain(`href="https://app.example.com/"`)
  })

  it("formats the time in the reader's locale and time zone", () => {
    const newYork = emailChangedMail(brand, {
      to: "old@example.com",
      at,
      reader: { language: "en", locale: "en-US", timeZone: "America/New_York", hourCycle: null },
    })
    expect(newYork.text).toContain("on October 15, 2026 at 10:03 AM.")
    expect(newYork.text).not.toContain("UTC")

    const london = emailChangedMail(brand, {
      to: "old@example.com",
      at,
      reader: { language: "en", locale: "en-GB", timeZone: "Europe/Berlin", hourCycle: "h23" },
    })
    expect(london.text).toContain("on 15 October 2026 at 16:03.")
    expect(london.text).not.toContain("UTC")
  })
})

describe("emailCodeMail", () => {
  const mail = emailCodeMail(
    { webAppUrl: "https://app.example.com" },
    { to: "ann@example.com", reader: EN, code: "a<b-C9_z", validMinutes: 10 },
  )

  it("carries the code and how long it works in the text and the escaped HTML, with no link", () => {
    expect(mail.to).toBe("ann@example.com")
    expect(mail.text).toContain("\na<b-C9_z\n")
    expect(mail.text).toContain("10 minutes")
    expect(mail.html).toMatch(/<span dir="ltr" style="[^"]*">a&lt;b-C9_z<\/span>/)
    expect(mail.html).not.toContain("a<b-C9_z")
    expect(mail.text).not.toMatch(/https?:\/\//)
  })

  it("names no sign-up when it is given no label", () => {
    expect(mail.text!.trimEnd().split("\n\n")).toEqual([
      "Enter this code at app.example.com to confirm your email.",
      "a<b-C9_z",
      "It works once, for 10 minutes.",
      "If you didn't ask for this, ignore this email. Nothing will change.",
    ])
  })

  it("names the sign-up's label in a paragraph after the code, with the same subject", () => {
    const labelled = emailCodeMail(
      { webAppUrl: "https://app.example.com" },
      { to: "ann@example.com", reader: EN, code: "a<b-C9_z", validMinutes: 10, label: "🐢🍉🍌" },
    )
    const paragraphs = labelled.text!.split("\n\n")

    expect(labelled.subject).toBe(mail.subject)
    expect(paragraphs[1]).toBe("a<b-C9_z")
    expect(paragraphs[3]).toBe(
      `This code answers the sign-up marked ${iso(`${LRM}🐢🍉🍌`)}. ` +
        "Use it only if the sign-up page shows the same mark.",
    )
    expect(labelled.html).toContain(`<bdi>${LRM}🐢🍉🍌</bdi>`)
  })
})

describe("invitationMail", () => {
  const link = "https://app.example.com/invite/abc_DEF-123"
  const mail = invitationMail(
    { webAppUrl: "https://app.example.com" },
    {
      to: "bo@example.com",
      reader: EN,
      link,
      groupName: `<b>Team</b> "A"`,
      inviterName: "Ann",
      role: GroupRole.EDITOR,
      validDays: 7,
    },
  )

  it("carries the link, the group, the inviter, the role and how long it works", () => {
    expect(mail.to).toBe("bo@example.com")
    expect(mail.subject).toBe(`You're invited to join "<b>Team</b> "A""`)
    expect(mail.text).toContain(link)
    expect(mail.text).toContain(
      `${iso("Ann")} invited you to join "${iso(`<b>Team</b> "A"`)}" at app.example.com`,
    )
    expect(mail.text).toContain("at app.example.com as Editor.")
    expect(mail.text).toContain("7 days")
    expect(mail.html).toContain(`href="${link}"`)
  })

  it("escapes the group's name in the HTML", () => {
    expect(mail.html).not.toContain("<b>Team</b>")
    expect(mail.html).toContain("&lt;b&gt;Team&lt;/b&gt;")
  })

  it("names nobody when the inviter set no name", () => {
    const anonymous = invitationMail(
      { webAppUrl: "https://app.example.com" },
      {
        to: "bo@example.com",
        reader: EN,
        link,
        groupName: "Team",
        inviterName: " ",
        role: GroupRole.VIEWER,
        validDays: 1,
      },
    )
    expect(anonymous.text).toMatch(/^You're invited to join "\u2068Team\u2069"/)
  })
})

describe("billingNoticeMail", () => {
  const brand = { webAppUrl: "https://app.example.com" }
  const link = "https://app.example.com/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
  const mail = (kind: BillingNoticeKind) =>
    billingNoticeMail(brand, {
      to: "ann@example.com",
      reader: EN,
      kind,
      groupName: "Tea <club>",
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: new Date("2026-10-15T23:30:00Z"),
      link,
      planKeptUntil: new Date("2026-10-22T23:30:00Z"),
      trialHasCard: true,
    })

  it("says when a trial ends, in UTC, and that it is charged unless cancelled", () => {
    const trial = mail(BillingNoticeKind.TrialEnding)

    expect(trial.to).toBe("ann@example.com")
    expect(trial.subject).toBe("Your Pro trial ends on October 15, 2026")
    expect(trial.text).toContain("your card is charged. To stop it, cancel before then")
    expect(trial.text).toContain(link)
  })

  it("names the paid plan as the product's catalog names it, not Pro", () => {
    const household = billingNoticeMail(brand, {
      to: "ann@example.com",
      reader: EN,
      kind: BillingNoticeKind.PaymentFailed,
      groupName: "Tea <club>",
      planId: PRO_PLAN_ID,
      at: new Date("2026-10-15T23:30:00Z"),
      link,
      planKeptUntil: new Date("2026-10-22T23:30:00Z"),
      trialHasCard: true,
      plans: [TEST_FREE_PLAN, { ...TEST_PRO_PLAN, name: "Household" }],
    })

    expect(household.subject).toBe("A payment for Household failed")
    expect(household.text).not.toContain("Pro")
  })

  it("says a payment failed and the card needs updating to keep the plan", () => {
    const failed = mail(BillingNoticeKind.PaymentFailed)

    expect(failed.subject).toBe("A payment for Pro failed")
    expect(failed.text).toContain("To keep it after that, update the card on the group's page.")
  })

  it("tells a failed trial's owner the group is already on the free plan", () => {
    const failedTrial = billingNoticeMail(brand, {
      to: "ann@example.com",
      reader: EN,
      kind: BillingNoticeKind.PaymentFailed,
      groupName: "Tea club",
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: new Date("2026-10-15T23:30:00Z"),
      link,
      planKeptUntil: null,
      trialHasCard: true,
    })

    expect(failedTrial.text).toContain("The group is now on the free plan.")
    expect(failedTrial.text).not.toContain("You keep the plan")
  })

  it("names the day the grace period ends, in UTC, when the plan is kept", () => {
    const failed = mail(BillingNoticeKind.PaymentFailed)

    expect(failed.text).toContain(
      "You keep the plan until October 22, 2026 while we try the payment again.",
    )
  })

  it("tells the owner of a trial without a card that it ends on the free plan unless one is added", () => {
    const cardless = billingNoticeMail(brand, {
      to: "ann@example.com",
      reader: EN,
      kind: BillingNoticeKind.TrialEnding,
      groupName: "Tea club",
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: new Date("2026-10-15T23:30:00Z"),
      link,
      planKeptUntil: null,
      trialHasCard: false,
    })

    expect(cardless.subject).toBe("Your Pro trial ends on October 15, 2026")
    expect(cardless.text).toContain("To keep the plan, add a card on the group's page before then.")
    expect(cardless.text).toContain("Without a card, the group moves to the free plan.")
    expect(cardless.text).not.toContain("To stop it, cancel")
  })

  it("says when a cancelled plan ends and that it can still be renewed", () => {
    const ending = mail(BillingNoticeKind.PlanEnding)

    expect(ending.subject).toBe("Your Pro plan ends on October 15, 2026")
    expect(ending.text).toContain("Renew it on the group's page before then.")
  })

  it("escapes the group's name in the HTML and links to the group", () => {
    const html = mail(BillingNoticeKind.PlanEnding).html!

    expect(html).toContain("Tea &lt;club&gt;")
    expect(html).not.toContain("<club>")
    expect(html).toContain(`href="${link}"`)
  })
})

const brand = { webAppUrl: "https://app.example.com" }
const AT = new Date("2026-10-15T14:03:00Z")

/** Every mail the template sends, built for `reader`. */
function everyMail(reader: MailReader) {
  const link = "https://app.example.com/x"
  return {
    passwordReset: passwordResetMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      reader,
    }),
    passwordResetNotice: passwordResetNoticeMail(brand, { to: "a@example.com", link, reader }),
    signInCode: signInCodeMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      at: AT,
      reader,
    }),
    emailCode: emailCodeMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      reader,
    }),
    emailCodeWithLabel: emailCodeMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      label: "🐢🍉🍌",
      reader,
    }),
    invitation: invitationMail(brand, {
      to: "a@example.com",
      link,
      groupName: "Team",
      inviterName: "Ann",
      role: GroupRole.EDITOR,
      validDays: 7,
      reader,
    }),
    accountDeletion: accountDeletionMail(brand, { to: "a@example.com", deleteAfter: AT, reader }),
    accountRestored: accountRestoredMail(brand, { to: "a@example.com", reader }),
    dataExportReady: dataExportReadyMail(brand, { to: "a@example.com", expiresAt: AT, reader }),
    signInMethodChanged: signInMethodChangedMail(brand, {
      to: "a@example.com",
      provider: "Google",
      linked: true,
      at: AT,
      reader,
    }),
    apiTokenCreated: apiTokenCreatedMail(brand, {
      to: "a@example.com",
      name: "CI",
      groupName: "Team",
      canWrite: true,
      expiresAt: AT,
      reader,
    }),
    billingNotice: billingNoticeMail(brand, {
      to: "a@example.com",
      kind: BillingNoticeKind.TrialEnding,
      groupName: "Team",
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: AT,
      link,
      planKeptUntil: null,
      trialHasCard: true,
      reader,
    }),
    appApproved: appApprovedMail(brand, {
      to: "a@example.com",
      app: "client.example.org",
      groupName: "Team",
      canWrite: true,
      at: AT,
      expiresAt: AT,
      reader,
    }),
    appCredentials: appCredentialsMail(brand, {
      to: "a@example.com",
      name: "Gemini",
      redirectHost: "assistant.example.org",
      at: AT,
      reader,
    }),
    emailChanged: emailChangedMail(brand, {
      to: "a@example.com",
      at: AT,
      reader,
    }),
  }
}

describe("mail in the reader's language (#277)", () => {
  const english = everyMail(EN)

  for (const language of LANGUAGES) {
    it(`writes every mail in ${language}, with ${language} on the html element`, () => {
      const reader: MailReader = { ...EN, language }
      const mails = everyMail(reader)
      for (const name of Object.keys(english) as (keyof typeof english)[]) {
        const mail = mails[name]
        expect(mail.html).toContain(`<html lang="${language}"`)
        // A key the translator did not find is written as the key itself.
        expect(`${mail.subject}\n${mail.text}`).not.toMatch(/\b[A-Z]\w+Mail\.\w+/)
        if (language !== "en") {
          expect(mail.subject).not.toBe(english[name].subject)
          expect(mail.text).not.toBe(english[name].text)
        }
      }
    })
  }

  it("writes Arabic right to left, and every other language left to right", () => {
    for (const mail of Object.values(everyMail({ ...EN, language: "ar" }))) {
      expect(mail.html).toContain(`<html lang="ar" dir="rtl">`)
    }
    for (const mail of Object.values(everyMail({ ...EN, language: "de" }))) {
      expect(mail.html).toContain(`<html lang="de" dir="ltr">`)
    }
  })

  it("signs the mail in the reader's language", () => {
    const german = everyMail({ ...EN, language: "de" }).passwordReset
    expect(german.html).toContain("— Gesendet von")
    expect(german.html).not.toContain("Sent by")
  })

  it("writes a time in the reader's zone and region format, with no UTC suffix", () => {
    const berlin = signInMethodChangedMail(brand, {
      to: "a@example.com",
      provider: "Google",
      linked: true,
      at: AT,
      reader: { language: "de", locale: "de-DE", timeZone: "Europe/Berlin", hourCycle: null },
    })
    expect(berlin.text).toContain("Am 15. Oktober 2026 um 16:03 wurde")
    expect(berlin.text).not.toContain("UTC")

    const newYork = signInCodeMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      at: AT,
      reader: { language: "en", locale: "en-US", timeZone: "America/New_York", hourCycle: null },
    })
    expect(newYork.text).toContain("on October 15, 2026 at 10:03 AM.")
  })

  it("says a time is in UTC when the reader's zone is unknown", () => {
    const unknown = signInCodeMail(brand, {
      to: "a@example.com",
      code: "ABCD1234",
      validMinutes: 10,
      at: AT,
      reader: { language: "en", locale: "en-GB", timeZone: null, hourCycle: null },
    })
    expect(unknown.text).toContain("on 15 October 2026 at 14:03 UTC.")
  })

  it("writes a day in the reader's zone, where it may already be tomorrow", () => {
    const lateEvening = new Date("2026-10-15T23:30:00Z")
    const tokyo = accountDeletionMail(brand, {
      to: "a@example.com",
      deleteAfter: lateEvening,
      reader: { language: "en", locale: "en-GB", timeZone: "Asia/Tokyo", hourCycle: null },
    })
    expect(tokyo.subject).toBe("Your account will be deleted on 16 October 2026")
  })

  it("writes a billing day as the billing screen does: the UTC day, in the reader's format", () => {
    const notice = everyMail({
      language: "de",
      locale: "de-DE",
      timeZone: "Pacific/Auckland",
      hourCycle: null,
    }).billingNotice
    expect(notice.subject).toBe("Deine Testphase für Pro endet am 15. Oktober 2026")
  })

  it("names a role and a plan as the app's screens do, in the reader's language", () => {
    const mails = everyMail({ ...EN, language: "de" })
    expect(mails.invitation.text).toContain("als Bearbeiter beizutreten")
    expect(mails.billingNotice.text).toContain("für Pro endet")
  })
})

describe("mail and a hostile value (#277)", () => {
  const hostile =
    `Team\r\nBcc: victim@example.com\n<img src=x onerror=alert(1)>"><a href="javascript:alert(1)">x</a>`

  it("keeps a line break in a value out of the subject, whatever the mail", () => {
    const invitation = invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/invite/abc",
      groupName: hostile,
      inviterName: hostile,
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: EN,
    })
    const linked = signInMethodChangedMail(brand, {
      to: "a@example.com",
      provider: hostile,
      linked: true,
      at: AT,
      reader: EN,
    })
    const billing = billingNoticeMail(brand, {
      to: "a@example.com",
      kind: BillingNoticeKind.PlanEnding,
      groupName: hostile,
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: AT,
      link: "https://app.example.com/groups/1/billing",
      planKeptUntil: null,
      trialHasCard: true,
      reader: EN,
    })
    for (const mail of [invitation, linked, billing]) {
      expect(mail.subject).not.toMatch(/[\r\n]/)
      expect(mail.text).not.toMatch(/^Bcc:/m)
    }
    expect(invitation.subject).toBe(
      `You're invited to join "Team Bcc: victim@example.com <img src=x onerror=alert(1)>"><a href="javascript:alert(1)">x</a>"`,
    )
  })

  it("adds no markup and no link from a value, in any language", () => {
    for (const language of LANGUAGES) {
      const mail = invitationMail(brand, {
        to: "a@example.com",
        link: "https://app.example.com/invite/abc",
        groupName: hostile,
        inviterName: hostile,
        role: GroupRole.VIEWER,
        validDays: 7,
        reader: { ...EN, language },
      })
      expect(mail.html).not.toContain("<img")
      expect(mail.html).not.toContain(`href="javascript`)
      expect(mail.html).toContain("&lt;img src=x onerror=alert(1)&gt;")
      // The only links are the template's: the invitation and the brand.
      expect(mail.html?.match(/href="/g)).toHaveLength(3)
      // The inviter's name is the one bold span the catalog allows, and stays text inside it.
      expect(mail.html).toContain("<strong><bdi>Team Bcc: victim@example.com &lt;img")
    }
  })

  it("escapes the catalog's own text, so a translation cannot add markup either", () => {
    const mail = invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/invite/abc",
      groupName: "Team",
      inviterName: "Ann",
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: EN,
    })
    // The quotes around the group's name are the catalog's, not the value's.
    expect(mail.html).toContain("join &quot;<bdi>Team</bdi>&quot; at")
  })
})

describe("mail and a full stop after a date (#277)", () => {
  /** Each language with a region format of its own, whose long date may end in a full stop. */
  const LOCALES = {
    en: "en-US",
    ru: "ru-RU",
    es: "es-ES",
    de: "de-DE",
    "pt-BR": "pt-BR",
    ar: "ar",
    fr: "fr-FR",
    ja: "ja-JP",
    "zh-CN": "zh-CN",
  }
  /** A letter's full stop, then the sentence's, with only closing tags or a PDI between them. */
  const DOUBLED = /\p{L}\.(?:<\/\w+>|\u2069)*\.(?!\.)/u

  it("writes one full stop after a Russian date that ends in «г.»", () => {
    const deletion = everyMail({ ...EN, language: "ru", locale: "ru-RU" }).accountDeletion
    expect(deletion.text).toContain("навсегда 15 октября 2026 г.\n")
    expect(deletion.text).not.toContain("г..")
    expect(deletion.html).toContain("<strong>15 октября 2026 г.</strong></p>")
  })

  for (const [language, locale] of Object.entries(LOCALES)) {
    it(`writes no doubled full stop after a date in ${language}`, () => {
      for (
        const mail of Object.values(
          everyMail({ ...EN, language: language as MailReader["language"], locale }),
        )
      ) {
        expect(`${mail.subject}\n${mail.text}`).not.toMatch(DOUBLED)
        expect(mail.html).not.toMatch(DOUBLED)
      }
    })
  }

  it("leaves an ellipsis alone", () => {
    const t = createTranslator({ language: "en", catalogs: [{ source: { "T.x": "Wait..." } }] })
    expect(messageHtml(t, "T.x")).toBe("Wait...")
  })

  it("keeps a name's own trailing periods intact in the subject, text and HTML", () => {
    const invite = invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/x",
      groupName: "Acme Inc..",
      inviterName: "Ann",
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: EN,
    })
    expect(invite.subject).toBe(`You're invited to join "Acme Inc.."`)
    expect(invite.text).toContain(`"${iso("Acme Inc..")}"`)
    expect(invite.html).toContain(`<bdi>Acme Inc..</bdi>`)

    const ru: MailReader = { ...EN, language: "ru", locale: "ru-RU" }
    const unlinked = signInMethodChangedMail(brand, {
      to: "a@example.com",
      provider: "Acme Inc.",
      linked: false,
      at: AT,
      reader: ru,
    })
    expect(unlinked.text).toContain(`снова привяжите ${iso("Acme Inc.")}.`)
    expect(unlinked.html).toContain(`снова привяжите <bdi>Acme Inc.</bdi>.`)
  })
})

describe("mail and a value in another direction (#277)", () => {
  const value = "Team (EU)!"
  const ar: MailReader = { ...EN, language: "ar", locale: "ar" }
  const mails = () => [
    invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/x",
      groupName: value,
      inviterName: value,
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: ar,
    }),
    apiTokenCreatedMail(brand, {
      to: "a@example.com",
      name: value,
      groupName: value,
      canWrite: false,
      expiresAt: null,
      reader: ar,
    }),
    appCredentialsMail(brand, {
      to: "a@example.com",
      name: value,
      redirectHost: value,
      at: AT,
      reader: ar,
    }),
    appApprovedMail(brand, {
      to: "a@example.com",
      app: value,
      groupName: value,
      canWrite: true,
      at: AT,
      expiresAt: AT,
      reader: ar,
    }),
    signInMethodChangedMail(brand, {
      to: "a@example.com",
      provider: value,
      linked: true,
      at: AT,
      reader: ar,
    }),
    billingNoticeMail(brand, {
      to: "a@example.com",
      kind: BillingNoticeKind.PlanEnding,
      groupName: value,
      planId: PRO_PLAN_ID,
      plans: TEST_PLANS,
      at: AT,
      link: "https://app.example.com/x",
      planKeptUntil: null,
      trialHasCard: true,
      reader: ar,
    }),
  ]

  it("isolates a person's value in Arabic mail: bdi in the HTML, FSI and PDI in the text", () => {
    for (const mail of mails()) {
      expect(mail.html).toContain(`<bdi>${value}</bdi>`)
      expect(mail.html).not.toMatch(/[\u2066-\u2069]/)
      expect(mail.text).toContain(`\u2068${value}\u2069`)
      // Every value is isolated: no copy of it stands outside the marks.
      expect(mail.text!.replaceAll(`\u2068${value}\u2069`, ``)).not.toContain(value)
    }
  })

  it("keeps isolate marks out of the subject, which some mail clients draw as boxes", () => {
    for (const mail of mails()) expect(mail.subject).not.toMatch(/[\u2066-\u2069]/)
    expect(mails()[0].subject).toContain(value)
  })

  it("lets no value close its isolation early, and still escapes it", () => {
    const mail = invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/x",
      groupName: "Team\u2069 <i>(EU)</i>!\u2068",
      inviterName: "",
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: ar,
    })
    expect(mail.html).toContain("<bdi>Team &lt;i&gt;(EU)&lt;/i&gt;!</bdi>")
    expect(mail.text).toContain("\u2068Team <i>(EU)</i>!\u2069")
  })

  it("removes bidirectional override and embedding controls from values and subjects", () => {
    const poisoned = "Team\u202a\u202b\u202c\u202d\u202e \u2066\u2067\u2068\u2069(EU)"
    const mail = invitationMail(brand, {
      to: "a@example.com",
      link: "https://app.example.com/x",
      groupName: poisoned,
      inviterName: "Ann\u202e",
      role: GroupRole.VIEWER,
      validDays: 7,
      reader: EN,
    })
    expect(mail.subject).toBe(`You're invited to join "Team (EU)"`)
    expect(mail.subject).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/)
    expect(mail.text).not.toMatch(/[\u202a-\u202e]/)
    expect(mail.html).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/)
    expect(mail.html).toContain(`<bdi>Team (EU)</bdi>`)

    const t = createTranslator({ language: "en", catalogs: [{ source: {} }] })
    const direct = compose(brand, t, "a@example.com", `Hello \u202eWorld`, [])
    expect(direct.subject).toBe(`Hello World`)
  })
})

describe("mail and the catalog's own markup (#277)", () => {
  it("draws only strong from a message's tags, and every other tag as its text", () => {
    const t = createTranslator({
      language: "en",
      catalogs: [{
        source: { "T.x": "<strong>{v}</strong> <em>{v}</em> <a>{v}</a> <script>{v}</script>" },
      }],
    })
    expect(messageHtml(t, "T.x", { v: "x" })).toBe("<strong>x</strong> x x x")
  })

  it("writes a subject on one line, even when the translation has a line break", () => {
    const t = createTranslator({ language: "en", catalogs: [{ source: {} }] })
    const mail = compose(brand, t, "a@example.com", "First\r\nBcc: b@example.com\u2028end", [])
    expect(mail.subject).toBe("First Bcc: b@example.com end")
  })
})

describe("weeklyDigestMail", () => {
  const brand = { webAppUrl: "https://app.example.com" }
  const link = "https://app.example.com/api/weekly-digest/unsubscribe?token=7.sig"
  const group = (id: string, name: string, created: number, edited: number, joined: number) => ({
    id,
    name,
    created,
    edited,
    joined,
  })
  const digest = (overrides: Partial<Parameters<typeof weeklyDigestMail>[1]> = {}) =>
    weeklyDigestMail(brand, {
      to: "ann@example.com",
      groups: [group("g-1", "Team", 1, 2, 0)],
      moreGroups: 0,
      unsubscribeLink: link,
      reader: EN,
      ...overrides,
    })

  it("counts each group's changes with plurals, leaves out a zero count and links the group", () => {
    const mail = digest({ groups: [group("g-1", "Team", 1, 2, 0), group("g-2", "Home", 0, 0, 3)] })
    expect(mail.subject).toBe("Your week in your groups")
    expect(mail.text).toContain(`${iso("Team")}: 1 new note and 2 notes edited.`)
    expect(mail.text).toContain(`${iso("Home")}: 3 people joined.`)
    expect(mail.text).not.toContain("0 ")
    expect(mail.html).toContain('href="https://app.example.com/groups/g-1"')
    expect(mail.html).toContain('href="https://app.example.com/groups/g-2"')
  })

  it("picks each count's plural form with the reader's language rules", () => {
    const ru: MailReader = { ...EN, language: "ru", locale: "ru-RU" }
    const mail = digest({ groups: [group("g-1", "Team", 1, 3, 5)], reader: ru })
    expect(mail.text).toContain("1 новая заметка, 3 заметки изменены и 5 человек присоединились.")
  })

  it("escapes a group name in the HTML part", () => {
    const mail = digest({ groups: [group("g-1", "<img src=x>", 1, 0, 0)] })
    expect(mail.html).not.toContain("<img src=x>")
    expect(mail.html).toContain("&lt;img src=x&gt;")
  })

  it("counts the groups past the cap and links the list of groups", () => {
    const mail = digest({ moreGroups: 4 })
    expect(mail.text).toContain("And 4 more groups changed.")
    expect(mail.html).toContain('href="https://app.example.com/groups"')
    expect(digest().text).not.toContain("more group")
  })

  it("carries the one-click unsubscribe in the body and as List-Unsubscribe", () => {
    const mail = digest()
    expect(mail.html).toContain(`href="${link.replaceAll("&", "&amp;")}"`)
    expect(mail.text).toContain(link)
    expect(mail.listUnsubscribe).toEqual({ url: link, oneClick: true })
  })

  it("keeps a plain-HTTP development link in the body only, since the header takes https", () => {
    const http = "http://app.localhost/api/weekly-digest/unsubscribe?token=7.sig"
    const mail = digest({ unsubscribeLink: http })
    expect(mail.text).toContain(http)
    expect(mail.listUnsubscribe).toBeUndefined()
  })
})
