// Only `admin.ts` is imported, and first: a module that `admin.ts` and `gift.ts` both read from
// the other one fails here with "Cannot access before initialization", as the built website did.
import { describe, expect, it } from "vitest"
import { adminBillingIdempotencyKey } from "./admin.ts"

describe("admin.ts", () => {
  it("loads on its own, before the package's other files", () => {
    expect(adminBillingIdempotencyKey(`0199f1a2-0000-7000-8000-000000000001`)).toBe(
      `0199f1a2-0000-7000-8000-000000000001`,
    )
  })
})
