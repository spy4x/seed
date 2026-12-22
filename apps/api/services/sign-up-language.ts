import { negotiateLanguage, parseAcceptLanguage } from "@spy4x/platform/universal/i18n"
import { isLanguage, type Language, LANGUAGES } from "@domain/identity"

/**
 * The language of a new account: the one its sign-up request stored from the asking page, when
 * the apps offer it, else the first the browser's `Accept-Language` header asks for that they
 * offer, else English. The header is untrusted: the parser reads only its first 256 characters.
 */
export function signUpLanguage(stored: unknown, acceptLanguage: string | undefined): Language {
  if (isLanguage(stored)) return stored
  return negotiateLanguage(parseAcceptLanguage(acceptLanguage), LANGUAGES, `en`)
}
