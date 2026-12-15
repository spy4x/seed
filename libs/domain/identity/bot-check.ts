/**
 * The bot check (Cloudflare Turnstile) of every public form that mails an address nobody has
 * confirmed yet: sign-up, the sign-in code, forgot password and the newsletter. It is off until
 * the server has both Turnstile keys (docs/bot-check.md). While it is on, each form carries the
 * widget's token in {@link BOT_CHECK_FIELD}, and the API asks Cloudflare about it before it queues
 * a mail.
 *
 * @module
 */
import { type } from "arktype"

/**
 * The body field that carries the widget's token: the name Turnstile gives the hidden input it
 * adds to a form, so a form the MPA renders posts it without any script of ours.
 */
export const BOT_CHECK_FIELD = `cf-turnstile-response`

/**
 * The action each form names, which Cloudflare signs into the token: the API accepts a token on
 * the form it was made for only, so one solved on the newsletter cannot ask for a sign-in code.
 */
export const BOT_CHECK_ACTIONS = {
  subscribe: `subscribe`,
  signUp: `sign-up`,
  signInCode: `sign-in-code`,
  passwordReset: `password-reset`,
} as const
export type BotCheckAction = (typeof BOT_CHECK_ACTIONS)[keyof typeof BOT_CHECK_ACTIONS]

/**
 * The field code of a missing or refused token in a validation answer, translated as
 * `Field.botCheck` in the `errors` catalog.
 */
export const BOT_CHECK_FIELD_CODE = `botCheck`

/**
 * The token, optional in the schema: whether the server requires it depends on its keys. 2048 is
 * Turnstile's own cap on a token's length.
 */
export const botCheckSchema = type({ "cf-turnstile-response?": `string <= 2048` })
