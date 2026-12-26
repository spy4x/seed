import { type } from "arktype"
import { isUuid } from "@spy4x/platform/universal/uuid"

// Fields that `admin.ts`, `gift.ts` and `referral.ts` read. They live here, with no import from this
// package, so a bundle evaluates them before either file: `gift.ts` importing them from `admin.ts`
// made the built website fail with "Cannot access before initialization".

/**
 * The longest "Note for the audit log". The note travels in the audit row's `identifier`, which
 * holds 320 characters, next to the group id, the provider's object id and an amount.
 */
export const ADMIN_BILLING_NOTE_MAX_LENGTH = 200

/** Why an operator acts, for a body where a reason is required: any text but blanks. */
export const adminBillingReason = type(`string <= ${ADMIN_BILLING_NOTE_MAX_LENGTH}`).narrow(
  (value, ctx) => value.trim().length > 0 || ctx.mustBe("a reason"),
)

/**
 * An idempotency key: a UUID, which the page makes (version 7) when the dialog opens. Any version
 * passes, as every id validator here does; a retry sends the same key and acts once.
 */
export const adminBillingIdempotencyKey = type("string").narrow((value, ctx) =>
  isUuid(value) || ctx.mustBe("a UUID")
)
