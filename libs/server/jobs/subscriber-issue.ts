import type postgres from "postgres"
import { type } from "arktype"
import {
  bulletList,
  button,
  heading,
  type Letter,
  type LetterBlock,
  linkedImage,
  paragraph,
  renderLetter,
  UNSUBSCRIBE_PLACEHOLDER,
} from "@spy4x/email/letter"
import { escapeHtml } from "@spy4x/email/html"
import { DEFAULT_LANGUAGE, type Language } from "@domain/identity"
import { PRODUCT_NAME } from "../../domain/brand.ts"
import { type MailBrand, translatorFor } from "../mail/mail.ts"
import { enqueueJob } from "./jobs.ts"
import { SUBSCRIBER_SEND_ISSUE_JOB } from "./subscriber-mail.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/**
 * One issue as `deno task subscribers:send` reads it from JSON. `id` names the issue in the send
 * log: running the same id again mails only the subscribers the first run missed, so never reuse
 * one for a new issue.
 */
export const subscriberIssueSchema = type({
  "+": `reject`,
  id: /^[a-z0-9][a-z0-9._-]{0,99}$/,
  subject: `1 <= string <= 200`,
  "preheader?": `string <= 200`,
  blocks: type({ "+": `reject`, heading: `1 <= string <= 200` })
    .or({ "+": `reject`, paragraph: `1 <= string <= 10000` })
    .or({ "+": `reject`, list: `(1 <= string <= 1000)[] > 0` })
    .or({
      "+": `reject`,
      image: {
        "+": `reject`,
        src: `string.url <= 2000`,
        alt: `string <= 300`,
        href: `string.url <= 2000`,
      },
    })
    .or({
      "+": `reject`,
      button: { "+": `reject`, href: `string.url <= 2000`, label: `1 <= string <= 100` },
    })
    .array()
    .atLeastLength(1),
})
export type SubscriberIssue = typeof subscriberIssueSchema.infer

/**
 * The brand colour of every issue's button, `--color-primary` of `libs/ui/brand.css` in hex: mail
 * clients read no `oklch()`. A product sets its own with its brand colour.
 */
export const MAIL_ACCENT = `#59168b`

/** The app's icon in mail: the PNG favicon the app serves, 96×96, shown at 40×40. */
const ICON_PATH = `/favicon-96x96.png`

/** The app's icon and name above an issue's content, so the reader sees whose mail it is. */
function brandHeader(webAppUrl: string): LetterBlock {
  return {
    html:
      `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td width="52" valign="middle"><img src="${
        escapeHtml(`${webAppUrl}${ICON_PATH}`)
      }" alt="" width="40" height="40" style="display:block;width:40px;height:40px;border:0"></td><td valign="middle" style="font-size:20px;font-weight:bold;line-height:1.3"><div>${
        escapeHtml(PRODUCT_NAME)
      }</div></td></tr></table>`,
    text: PRODUCT_NAME,
  }
}

/** An issue rendered once, with the unsubscribe placeholder each recipient's link replaces. */
export interface RenderedIssue {
  id: string
  subject: string
  letter: Letter
  /** The issue's language: only the subscribers of it get the issue. `null`: the whole list. */
  language: Language | null
}

/**
 * Renders `issue` under the app's icon and name, with its buttons in the brand colour and the
 * app's footer, in `language` (`null`: the main language, for an issue to the whole list), and the
 * placeholder `sendIssue` fills per recipient.
 */
export function renderSubscriberIssue(
  brand: MailBrand,
  issue: SubscriberIssue,
  language: Language | null = null,
): RenderedIssue {
  const host = new URL(brand.webAppUrl).host
  const t = translatorFor(language ?? DEFAULT_LANGUAGE)
  const blocks = issue.blocks.map((block): LetterBlock => {
    if (`heading` in block) return heading(block.heading)
    if (`paragraph` in block) return paragraph(block.paragraph)
    if (`list` in block) return bulletList(block.list)
    if (`image` in block) return linkedImage(block.image)
    return button(block.button.href, block.button.label, {
      background: MAIL_ACCENT,
      color: `#ffffff`,
    })
  })
  const letter = renderLetter({
    header: brandHeader(brand.webAppUrl),
    blocks,
    footer: {
      reason: t.t(`SubscriberIssue.reason`, { host }),
      unsubscribeLabel: t.t(`SubscriberWelcomeMail.unsubscribe`),
      unsubscribeLink: UNSUBSCRIBE_PLACEHOLDER,
    },
    ...(issue.preheader ? { preheader: issue.preheader } : {}),
  })
  return { id: issue.id, subject: issue.subject, letter, language }
}

/**
 * Stores the rendered issue for `list`, with its language, and queues its send. The same id again replaces the stored
 * content and queues another run, which mails only whom the earlier runs did not reach.
 */
export async function queueSubscriberIssue(
  sql: postgres.Sql | postgres.TransactionSql,
  list: string,
  issue: RenderedIssue,
): Promise<void> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO subscriber_issue_content (id, list_id, issue_id, subject, html, text, language)
    VALUES (
      ${uuidV7()}, ${list}, ${issue.id}, ${issue.subject}, ${issue.letter.html},
      ${issue.letter.text}, ${issue.language}
    )
    ON CONFLICT (list_id, issue_id) DO UPDATE
      SET subject = EXCLUDED.subject, html = EXCLUDED.html, text = EXCLUDED.text,
        language = EXCLUDED.language
    RETURNING id
  `
  await enqueueJob(sql, SUBSCRIBER_SEND_ISSUE_JOB, row.id, { inMs: 0 })
}
