import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { BOT_CHECK_FIELD } from "@domain/identity"

/** The largest form any page accepts, far above the newsletter forms' address and token. */
export const MAX_FORM_BYTES = 256 * 1024

/** What every page passes to `readFormBody`: a form over the cap is answered 413, a stall 408. */
export const FORM_LIMITS = { maxBytes: MAX_FORM_BYTES } as const

/** A text field's value, or `""` when the form has none. */
function field(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === "string" ? value : ""
}

/** A text field the form may leave out, such as the page's language: dropped when empty. */
function optional<Name extends string>(form: FormData, name: Name): { [key in Name]?: string } {
  const value = field(form, name)
  return value === "" ? {} : { [name]: value } as { [key in Name]?: string }
}

/** The page's language a form posts, left out when it posts none. */
function language(form: FormData): { language?: string } {
  return optional(form, "language")
}

/**
 * The honeypot field as the form posted it, left out when it posted none: a missing field and an
 * empty one stay apart, so the API refuses a post that skipped the field. A file counts as filled.
 */
function honeypot(form: FormData): Record<string, string> {
  if (!form.has(HONEYPOT_FIELD_NAME)) return {}
  const value = form.get(HONEYPOT_FIELD_NAME)
  return { [HONEYPOT_FIELD_NAME]: typeof value === `string` ? value : `file` }
}

/**
 * Each form translated into the JSON body of its API call. The MPA only picks: every form already
 * posts the API's field names, and the API's schemas validate every value, so no rule lives here.
 */
export const API_BODIES = {
  /**
   * The address, its list, the page's language, and the honeypot field, the form's ticket and the
   * bot check's token, which the API checks.
   */
  subscribe: (form: FormData) => ({
    email: field(form, "email"),
    list: field(form, "list"),
    ...language(form),
    ...honeypot(form),
    ...optional(form, "ticket"),
    ...(form.has(BOT_CHECK_FIELD) ? { [BOT_CHECK_FIELD]: field(form, BOT_CHECK_FIELD) } : {}),
  }),
  /** The list and token a subscription link carries, for its confirm or its unsubscribe. */
  subscriptionToken: (form: FormData) => ({
    list: field(form, "list"),
    token: field(form, "token"),
  }),
  /** A confirm: the link's list and token, and the page's language. */
  subscriptionConfirm: (form: FormData) => ({
    list: field(form, "list"),
    token: field(form, "token"),
    ...language(form),
  }),
} as const
