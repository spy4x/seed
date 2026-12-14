import { validate } from "@spy4x/validation"

/** Shown when two-factor is on and a six-digit code was not typed. */
export const PROFILE_CODE_MISSING = `ProfileView.codeMissing`

/**
 * The first message of each field `schema` refuses in `value`, keyed by the field's name, or `null`
 * when the value passes.
 */
export function refusedFields(
  schema: Parameters<typeof validate>[0],
  value: unknown,
): Record<string, string> | null {
  const { error } = validate(schema, value)
  if (!error) return null
  const fields: Record<string, string> = {}
  for (const [field, issues] of Object.entries(error.errors)) {
    if (issues?.[0]) fields[field] = issues[0].message
  }
  return fields
}
