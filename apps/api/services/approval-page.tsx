/**
 * Draws the pages at `/authorize` (`libs/ui/auth/approval-screen.tsx`) as whole HTML documents. They
 * carry their styles inline and no script, so they work without JavaScript and need nothing from
 * the web app but its fonts and icons.
 *
 * @module
 */

import type { JSX } from "preact"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { renderToString } from "preact-render-to-string"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { type MailReader, translatorFor } from "@server/mail/mail.ts"
import {
  APPROVAL_DEAD_ENDS,
  ApprovalDeadEnd,
  type ApprovalDeadEndKind,
  ApprovalScreen,
  type ApprovalScreenProps,
} from "@ui/auth/approval-screen.tsx"
import { pageTitle, PRODUCT_NAME } from "@ui/shell/brand.ts"
import { APPROVAL_PAGE_CSS } from "./approval-page-css.ts"

/** The page that asks a person to approve an app, in the reader's language. */
export function approvalPage(props: ApprovalScreenProps, reader: MailReader): string {
  const t = translatorFor(reader.language)
  const title = t.t(`ApprovalPage.pageTitle`, { app: props.app, product: PRODUCT_NAME })
  return document(<ApprovalScreen {...props} />, t, title)
}

/** The page that says why there is nothing to approve, in the reader's language. */
export function approvalDeadEndPage(
  kind: ApprovalDeadEndKind,
  app: string,
  reader: MailReader,
): string {
  const t = translatorFor(reader.language)
  const title = pageTitle(t.t(APPROVAL_DEAD_ENDS[kind].title))
  return document(<ApprovalDeadEnd kind={kind} app={app} />, t, title)
}

/**
 * The whole document around `screen`. Preact escapes every value in it; only the stylesheet, which
 * is ours, goes in as it is.
 */
function document(screen: JSX.Element, t: Translator<string>, title: string): string {
  return `<!DOCTYPE html>` + renderToString(
    <html class="h-full" data-theme="ink" data-theme-auto lang={t.language} dir={t.dir}>
      <head>
        <meta charset="utf-8" />
        <title>{title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="robots" content="noindex" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#f3f4f6" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#080b10" media="(prefers-color-scheme: dark)" />
        <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <style dangerouslySetInnerHTML={{ __html: APPROVAL_PAGE_CSS }} />
      </head>
      <body class="theme-base min-h-full">
        <I18nContext.Provider value={t}>{screen}</I18nContext.Provider>
      </body>
    </html>,
  )
}
