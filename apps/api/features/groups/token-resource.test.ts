import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { TEST_PLANS, testUsage } from "../../../../libs/domain/billing/test-plans.ts"
import {
  API,
  errorCode,
  groupId,
  headers,
  otherGroupId,
  READER,
  tokenApiAppOn,
  VIEWER_READER,
  viewerGroupId,
  WRITER,
} from "../../_testing/token-api-app.ts"
import { GROUP_EXPORTS_PER_USER } from "./file-rate-limits.ts"

const buildApp = tokenApiAppOn(TEST_PLANS, testUsage)

/**
 * The group's reads and export on the token API, over the real buses, gate and group handlers
 * (`_testing/token-api-app.ts`).
 */

type App = ReturnType<typeof buildApp>[`app`]

const get = (app: App, token: string, path: string) =>
  app.request(`${API}/groups/${path}`, { headers: headers(token) })

/** Each read, by the path after the group id. */
const READS = [``, `/members`, `/changes?after=0`, `/activity`, `/export`]

describe(`token API: group reads`, () => {
  it(`reads the group's details with a read-only token`, async () => {
    const response = await get(buildApp().app, READER, groupId)

    expect(response.status).toBe(200)
    expect(((await response.json()) as { group: { id: string } }).group.id).toBe(groupId)
  })

  it(`lists the group's members with a read-only token`, async () => {
    const response = await get(buildApp().app, READER, `${groupId}/members`)

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ memberCount: 1 })
  })

  it(`answers the changes after a sequence with a read-only token`, async () => {
    const response = await get(buildApp().app, READER, `${groupId}/changes?after=42`)

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ status: `changes`, after: 42 })
  })

  it(`passes fullReadSince on and refuses invalid sequences`, async () => {
    const { app } = buildApp()
    const path = `${groupId}/changes?after=1&fullReadSince=`
    const response = await get(app, READER, path + Number.MAX_SAFE_INTEGER)
    expect(await response.json()).toMatchObject({ current: Number.MAX_SAFE_INTEGER })
    for (const value of [``, `-1`, `1.5`, `01`, `9007199254740992`]) {
      const invalid = await get(app, READER, path + value)
      expect(invalid.status).toBe(400)
      expect(await errorCode(invalid)).toBe(`INVALID_REQUEST`)
    }
  })

  it(`passes a window on, and refuses one that is not digits in range`, async () => {
    const { app } = buildApp()
    const windowed = await get(app, READER, `${groupId}/changes?after=0&window=7`)
    expect(await windowed.json()).toMatchObject({ status: `changes`, current: 7 })
    for (const window of [``, `0`, `-1`, `1.5`, `abc`, `100001`]) {
      const response = await get(app, READER, `${groupId}/changes?after=0&window=${window}`)
      expect(response.status).toBe(400)
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
  })

  it(`refuses an after that is not a non-negative integer with INVALID_REQUEST`, async () => {
    const { app } = buildApp()
    for (const after of [``, `-1`, `1.5`, `01`, `99999999999999999`]) {
      const response = await get(app, READER, `${groupId}/changes?after=${after}`)
      expect(response.status).toBe(400)
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
  })

  it(`pages the activity with a read-only token of the owner, the cursor round-tripping`, async () => {
    const { app } = buildApp()
    const first = await get(app, READER, `${groupId}/activity?limit=10`)
    expect(first.status).toBe(200)
    const { nextCursor } = (await first.json()) as { nextCursor: string }
    expect(nextCursor).toBe(`after-5`)
    const next = await get(app, READER, `${groupId}/activity?cursor=${nextCursor}`)
    expect(await next.json()).toEqual({ events: [], nextCursor: null })
  })

  it(`refuses an activity limit out of range with INVALID_REQUEST`, async () => {
    const response = await get(buildApp().app, READER, `${groupId}/activity?limit=101`)

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
  })

  it(`leaves the activity to admins and the owner: a viewer's token is refused by the handler`, async () => {
    const response = await get(buildApp().app, VIEWER_READER, `${viewerGroupId}/activity`)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe(`ROLE_INSUFFICIENT`)
  })

  it(`refuses every read of another group with TOKEN_SCOPE`, async () => {
    const { app, refusals } = buildApp()
    for (const path of READS) {
      const response = await get(app, WRITER, `${otherGroupId}${path}`)
      expect(response.status).toBe(403)
      expect(await errorCode(response)).toBe(`TOKEN_SCOPE`)
    }
    expect(refusals).toEqual(READS.map(() => `token-writer scope`))
  })

  it(`refuses a group id that is not a UUID with INVALID_REQUEST`, async () => {
    const { app } = buildApp()
    for (const path of READS) {
      const response = await get(app, READER, `nope${path}`)
      expect(response.status).toBe(400)
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
  })
})

describe(`token API: group export`, () => {
  it(`streams the owner's file as an attachment with a read-only token`, async () => {
    const response = await get(buildApp().app, READER, `${groupId}/export`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`content-disposition`)).toBe(
      `attachment; filename="team-2026-12-19.json"`,
    )
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ a: 1 })
  })

  it(`leaves the export to the owner: a viewer's token is refused by the handler`, async () => {
    const response = await get(buildApp().app, VIEWER_READER, `${viewerGroupId}/export`)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe(`ROLE_INSUFFICIENT`)
  })

  it(`refuses a format other than json or csv with INVALID_REQUEST`, async () => {
    const response = await get(buildApp().app, READER, `${groupId}/export?format=xml`)

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
  })

  it(`stops the owner's exports past the hourly budget with 429`, async () => {
    const { app } = buildApp()
    for (let index = 0; index < GROUP_EXPORTS_PER_USER; index++) {
      const response = await get(app, READER, `${groupId}/export`)
      expect(response.status).toBe(200)
      await response.body?.cancel()
    }
    const limited = await get(app, READER, `${groupId}/export`)
    expect(limited.status).toBe(429)
    expect(limited.headers.get(`retry-after`)).not.toBeNull()
  })
})
