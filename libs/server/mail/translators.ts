import { type Catalog, createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import type { Language } from "@domain/identity"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import appEs from "@i18n/app/es.ts"
import appDe from "@i18n/app/de.ts"
import appPtBR from "@i18n/app/pt-BR.ts"
import appAr from "@i18n/app/ar.ts"
import appFr from "@i18n/app/fr.ts"
import appJa from "@i18n/app/ja.ts"
import appZhCN from "@i18n/app/zh-CN.ts"
import errorsEn from "@i18n/errors/en.ts"
import errorsRu from "@i18n/errors/ru.ts"
import errorsEs from "@i18n/errors/es.ts"
import errorsDe from "@i18n/errors/de.ts"
import errorsPtBR from "@i18n/errors/pt-BR.ts"
import errorsAr from "@i18n/errors/ar.ts"
import errorsFr from "@i18n/errors/fr.ts"
import errorsJa from "@i18n/errors/ja.ts"
import errorsZhCN from "@i18n/errors/zh-CN.ts"
import mailEn from "@i18n/mail/en.ts"
import mailRu from "@i18n/mail/ru.ts"
import mailEs from "@i18n/mail/es.ts"
import mailDe from "@i18n/mail/de.ts"
import mailPtBR from "@i18n/mail/pt-BR.ts"
import mailAr from "@i18n/mail/ar.ts"
import mailFr from "@i18n/mail/fr.ts"
import mailJa from "@i18n/mail/ja.ts"
import mailZhCN from "@i18n/mail/zh-CN.ts"

/**
 * The catalogs a mail or a page the API draws reads, per language: a mail's own words (`mail`), the
 * app's (`app`: roles, plans, the page that approves an app), so a role reads the same in the mail
 * and on the screen, and the reasons the API refuses for (`errors`).
 */
const CATALOGS: Record<Language, { app?: Catalog; errors?: Catalog; mail?: Catalog }> = {
  en: {},
  ru: { app: appRu, errors: errorsRu, mail: mailRu },
  es: { app: appEs, errors: errorsEs, mail: mailEs },
  de: { app: appDe, errors: errorsDe, mail: mailDe },
  "pt-BR": { app: appPtBR, errors: errorsPtBR, mail: mailPtBR },
  ar: { app: appAr, errors: errorsAr, mail: mailAr },
  fr: { app: appFr, errors: errorsFr, mail: mailFr },
  ja: { app: appJa, errors: errorsJa, mail: mailJa },
  "zh-CN": { app: appZhCN, errors: errorsZhCN, mail: mailZhCN },
}
const translators = new Map<Language, Translator<string>>()

/** The words of a mail or a page the API draws in `language`, made on first use. */
export function translatorFor(language: Language): Translator<string> {
  let translator = translators.get(language)
  if (!translator) {
    const { app, errors, mail } = CATALOGS[language] ?? CATALOGS.en
    translator = createTranslator({
      language: CATALOGS[language] ? language : `en`,
      catalogs: [
        { source: appEn, translation: app },
        { source: errorsEn, translation: errors },
        { source: mailEn, translation: mail },
      ],
    })
    translators.set(language, translator)
  }
  return translator
}
