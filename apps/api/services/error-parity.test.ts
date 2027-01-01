import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono, type MiddlewareHandler } from "hono"
import { REALTIME_ERROR_CODES } from "@spy4x/realtime"
import { IdempotencyError } from "@spy4x/server/idempotency"
import { AttachmentError, type AttachmentErrorCode } from "@domain/attachments"
import { PlanError } from "@domain/billing"
import { FeedbackError, type FeedbackErrorCode } from "@domain/feedback"
import { GroupError, type GroupErrorCode } from "@domain/groups"
import { PictureError, type PictureErrorCode } from "@domain/identity"
import { NoteError, type NoteErrorCode, NoteVersionConflictError } from "@domain/notes"
import { TagError, type TagErrorCode, TagVersionConflictError } from "@domain/tags"
import type { APIContext } from "../_types.ts"
import { apiError } from "../_testing/api-error.ts"
import { ATTACHMENT_ERROR_DEFINITIONS } from "../features/attachments/errors.ts"
import { NOTE_ATTACHMENTS_TOKEN_RESOURCE } from "../features/attachments/token-resource.ts"
import { billingErrorResponse } from "../features/billing/errors.ts"
import { FEEDBACK_ERROR_DEFINITIONS } from "../features/feedback/errors.ts"
import { GROUP_ERROR_DEFINITIONS, groupErrorResponse } from "../features/groups/errors.ts"
import { NOTE_ERROR_DEFINITIONS, noteErrorResponse } from "../features/notes/errors.ts"
import { PICTURE_ERROR_DEFINITIONS } from "../features/profile/errors.ts"
import { TAG_ERROR_DEFINITIONS, tagErrorResponse } from "../features/tags/errors.ts"
import { type AdminFeedbackService, createAdminFeedbackRoutes } from "../routes/admin/feedback.ts"
import type { TokenApiContext } from "../routes/token-api.ts"
import {
  type ErrorDefinition,
  IDEMPOTENCY_ERROR_DEFINITIONS,
  idempotencyReason,
} from "./error-response.ts"
import { toRequestError } from "./realtime.ts"

const GROUP_CODES: Record<GroupErrorCode, true> = {
  FREE_GROUP_LIMIT_REACHED: true,
  FREE_IMPORT_LIMIT_REACHED: true,
  GROUP_NOT_FOUND: true,
  GROUP_SUBSCRIBED: true,
  ID_ALREADY_EXISTS: true,
  IMPORT_BUSY: true,
  IMPORT_UPLOAD_FINISHED: true,
  IMPORT_UPLOAD_INCOMPLETE: true,
  INVALID_CURSOR: true,
  INVALID_REQUEST: true,
  LAST_GROUP: true,
  LAST_OWNER: true,
  MEMBER_NOT_FOUND: true,
  NAME_MISMATCH: true,
  NOTHING_TO_MOVE: true,
  PASSWORD_INVALID: true,
  PROVIDER_PROOF_REQUIRED: true,
  ROLE_INSUFFICIENT: true,
  SAME_GROUP: true,
  UPLOAD_NOT_FOUND: true,
  USER_NOT_ACTIVE: true,
}

const NOTE_CODES: Record<NoteErrorCode, true> = {
  GROUP_NOT_FOUND: true,
  ID_ALREADY_EXISTS: true,
  INVALID_CURSOR: true,
  INVALID_REQUEST: true,
  NOTE_NOT_FOUND: true,
  ROLE_INSUFFICIENT: true,
  SAME_GROUP: true,
  SEARCH_RATE_LIMITED: true,
  SEARCH_TOO_SLOW: true,
  VERSION_CONFLICT: true,
}

const TAG_CODES: Record<TagErrorCode, true> = {
  GROUP_NOT_FOUND: true,
  ID_ALREADY_EXISTS: true,
  INVALID_REQUEST: true,
  ROLE_INSUFFICIENT: true,
  TAG_LIMIT_REACHED: true,
  TAG_NAME_TAKEN: true,
  TAG_NOT_FOUND: true,
  VERSION_CONFLICT: true,
}

const ATTACHMENT_CODES: Record<AttachmentErrorCode, true> = {
  ATTACHMENT_NOT_FOUND: true,
  FILE_CONTENT: true,
  FILE_MISSING: true,
  FILE_TOO_LARGE: true,
  FILE_TYPE: true,
  INVALID_REQUEST: true,
  RECORD_FULL: true,
  UPLOADS_PENDING: true,
  UPLOAD_BUDGET: true,
  UPLOAD_NOT_FOUND: true,
}

const PICTURE_CODES: Record<PictureErrorCode, true> = {
  FILE_CONTENT: true,
  FILE_MISSING: true,
  FILE_TOO_LARGE: true,
  FILE_TYPE: true,
  INVALID_REQUEST: true,
  PICTURE_NOT_FOUND: true,
  UPLOADS_PENDING: true,
  UPLOAD_BUDGET: true,
  UPLOAD_NOT_FOUND: true,
}

const FEEDBACK_CODES: Record<FeedbackErrorCode, true> = {
  FEEDBACK_NOT_FOUND: true,
  FEEDBACK_NO_ADDRESS: true,
  FEEDBACK_RATE_LIMITED: true,
  FEEDBACK_REPLY_ID_TAKEN: true,
  INVALID_REQUEST: true,
}

const IDEMPOTENCY_CODES: Record<IdempotencyError["code"], true> = {
  IN_PROGRESS: true,
  INVALID_COMMAND: true,
  INVALID_KEY: true,
  KEY_REUSED: true,
}

const VALID_CODES = new Set<string>(REALTIME_ERROR_CODES)

async function callMapper(
  mapper: (c: never, error: unknown) => Response,
  error: unknown,
): Promise<{ status: number; body: Awaited<ReturnType<typeof apiError>> }> {
  const app = new Hono<APIContext>().get(`/`, (c) => mapper(c as never, error))
  const response = await app.request(`/`)
  return { status: response.status, body: await apiError(response) }
}

async function callTokenAttachmentMapper(error: unknown) {
  const app = new Hono<TokenApiContext>().get(
    `/`,
    (c) => NOTE_ATTACHMENTS_TOKEN_RESOURCE.errorResponse(c, error),
  )
  const response = await app.request(`/`)
  return { status: response.status, body: await apiError(response) }
}

async function callAdminFeedbackRoute(error: FeedbackError) {
  const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
  const feedback: AdminFeedbackService = {
    list: () => Promise.reject(error),
    mark: () => Promise.reject(error),
    setTestimonialApproval: () => Promise.reject(error),
    reply: () => Promise.reject(error),
  }
  const app = createAdminFeedbackRoutes({ limit: passThrough, feedback, demo: false })
  const response = await app.request(`/feedback`)
  return { status: response.status, body: await apiError(response) }
}

function expectDefined(
  table: Record<string, ErrorDefinition>,
  code: string,
  domain: string,
) {
  const entry = table[code]
  expect(entry, `${domain}.${code} missing from error definitions`).toBeDefined()
  expect(entry.status >= 400 && entry.status < 600, `${domain}.${code} status`).toBe(true)
  expect(entry.message.length > 0, `${domain}.${code} message`).toBe(true)
}

describe(`error parity across REST and socket`, () => {
  it(`keeps every GroupError code and reason in sync`, async () => {
    for (const code of Object.keys(GROUP_CODES) as GroupErrorCode[]) {
      expectDefined(GROUP_ERROR_DEFINITIONS, code, `GroupError`)
      const error = new GroupError(code, `x`)
      const rest = await callMapper(groupErrorResponse as never, error)
      const socket = toRequestError(error)
      expect(socket, `socket missing for GroupError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for GroupError.${code}`).toBe(true)
      expect(rest.body.code, `GroupError.${code} code`).toBe(socket!.code)
      expect(rest.body.reason, `GroupError.${code} reason`).toBe(socket!.reason)
    }
  })

  it(`keeps every NoteError code, reason, and version conflict detail in sync`, async () => {
    for (const code of Object.keys(NOTE_CODES) as NoteErrorCode[]) {
      expectDefined(NOTE_ERROR_DEFINITIONS, code, `NoteError`)
      const error = code === `VERSION_CONFLICT`
        ? new NoteVersionConflictError(5)
        : new NoteError(code, `x`)
      const rest = await callMapper(noteErrorResponse as never, error)
      const socket = toRequestError(error)
      expect(socket, `socket missing for NoteError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for NoteError.${code}`).toBe(true)
      expect(rest.body.code, `NoteError.${code} code`).toBe(socket!.code)
      expect(rest.body.reason, `NoteError.${code} reason`).toBe(socket!.reason)
    }
  })

  it(`keeps every TagError code, reason, and version conflict detail in sync`, async () => {
    for (const code of Object.keys(TAG_CODES) as TagErrorCode[]) {
      expectDefined(TAG_ERROR_DEFINITIONS, code, `TagError`)
      const error = code === `VERSION_CONFLICT`
        ? new TagVersionConflictError(3)
        : new TagError(code, `x`)
      const rest = await callMapper(tagErrorResponse as never, error)
      const socket = toRequestError(error)
      expect(socket, `socket missing for TagError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for TagError.${code}`).toBe(true)
      expect(rest.body.code, `TagError.${code} code`).toBe(socket!.code)
      expect(rest.body.reason, `TagError.${code} reason`).toBe(socket!.reason)
    }
  })

  it(`keeps every AttachmentError code and reason in sync`, async () => {
    for (const code of Object.keys(ATTACHMENT_CODES) as AttachmentErrorCode[]) {
      expectDefined(ATTACHMENT_ERROR_DEFINITIONS, code, `AttachmentError`)
      const error = new AttachmentError(code, `x`, 42)
      const rest = await callTokenAttachmentMapper(error)
      const socket = toRequestError(error)
      expect(socket, `socket missing for AttachmentError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for AttachmentError.${code}`).toBe(
        true,
      )
      expect(rest.body.code, `AttachmentError.${code} code`).toBe(socket!.code)
      expect(rest.body.reason, `AttachmentError.${code} reason`).toBe(socket!.reason)
      expect(socket!.details).toEqual({ code, limit: 42 })
    }
  })

  it(`maps every PictureError code to a valid socket code and reason`, () => {
    for (const code of Object.keys(PICTURE_CODES) as PictureErrorCode[]) {
      expectDefined(PICTURE_ERROR_DEFINITIONS, code, `PictureError`)
      const error = new PictureError(code, `x`)
      const socket = toRequestError(error)
      expect(socket, `socket missing for PictureError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for PictureError.${code}`).toBe(
        true,
      )
      expect(socket!.reason).toBe(code)
    }
  })

  it(`keeps every FeedbackError code and reason in sync`, async () => {
    for (const code of Object.keys(FEEDBACK_CODES) as FeedbackErrorCode[]) {
      expectDefined(FEEDBACK_ERROR_DEFINITIONS, code, `FeedbackError`)
      const error = new FeedbackError(code, `x`)
      const rest = await callAdminFeedbackRoute(error)
      const socket = toRequestError(error)
      expect(socket, `socket missing for FeedbackError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code), `invalid socket code for FeedbackError.${code}`).toBe(
        true,
      )
      expect(rest.body.code, `FeedbackError.${code} code`).toBe(socket!.code)
      expect(rest.body.reason, `FeedbackError.${code} reason`).toBe(socket!.reason)
    }
  })

  it(`keeps every IdempotencyError code and reason in sync across all mappers`, async () => {
    for (const code of Object.keys(IDEMPOTENCY_CODES) as IdempotencyError["code"][]) {
      const error = new IdempotencyError(code, `x`)
      const socket = toRequestError(error)
      const reason = idempotencyReason(error)
      if (code === `INVALID_COMMAND`) {
        expect(reason).toBeNull()
        expect(socket).toBeNull()
        for (
          const mapper of [
            billingErrorResponse,
            groupErrorResponse,
            noteErrorResponse,
            tagErrorResponse,
          ]
        ) {
          const rest = await callMapper(mapper as never, error)
          expect(rest.status, `${mapper.name} INVALID_COMMAND status`).toBe(500)
          expect(rest.body.reason, `${mapper.name} INVALID_COMMAND reason`).toBe(`INTERNAL_ERROR`)
        }
        const tokenRest = await callTokenAttachmentMapper(error)
        expect(tokenRest.status).toBe(500)
        expect(tokenRest.body.reason).toBe(`INTERNAL_ERROR`)
        continue
      }
      expect(reason, `IdempotencyError.${code} reason`).not.toBeNull()
      expectDefined(IDEMPOTENCY_ERROR_DEFINITIONS, reason!, `IdempotencyError`)
      expect(socket, `socket missing for IdempotencyError.${code}`).not.toBeNull()
      expect(VALID_CODES.has(socket!.code)).toBe(true)
      expect(socket!.reason).toBe(reason)
      for (
        const mapper of [
          billingErrorResponse,
          groupErrorResponse,
          noteErrorResponse,
          tagErrorResponse,
        ]
      ) {
        const rest = await callMapper(mapper as never, error)
        expect(rest.body.code, `${mapper.name} ${code} code`).toBe(socket!.code)
        expect(rest.body.reason, `${mapper.name} ${code} reason`).toBe(socket!.reason)
      }
      const tokenRest = await callTokenAttachmentMapper(error)
      expect(tokenRest.body.code, `token attachment ${code} code`).toBe(socket!.code)
      expect(tokenRest.body.reason, `token attachment ${code} reason`).toBe(socket!.reason)
    }
  })

  it(`keeps PlanError at 402 forbidden over REST and forbidden with details on the socket`, async () => {
    for (
      const error of [
        new PlanError(`PLAN_FEATURE_MISSING`, `memberRoles`, null, true, `missing`),
        new PlanError(`PLAN_LIMIT_REACHED`, `maxNotes`, 10, false, `limit`),
      ]
    ) {
      const socket = toRequestError(error)
      expect(socket?.code).toBe(`forbidden`)
      expect(socket?.reason).toBe(error.code)
      expect(socket?.details).toEqual({
        code: error.code,
        entitlement: error.entitlement,
        limit: error.limit,
        canUpgrade: error.canUpgrade,
      })
      for (const mapper of [groupErrorResponse, noteErrorResponse]) {
        const rest = await callMapper(mapper as never, error)
        expect(rest.status).toBe(402)
        expect(rest.body.code).toBe(`forbidden`)
        expect(rest.body.reason).toBe(error.code)
      }
      const tokenRest = await callTokenAttachmentMapper(error)
      expect(tokenRest.status).toBe(402)
      expect(tokenRest.body.code).toBe(`forbidden`)
      expect(tokenRest.body.reason).toBe(error.code)
    }
  })
})
