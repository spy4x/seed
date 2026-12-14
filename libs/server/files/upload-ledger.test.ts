import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ATTACHMENT_PENDING_MAX } from "@domain/attachments"
import { uploadLimitRefusal } from "./upload-ledger.ts"

const BUDGET = { files: 50, bytes: 1000 }

describe(`uploadLimitRefusal`, () => {
  it(`allows an upload up to the waiting cap and the hourly file and byte limits`, () => {
    expect(
      uploadLimitRefusal(
        { pending: ATTACHMENT_PENDING_MAX - 1, hourlyFiles: BUDGET.files - 1, hourlyBytes: 700 },
        300,
        BUDGET,
      ),
    ).toBeNull()
  })

  it(`refuses with UPLOADS_PENDING at the waiting cap, before checking the hourly budget`, () => {
    expect(
      uploadLimitRefusal(
        { pending: ATTACHMENT_PENDING_MAX, hourlyFiles: 0, hourlyBytes: 0 },
        100,
        BUDGET,
      ),
    ).toBe(`UPLOADS_PENDING`)
    expect(
      uploadLimitRefusal(
        {
          pending: ATTACHMENT_PENDING_MAX,
          hourlyFiles: BUDGET.files,
          hourlyBytes: BUDGET.bytes,
        },
        100,
        BUDGET,
      ),
    ).toBe(`UPLOADS_PENDING`)
  })

  it(`refuses with UPLOAD_BUDGET once the hourly file or byte cap would be crossed`, () => {
    expect(
      uploadLimitRefusal(
        { pending: ATTACHMENT_PENDING_MAX - 1, hourlyFiles: BUDGET.files, hourlyBytes: 0 },
        100,
        BUDGET,
      ),
    ).toBe(`UPLOAD_BUDGET`)
    expect(
      uploadLimitRefusal(
        { pending: 0, hourlyFiles: 1, hourlyBytes: 700 },
        301,
        BUDGET,
      ),
    ).toBe(`UPLOAD_BUDGET`)
  })
})
