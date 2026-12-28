import { fieldErrors, validate } from "@spy4x/validation"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { fieldTexts } from "@ui/shell/message.ts"

/** Shown when two-factor is on and a six-digit code was not typed. */
export const PROFILE_CODE_MISSING = `ProfileView.codeMissing`

/**
 * The text, in the translator's language, of the first problem of each field `schema` refuses in
 * `value`, keyed by the field's name, or `null` when the value passes.
 */
export function refusedFields(
  t: Translator<string>,
  schema: Parameters<typeof validate>[0],
  value: unknown,
): Record<string, string> | null {
  const { error } = validate(schema, value)
  return error ? fieldTexts(t, fieldErrors(error.details)) : null
}
