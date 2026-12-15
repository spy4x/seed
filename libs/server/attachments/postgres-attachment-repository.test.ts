import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { AttachmentError } from "@domain/attachments"
import { uploadRefusalError } from "./postgres-attachment-repository.ts"

describe(`uploadRefusalError`, () => {
  it(`maps each shared upload ledger refusal to its AttachmentError`, () => {
    const pending = uploadRefusalError(`UPLOADS_PENDING`)
    expect(pending).toBeInstanceOf(AttachmentError)
    expect(pending).toMatchObject({ code: `UPLOADS_PENDING` })

    const budget = uploadRefusalError(`UPLOAD_BUDGET`)
    expect(budget).toBeInstanceOf(AttachmentError)
    expect(budget).toMatchObject({ code: `UPLOAD_BUDGET` })
  })
})
