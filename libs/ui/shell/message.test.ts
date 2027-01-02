import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import type { ErrorReason } from "@domain/errors"
import { REALTIME_ERROR_CODES } from "@spy4x/realtime"
import app from "@i18n/app/en.ts"
import appDe from "@i18n/app/de.ts"
import errors from "@i18n/errors/en.ts"
import errorsAr from "@i18n/errors/ar.ts"
import errorsDe from "@i18n/errors/de.ts"
import errorsEs from "@i18n/errors/es.ts"
import errorsFr from "@i18n/errors/fr.ts"
import errorsJa from "@i18n/errors/ja.ts"
import errorsPt from "@i18n/errors/pt-BR.ts"
import errorsRu from "@i18n/errors/ru.ts"
import errorsZh from "@i18n/errors/zh-CN.ts"
import { errorText, fieldText, fieldTexts, known, messageText } from "./message.ts"

const ENGLISH = createTranslator({ language: `en`, catalogs: [{ source: errors }] })
const RUSSIAN = createTranslator({
  language: `ru`,
  catalogs: [{ source: errors, translation: errorsRu }],
})
const APP_ENGLISH = createTranslator({
  language: `en`,
  catalogs: [{ source: app }, { source: errors }],
})
const APP_GERMAN = createTranslator({
  language: `de`,
  catalogs: [
    { source: app, translation: appDe },
    { source: errors, translation: errorsDe },
  ],
})

/**
 * Every reason an API refusal may carry. The type makes the list whole: a reason added to
 * `ErrorReason` and left out here fails `deno check`.
 */
const REASONS: Record<ErrorReason, true> = {
  ADDRESS_NOT_PROVEN: true,
  AI_BUDGET_SPENT: true,
  AI_FAILED: true,
  AI_OFF: true,
  ALREADY_MEMBER: true,
  ALREADY_SUBSCRIBED: true,
  ATTACHMENT_NOT_FOUND: true,
  AUTH_REQUIRED: true,
  BILLING_DISABLED: true,
  BOT_CHECK_UNAVAILABLE: true,
  CATEGORY_NOT_EMPTY: true,
  CATEGORY_NOT_FOUND: true,
  CATEGORY_REQUIRED: true,
  CHANNEL_NOT_FOUND: true,
  CREDENTIALS_NOT_FOUND: true,
  DEMO_ADMIN_ELSEWHERE: true,
  DEMO_REFUSED: true,
  expired: true,
  FEEDBACK_NOT_FOUND: true,
  FEEDBACK_NO_ADDRESS: true,
  FEEDBACK_RATE_LIMITED: true,
  FEEDBACK_REPLY_ID_TAKEN: true,
  FILE_CONTENT: true,
  FILE_MISSING: true,
  FILE_TOO_LARGE: true,
  FILE_TYPE: true,
  FILES_OFF: true,
  FREE_GROUP_LIMIT_REACHED: true,
  FREE_IMPORT_LIMIT_REACHED: true,
  GIFTED_PLAN: true,
  FOUNDING_SOLD_OUT: true,
  PLAN_OWNED: true,
  PRODUCT_NOT_ON_SALE: true,
  SINGLE_PURCHASE: true,
  GROUP_NOT_FOUND: true,
  GROUP_SUBSCRIBED: true,
  GUEST_NEEDS_SIGN_IN_METHOD: true,
  HAS_SHARES: true,
  ID_ALREADY_EXISTS: true,
  IDEMPOTENCY_IN_PROGRESS: true,
  IDEMPOTENCY_KEY_INVALID: true,
  IDEMPOTENCY_KEY_REUSED: true,
  IMPORT_BUSY: true,
  IMPORT_REFUSED: true,
  IMPORT_UPLOAD_FINISHED: true,
  IMPORT_UPLOAD_INCOMPLETE: true,
  INTERNAL_ERROR: true,
  invalid: true,
  INVALID_CURSOR: true,
  INVALID_REQUEST: true,
  INVITATION_ALREADY_USED: true,
  INVITATION_EXPIRED: true,
  INVITATION_NOT_FOUND: true,
  INVITATION_REVOKED: true,
  INVITATION_USED_UP: true,
  INVITATION_WRONG_ACCOUNT: true,
  ITEM_NOT_FOUND: true,
  LAST_GROUP: true,
  LAST_OWNER: true,
  limited: true,
  LINK_NOT_FOUND: true,
  MEMBER_NOT_FOUND: true,
  MFA_REQUIRED: true,
  NAME_MISMATCH: true,
  NAME_TAKEN: true,
  NEWSLETTER_OFF: true,
  NO_SUBSCRIPTION: true,
  NOT_DRAFT_OR_SCHEDULED: true,
  NOTE_NOT_FOUND: true,
  NOTHING_TO_MOVE: true,
  NOTIFICATION_NOT_FOUND: true,
  NOT_AUTOMATIC: true,
  NOT_PUBLISHED: true,
  NOT_READABLE: true,
  "not-recognised": true,
  NOT_SCHEDULED: true,
  ORDER_STALE: true,
  PARTS_MISSING: true,
  INVALID_CREDENTIALS: true,
  CODE_INCORRECT: true,
  EMAIL_TAKEN: true,
  METHOD_IS_LAST: true,
  PASSWORD_ALREADY_SET: true,
  SIGN_IN_CODE_UNCONFIRMED: true,
  PASSWORD_INVALID: true,
  PASSWORD_LOCKED: true,
  PERIOD_NOT_OFFERED: true,
  PERSONAL_PLAN_EXISTS: true,
  PERSONAL_PLAN_MISSING: true,
  PHOTO_CONTENT: true,
  PHOTO_NOT_FOUND: true,
  PHOTO_TOO_LARGE: true,
  PHOTO_TYPE: true,
  PICTURE_NOT_FOUND: true,
  PLAN_FEATURE_MISSING: true,
  PLAN_LIMIT_REACHED: true,
  POST_NOT_FOUND: true,
  PROVIDER_ERROR: true,
  PROVIDER_PROOF_REQUIRED: true,
  provider_refused: true,
  RECORD_FULL: true,
  REQUEST_ORIGIN_INVALID: true,
  result_unknown: true,
  REVISION_NOT_FOUND: true,
  ROLE_INSUFFICIENT: true,
  ROLE_TOO_HIGH: true,
  SAME_GROUP: true,
  SEARCH_RATE_LIMITED: true,
  SEARCH_TOO_SLOW: true,
  SEAT_PRICE_NOT_ACCEPTED: true,
  SHARE_NOT_FOUND: true,
  SIGN_UP_CLOSED: true,
  SIGN_UP_CODES_UNAVAILABLE: true,
  SLUG_LOCKED: true,
  TRANSLATION_INVALID: true,
  SLUG_TAKEN: true,
  SLUG_UNCHANGED: true,
  SOURCE_NOT_FOUND: true,
  TAG_LIMIT_REACHED: true,
  TAG_NAME_TAKEN: true,
  TAG_NOT_FOUND: true,
  TOKEN_ALREADY_REVOKED: true,
  TOKEN_INVALID: true,
  TOKEN_NOT_FOUND: true,
  TOKEN_SCOPE: true,
  TOO_MANY: true,
  TOO_MANY_CHANNELS: true,
  TOO_MANY_CREDENTIALS: true,
  TOO_MANY_LINKS: true,
  TOO_MANY_TOKENS: true,
  SUBSCRIBE_TICKET_REFUSED: true,
  TOO_SOON: true,
  TRACKING_OFF: true,
  UNKNOWN_PLAN: true,
  UNKNOWN_PRODUCT: true,
  UPLOAD_BUDGET: true,
  UPLOAD_NOT_FOUND: true,
  UPLOAD_TIMEOUT: true,
  UPLOADS_PENDING: true,
  USER_NOT_ACTIVE: true,
  UTM_SOURCE_TAKEN: true,
  validation: true,
  VERSION_CONFLICT: true,
  VIDEO_ALREADY_SENT: true,
  VIDEO_CHANGES_REQUESTED: true,
  VIDEO_CUT_CHANGED: true,
  VIDEO_NO_REVIEW: true,
  VIDEO_NOT_APPROVED: true,
  VIDEO_NOT_DRAFT: true,
  VIDEO_NOT_FOUND: true,
  VIEW_ONLY: true,
  WITHDRAWAL_NOT_ELIGIBLE: true,
}

describe(`errors`, () => {
  for (
    const [language, translation, token, app] of [
      [`en`, errors, `token`, /\bapps?\b/],
      [`ar`, errorsAr, `رمز`, /تطبيق/],
      [`de`, errorsDe, `Token`, /App/],
      [`es`, errorsEs, `token`, /app/],
      [`fr`, errorsFr, `jeton`, /application/],
      [`ja`, errorsJa, `トークン`, /アプリ/],
      [`pt-BR`, errorsPt, `token`, /app/],
      [`ru`, errorsRu, `токен`, /приложени/],
      [`zh-CN`, errorsZh, `令牌`, /应用/],
    ] as const
  ) {
    const t = createTranslator({ language, catalogs: [{ source: errors, translation }] })
    it(`${language} explains the 30-day post limit without token jargon`, () => {
      const text = errorText(t, { reason: `AI_BUDGET_SPENT`, message: `` })
      expect(text).toContain(`30`)
      expect(text).not.toMatch(/token|رموز|jeton|トークン|токен|令牌/i)
    })
    for (const reason of [`TOKEN_INVALID`, `TOO_MANY_TOKENS`]) {
      it(`${language} names both tokens and apps for ${reason} (#2618)`, () => {
        const text = errorText(t, { reason, message: `` })
        expect(text).toContain(token)
        expect(text).toMatch(app)
      })
    }
  }

  it(`every reason the API can send has a sentence in the errors catalog`, () => {
    const missing = Object.keys(REASONS).filter((reason) => !known(`Reason.${reason}`))
    expect(missing).toEqual([])
  })

  it(`a failed sign-in names the credentials in German`, () => {
    expect(
      errorText(APP_GERMAN, {
        code: `unauthorized`,
        reason: `INVALID_CREDENTIALS`,
        message: `Invalid e-mail, username or password`,
      }),
    ).toBe(`E-Mail-Adresse, Benutzername oder Passwort ist falsch.`)
  })

  it(`a refusal says its reason in the person's language`, () => {
    const refusal = { code: `not_found`, reason: `GROUP_NOT_FOUND`, message: `Group not found` }
    expect(errorText(RUSSIAN, refusal)).toBe(`Такой группы нет, или вы в ней больше не состоите.`)
    expect(errorText(ENGLISH, refusal)).toBe(
      `This group doesn't exist, or you're no longer in it.`,
    )
  })

  it(`in English, a refusal with no known reason keeps the server's sentence`, () => {
    const unknown = { code: `conflict`, reason: `SOMETHING_NEW`, message: `A new refusal` }
    expect(errorText(ENGLISH, unknown)).toBe(`A new refusal`)
    const reasonless = { code: `bad_request`, message: `Enter a valid e-mail address` }
    expect(errorText(ENGLISH, reasonless)).toBe(`Enter a valid e-mail address`)
  })

  it(`in another language, a refusal with no known reason says its code, never the server's English`, () => {
    const reasonless = { code: `not_found`, message: `Group not found` }
    expect(errorText(RUSSIAN, reasonless)).toBe(
      `Ничего не нашлось. Возможно, это удалили или у вас нет доступа.`,
    )
    const unknown = { code: `conflict`, reason: `SOMETHING_NEW`, message: `A new refusal` }
    expect(errorText(RUSSIAN, unknown)).toBe(
      `Пока вы были на странице, тут что-то изменилось. Обновите её и попробуйте ещё раз.`,
    )
    expect(errorText(RUSSIAN, { message: `Too Many Requests`, status: 429 })).toBe(
      `Слишком много попыток. Подождите немного и попробуйте снова.`,
    )
  })

  it(`every protocol code has a sentence in the errors catalog`, () => {
    const missing = REALTIME_ERROR_CODES.filter((code) => !known(`Code.${code}`))
    expect(missing).toEqual([])
  })

  it(`a failure on the server's side says so in general words`, () => {
    expect(errorText(RUSSIAN, { code: `internal`, message: `Request failed` })).toBe(
      `Что-то сломалось на нашей стороне. Попробуйте ещё раз.`,
    )
    expect(errorText(RUSSIAN, { message: `Bad Gateway`, status: 502 })).toBe(
      `Что-то сломалось на нашей стороне. Попробуйте ещё раз.`,
    )
    expect(errorText(ENGLISH, { message: `Not found`, status: 404 })).toBe(`Not found`)
  })

  it(`a failed field says what to fix, before the refusal's reason`, () => {
    const refusal = {
      code: `bad_request`,
      reason: `validation`,
      message: `name must be at most 100 characters`,
      fields: { name: { code: `maxLength`, values: { rule: 100 } } },
    }
    expect(errorText(RUSSIAN, refusal)).toBe(`Не больше 100 символов.`)
    expect(fieldTexts(RUSSIAN, refusal.fields)).toEqual({ name: `Не больше 100 символов.` })
  })

  it(`a field's rule picks the plural form of the person's language`, () => {
    const atMost = (rule: number) => fieldText(RUSSIAN, { code: `maxLength`, values: { rule } })
    expect([atMost(1), atMost(3), atMost(5)]).toEqual([
      `Не больше 1 символа.`,
      `Не больше 3 символов.`,
      `Не больше 5 символов.`,
    ])
    expect(fieldText(ENGLISH, { code: `maxLength`, values: { rule: 1 } })).toBe(
      `Use at most 1 character.`,
    )
  })

  it(`a field that must not be empty asks to fill it in`, () => {
    expect(fieldText(ENGLISH, { code: `minLength`, values: { rule: 1 } })).toBe(`Fill this in.`)
    expect(fieldText(ENGLISH, { code: `required` })).toBe(`Fill this in.`)
  })

  it(`an exclusive bound and an unknown field code each read right`, () => {
    expect(fieldText(ENGLISH, { code: `min`, values: { rule: 0, exclusive: true } })).toBe(
      `Use more than 0.`,
    )
    expect(fieldText(ENGLISH, { code: `min`, values: { rule: 0 } })).toBe(`Use 0 or more.`)
    expect(fieldText(RUSSIAN, { code: `somethingNew` })).toBe(`Неверное значение.`)
  })

  it(`a server's sentence is never read as a catalog key`, () => {
    const refusal = { code: `bad_request`, message: `Field.required` }
    expect(errorText(ENGLISH, refusal)).toBe(`Field.required`)
    expect(errorText(ENGLISH, { ...refusal, reason: `__proto__` })).toBe(`Field.required`)
  })
})

describe(`messageText (#1630)`, () => {
  it(`renders literal server text equal to a catalog key as the server text, never as the key's sentence`, () => {
    expect(messageText(APP_ENGLISH, { text: `NoteMessages.titleRequired` })).toBe(
      `NoteMessages.titleRequired`,
    )
    expect(messageText(APP_GERMAN, { text: `Field.required` })).toBe(`Field.required`)
    expect(messageText(APP_ENGLISH, { text: `` })).toBeNull()
  })

  it(`translates keyed messages and API refusals in the translator's current language`, () => {
    const keyed = { key: `GroupActivity.loadFailed` }
    expect(messageText(APP_ENGLISH, keyed)).toBe(`Could not load the activity`)
    expect(messageText(APP_GERMAN, keyed)).toBe(`Die Aktivität konnte nicht geladen werden`)

    const refusal = {
      error: { code: `not_found`, reason: `GROUP_NOT_FOUND`, message: `Group not found` },
    }
    expect(messageText(APP_ENGLISH, refusal)).toBe(
      `This group doesn't exist, or you're no longer in it.`,
    )
    expect(messageText(APP_GERMAN, refusal)).toBe(
      `Diese Gruppe gibt es nicht, oder du bist nicht mehr dabei.`,
    )
  })
})
