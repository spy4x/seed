import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { feedbackReplyMail } from "./feedback-reply-mail.ts"
import type { MailReader } from "./mail.ts"

const EN: MailReader = { language: "en", locale: "en-US", timeZone: "UTC", hourCycle: "h23" }

const mail = (reply: string, message: string, reader = EN) =>
  feedbackReplyMail({ webAppUrl: "https://app.example.com" }, {
    to: "ann@example.com",
    reply,
    message,
    reader,
  })

describe("feedbackReplyMail", () => {
  it("brings the reply, then the person's own message as a quotation, line by line", () => {
    const sent = mail("Fixed.\n\nThanks!", "It is slow\nand loud")

    expect(sent.to).toBe("ann@example.com")
    expect(sent.subject).toBe("Reply to your feedback about app.example.com")
    expect(sent.text).toContain("\n\nFixed.\n\nThanks!\n\nYou wrote:\n\n> It is slow\n> and loud\n")
    expect(sent.html).toContain(`<p dir="auto">Fixed.<br><br>Thanks!</p>`)
    expect(sent.html).toMatch(/<blockquote dir="auto"[^>]*>It is slow<br>and loud<\/blockquote>/)
  })

  it("escapes both texts and links nothing in them", () => {
    const text = `<script>alert("1")</script> & 'x' https://evil.example.com`
    const { html } = mail(text, text)

    expect(html).not.toContain("<script")
    expect(html).not.toContain(`href="https://evil`)
    expect(html?.split("&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt; &amp;").length).toBe(3)
  })

  it("drops bidirectional embeddings, overrides and isolates, and keeps direction marks", () => {
    const { text, html } = mail("a\u202eb \u200f1\u200e", "c\u2066d\u202ee")

    for (const part of [text, html]) {
      expect(part).toContain("ab")
      expect(part).toContain("cde")
      expect(part).toContain("\u200f1\u200e")
      expect(part).not.toMatch(/[\u202a-\u202e]|c\u2066/)
    }
  })

  it("keeps both texts out of the subject", () => {
    const { subject } = mail("Reply text", "Their text")
    expect(subject).not.toMatch(/Reply text|Their text/)
  })

  it("writes in the reader's language, right to left in Arabic", () => {
    const arabic = mail("Fixed.", "Slow", {
      language: "ar",
      locale: "ar",
      timeZone: null,
      hourCycle: null,
    })
    expect(arabic.html).toContain(`dir="rtl"`)
    expect(arabic.subject).not.toContain("Reply to")
    expect(arabic.text).not.toContain("You wrote")
  })
})
