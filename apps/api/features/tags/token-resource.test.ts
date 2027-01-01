import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { NOTES_OFF } from "@server/notes/setup.ts"
import { TEST_PLANS, testUsage } from "../../../../libs/domain/billing/test-plans.ts"
import { apiError } from "../../_testing/api-error.ts"
import { MAX_JSON_BODY_BYTES } from "../../services/json-body.ts"
import {
  API,
  errorCode,
  groupId,
  headers,
  otherGroupId,
  OWNER,
  READER,
  tokenApiAppOn,
  VIEWER_WRITER,
  viewerGroupId,
  WRITER,
} from "../../_testing/token-api-app.ts"

const buildApp = tokenApiAppOn(TEST_PLANS, testUsage)

/**
 * The tags' routes of the token API, over the real buses, gate and tag handlers
 * (`_testing/token-api-app.ts`).
 */

type App = ReturnType<typeof buildApp>[`app`]

const tagId = uuidV7()
const COLOR = `#4b5563`

function request(
  app: App,
  token: string,
  method: string,
  path: string,
  body?: unknown,
  key?: string,
) {
  return app.request(`${API}/groups/${path}`, {
    method,
    headers: { ...headers(token), ...(key ? { "idempotency-key": key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const list = (app: App, token: string, group = groupId) =>
  request(app, token, `GET`, `${group}/tags`)
const get = (app: App, token: string, group = groupId, id = tagId) =>
  request(app, token, `GET`, `${group}/tags/${id}`)
const create = (app: App, token: string, body: unknown, group = groupId, key?: string) =>
  request(app, token, `POST`, `${group}/tags`, body, key)
const update = (app: App, token: string, body: unknown, group = groupId) =>
  request(app, token, `PATCH`, `${group}/tags/${tagId}`, body)
const remove = (app: App, token: string, query: string, group = groupId) =>
  request(app, token, `DELETE`, `${group}/tags/${tagId}${query}`)

/** The app with one tag, `tagId` named `Work` at version 1, in `group`. */
async function withTag(group = groupId) {
  const built = buildApp()
  await built.tags.create({ groupId: group, id: tagId, name: `Work`, color: COLOR }, OWNER)
  return built
}

describe(`token API: tag reads`, () => {
  it(`lists the group's tags and reads one with a read-only token`, async () => {
    const { app } = await withTag()
    const listed = await list(app, READER)
    const read = await get(app, READER)

    expect([listed.status, read.status]).toEqual([200, 200])
    const { tags } = (await listed.json()) as { tags: { id: string }[] }
    expect(tags.map((tag) => tag.id)).toEqual([tagId])
    expect(((await read.json()) as { tag: { id: string } }).tag.id).toBe(tagId)
  })

  it(`answers an empty list for a group with no tags`, async () => {
    const response = await list(buildApp().app, READER)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ tags: [] })
  })

  it(`answers TAG_NOT_FOUND for a tag the group does not have`, async () => {
    const response = await get(buildApp().app, WRITER)

    expect(response.status).toBe(404)
    expect(await errorCode(response)).toBe(`TAG_NOT_FOUND`)
  })

  it(`lists tags while the notes are off`, async () => {
    const response = await list(buildApp(100, false, NOTES_OFF).app, READER)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ tags: [] })
  })

  it(`refuses a group id or tag id that is not a UUID with INVALID_REQUEST`, async () => {
    const { app } = buildApp()
    for (
      const answer of [await list(app, READER, `nope`), await get(app, READER, groupId, `nope`)]
    ) {
      expect(answer.status).toBe(400)
      expect(await errorCode(answer)).toBe(`INVALID_REQUEST`)
    }
  })
})

describe(`token API: tag writes`, () => {
  it(`creates a tag with a read-write token, and answers its retry with 200 and one tag`, async () => {
    const { app, tags } = buildApp()
    const body = { id: tagId, name: `Work`, color: COLOR }
    const first = await create(app, WRITER, body)
    const retry = await create(app, WRITER, body)

    expect([first.status, retry.status]).toEqual([201, 200])
    expect(((await first.json()) as { tag: { id: string; groupId: string } }).tag)
      .toMatchObject({ id: tagId, groupId })
    expect(tags.writes).toBe(1)
  })

  it(`answers a create retried with the same Idempotency-Key once, writing once`, async () => {
    const { app, tags } = buildApp()
    const key = uuidV7()
    const body = { id: tagId, name: `Work`, color: COLOR }
    const first = await create(app, WRITER, body, groupId, key)
    const retry = await create(app, WRITER, body, groupId, key)

    expect([first.status, retry.status]).toEqual([201, 201])
    expect(await retry.json()).toEqual(await first.json())
    expect(tags.writes).toBe(1)
  })

  it(`refuses an invalid Idempotency-Key with IDEMPOTENCY_KEY_INVALID`, async () => {
    const { app, tags } = buildApp()
    const response = await create(
      app,
      WRITER,
      { id: tagId, name: `Work`, color: COLOR },
      groupId,
      `a`.repeat(129),
    )

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe(`IDEMPOTENCY_KEY_INVALID`)
    expect(tags.writes).toBe(0)
  })

  it(`refuses a second tag of the same name with TAG_NAME_TAKEN`, async () => {
    const { app, tags } = await withTag()
    const response = await create(app, WRITER, { id: uuidV7(), name: `work`, color: COLOR })

    expect(response.status).toBe(409)
    expect(await errorCode(response)).toBe(`TAG_NAME_TAKEN`)
    expect(tags.writes).toBe(1)
  })

  it(`updates a tag at its current version and refuses a stale one with VERSION_CONFLICT`, async () => {
    const { app, tags } = await withTag()
    const updated = await update(app, WRITER, { name: `Home`, color: COLOR, version: 1 })
    expect(updated.status).toBe(200)
    expect(((await updated.json()) as { tag: { name: string; version: number } }).tag)
      .toMatchObject({ name: `Home`, version: 2 })

    const stale = await update(app, WRITER, { name: `Again`, color: COLOR, version: 1 })
    expect(stale.status).toBe(409)
    const error = (await stale.json()) as { error: { reason: string; details: unknown } }
    expect(error.error).toMatchObject({
      reason: `VERSION_CONFLICT`,
      details: { currentVersion: 2 },
    })
    expect(tags.tags.get(tagId)?.name).toBe(`Home`)
  })

  it(`deletes a tag at its current version and refuses a stale one with VERSION_CONFLICT`, async () => {
    const { app, tags } = await withTag()
    const stale = await remove(app, WRITER, `?version=2`)
    expect(stale.status).toBe(409)
    expect(await errorCode(stale)).toBe(`VERSION_CONFLICT`)

    const deleted = await remove(app, WRITER, `?version=1`)
    expect(deleted.status).toBe(200)
    expect(((await deleted.json()) as { tag: { id: string } }).tag.id).toBe(tagId)
    expect(tags.tags.has(tagId)).toBe(false)
  })

  it(`refuses a delete whose version is missing or not a whole number from 1`, async () => {
    const { app, tags } = await withTag()
    for (const query of [``, `?version=`, `?version=abc`, `?version=0`, `?version=2147483648`]) {
      const response = await remove(app, WRITER, query)
      expect([query, response.status]).toEqual([query, 400])
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
    expect(tags.tags.has(tagId)).toBe(true)
  })

  it(`refuses a body that is not an object or holds an unknown key with INVALID_REQUEST`, async () => {
    const { app, tags } = buildApp()
    for (
      const body of [[], `Work`, null, { id: tagId, name: `Work`, color: COLOR, extra: 1 }]
    ) {
      const response = await create(app, WRITER, body)
      expect([body, response.status]).toEqual([body, 400])
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
    expect(tags.writes).toBe(0)
  })

  it(`refuses a body over 64 KiB with 400 INVALID_REQUEST saying it is too large`, async () => {
    const { app, tags } = buildApp()
    const response = await create(app, WRITER, {
      id: tagId,
      name: `a`.repeat(MAX_JSON_BODY_BYTES),
      color: COLOR,
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      code: `bad_request`,
      reason: `INVALID_REQUEST`,
      message: `Request body is too large`,
    })
    expect(tags.writes).toBe(0)
  })

  it(`writes in the path's group when the body names another group`, async () => {
    const { app, tags } = buildApp()
    const response = await create(app, WRITER, {
      id: tagId,
      name: `Work`,
      color: COLOR,
      groupId: otherGroupId,
    })

    expect(response.status).toBe(201)
    expect(tags.tags.get(tagId)?.groupId).toBe(groupId)
  })

  it(`updates the path's tag when the body names another tag`, async () => {
    const { app, tags } = await withTag()
    const otherTagId = uuidV7()
    await tags.create({ groupId, id: otherTagId, name: `Home`, color: COLOR }, OWNER)
    const response = await update(app, WRITER, {
      name: `Office`,
      color: COLOR,
      version: 1,
      groupId,
      id: otherTagId,
    })

    expect(response.status).toBe(200)
    expect(tags.tags.get(tagId)?.name).toBe(`Office`)
    expect(tags.tags.get(otherTagId)?.name).toBe(`Home`)
  })
})

describe(`token API: tag refusals`, () => {
  it(`refuses every tag write with a read-only token, and writes nothing`, async () => {
    const { app, tags } = await withTag()
    const answers = [
      await create(app, READER, { id: uuidV7(), name: `Home`, color: COLOR }),
      await update(app, READER, { name: `Home`, color: COLOR, version: 1 }),
      await remove(app, READER, `?version=1`),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(await errorCode(answer)).toBe(`TOKEN_SCOPE`)
    }
    expect(tags.writes).toBe(1)
    expect(tags.tags.get(tagId)).toMatchObject({ name: `Work`, version: 1 })
  })

  it(`refuses every tag route in another group, even one its owner belongs to`, async () => {
    const { app, tags } = await withTag(otherGroupId)
    const answers = [
      await list(app, WRITER, otherGroupId),
      await get(app, WRITER, otherGroupId),
      await create(app, WRITER, { id: uuidV7(), name: `Home`, color: COLOR }, otherGroupId),
      await update(app, WRITER, { name: `Home`, color: COLOR, version: 1 }, otherGroupId),
      await remove(app, WRITER, `?version=1`, otherGroupId),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(await errorCode(answer)).toBe(`TOKEN_SCOPE`)
    }
    expect(tags.writes).toBe(1)
    expect(tags.tags.get(tagId)).toMatchObject({ name: `Work`, version: 1 })
  })

  it(`refuses a read-write token's create when its owner is only a viewer`, async () => {
    const { app, tags } = buildApp()
    const response = await create(
      app,
      VIEWER_WRITER,
      { id: tagId, name: `Work`, color: COLOR },
      viewerGroupId,
    )

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe(`ROLE_INSUFFICIENT`)
    expect(tags.writes).toBe(0)
  })
})
