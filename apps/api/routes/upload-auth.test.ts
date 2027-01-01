/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createProxyPeers } from "@spy4x/server/http/trusted-proxy"
import { STAGING_PREFIX } from "@server/files/files.ts"
import { MAX_UPLOAD_PUT_ATTEMPTS } from "@server/files/upload-ledger.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createUploadAuthRoute, type UploadAuthOptions } from "./upload-auth.ts"

const BUCKET = `seed-files`
const TRAEFIK_IP = `172.18.0.2`
const OTHER_IP = `172.18.0.9`
const MPA_IP = `172.18.0.5`

function fixture(overrides: Partial<UploadAuthOptions> = {}) {
  const claims: string[] = []
  const videoChecks: { objectKey: string; uploadId: string }[] = []
  const errors: { message: string; error: unknown }[] = []
  const attempts = new Map<string, number>()

  const route = createUploadAuthRoute({
    bucket: BUCKET,
    isTraefikPeer: (peer) => Promise.resolve(peer === TRAEFIK_IP),
    claimAttempt: (stagingKey) => {
      claims.push(stagingKey)
      const count = attempts.get(stagingKey) ?? 0
      if (count >= MAX_UPLOAD_PUT_ATTEMPTS) return Promise.resolve(false)
      attempts.set(stagingKey, count + 1)
      return Promise.resolve(true)
    },
    hasActiveVideoUpload: (objectKey, uploadId) => {
      videoChecks.push({ objectKey, uploadId })
      return Promise.resolve(false)
    },
    logError: (message, error) => errors.push({ message, error }),
    ...overrides,
  })

  async function ask(
    headers: Record<string, string | undefined>,
    peer: string | null = TRAEFIK_IP,
  ): Promise<Response> {
    const cleanHeaders = new Headers()
    for (const [name, value] of Object.entries(headers)) {
      if (value !== undefined) cleanHeaders.set(name, value)
    }
    const env = peer === null ? {} : { remoteAddr: { hostname: peer } }
    return await route.fetch(new Request(`http://seed-api:8000/`, { headers: cleanHeaders }), env)
  }

  return { route, ask, claims, videoChecks, errors, attempts }
}

async function expectEmptyStatus(response: Response, status: number): Promise<void> {
  expect(response.status).toBe(status)
  expect(await response.text()).toBe(``)
}

describe(`upload-auth`, () => {
  it(`allows three staging PUT attempts and refuses the fourth with an empty body`, async () => {
    const { ask, claims } = fixture()
    const key = `${STAGING_PREFIX}${uuidV7()}`
    const headers = { "x-forwarded-method": `PUT`, "x-forwarded-uri": `/${BUCKET}/${key}` }

    await expectEmptyStatus(await ask(headers), 204)
    await expectEmptyStatus(await ask(headers), 204)
    await expectEmptyStatus(await ask(headers), 204)
    await expectEmptyStatus(await ask(headers), 403)
    expect(claims).toEqual([key, key, key, key])
  })

  it(`refuses a staging PUT when claimAttempt rejects a settled, cancelled or unknown upload`, async () => {
    const called: string[] = []
    const { ask } = fixture({
      claimAttempt: (stagingKey) => {
        called.push(stagingKey)
        return Promise.resolve(false)
      },
    })
    const key = `${STAGING_PREFIX}${uuidV7()}`

    await expectEmptyStatus(
      await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": `/${BUCKET}/${key}` }),
      403,
    )
    expect(called).toEqual([key])
  })

  it(`decodes percent-encoded slashes and counts them against the same upload`, async () => {
    const { ask, claims } = fixture()
    const id = uuidV7()
    const key = `${STAGING_PREFIX}${id}`
    const upper = `/${BUCKET}/uploads%2Ftmp%2F${id}`
    const lower = `/${BUCKET}/uploads%2ftmp%2f${id}`

    await expectEmptyStatus(
      await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": `/${BUCKET}/${key}` }),
      204,
    )
    await expectEmptyStatus(
      await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": upper }),
      204,
    )
    await expectEmptyStatus(
      await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": lower }),
      204,
    )
    await expectEmptyStatus(
      await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": upper }),
      403,
    )
    expect(claims).toEqual([key, key, key, key])
  })

  it(`refuses malformed percent-encoding, NUL bytes and missing URI with zero queries`, async () => {
    const { ask, claims, videoChecks } = fixture()
    const badUris = [
      undefined,
      `/${BUCKET}/${STAGING_PREFIX}%ZZ`,
      `/${BUCKET}/${STAGING_PREFIX}abc%00def`,
    ]

    for (const uri of badUris) {
      await expectEmptyStatus(
        await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": uri }),
        403,
      )
    }
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([])
  })

  it(`refuses unknown key prefixes, traversal, double-encoding and wrong buckets with zero queries`, async () => {
    const { ask, claims, videoChecks } = fixture()
    const id = uuidV7()
    const badUris = [
      `/${BUCKET}/attachments/${id}`,
      `/${BUCKET}/pictures/${id}`,
      `/${BUCKET}/../${STAGING_PREFIX}${id}`,
      `/${BUCKET}/uploads%252Ftmp%252F${id}`,
      `/other-bucket/${STAGING_PREFIX}${id}`,
      `/${STAGING_PREFIX}${id}`,
      `/${BUCKET}`,
    ]

    for (const uri of badUris) {
      await expectEmptyStatus(
        await ask({ "x-forwarded-method": `PUT`, "x-forwarded-uri": uri }),
        403,
      )
    }
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([])
  })

  it(`allows an active blog video multipart part PUT with one lookup`, async () => {
    const postId = uuidV7()
    const key = `blog/videos/${postId}/${uuidV7()}.mp4`
    const uploadId = `upload-123`
    const { ask, claims, videoChecks } = fixture({
      hasActiveVideoUpload: (objectKey, id) => {
        videoChecks.push({ objectKey, uploadId: id })
        return Promise.resolve(objectKey === key && id === uploadId)
      },
    })

    await expectEmptyStatus(
      await ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri": `/${BUCKET}/${key}?partNumber=1&uploadId=${uploadId}`,
      }),
      204,
    )
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([{ objectKey: key, uploadId }])
  })

  it(`refuses inactive, mismatched, or malformed blog video part PUTs`, async () => {
    const key = `blog/videos/${uuidV7()}/${uuidV7()}.mp4`
    const { ask, videoChecks } = fixture({
      hasActiveVideoUpload: (objectKey, uploadId) => {
        videoChecks.push({ objectKey, uploadId })
        return Promise.resolve(false)
      },
    })

    await expectEmptyStatus(
      await ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri": `/${BUCKET}/${key}?partNumber=2&uploadId=gone`,
      }),
      403,
    )
    expect(videoChecks).toEqual([{ objectKey: key, uploadId: `gone` }])

    const invalidQueries = [
      ``,
      `?uploadId=abc`,
      `?partNumber=1`,
      `?partNumber=1&uploadId=`,
      `?partNumber=0&uploadId=abc`,
      `?partNumber=-1&uploadId=abc`,
      `?partNumber=1.5&uploadId=abc`,
      `?partNumber=01&uploadId=abc`,
      `?partNumber=1a&uploadId=abc`,
      `?partNumber=1&partNumber=2&uploadId=abc`,
      `?partNumber=1&uploadId=a&uploadId=b`,
    ]
    for (const query of invalidQueries) {
      await expectEmptyStatus(
        await ask({
          "x-forwarded-method": `PUT`,
          "x-forwarded-uri": `/${BUCKET}/${key}${query}`,
        }),
        403,
      )
    }
    expect(videoChecks).toHaveLength(1)
  })

  it(`refuses non-PUT or missing X-Forwarded-Method with zero queries`, async () => {
    const { ask, claims, videoChecks } = fixture()
    const uri = `/${BUCKET}/${STAGING_PREFIX}${uuidV7()}`

    for (const method of [undefined, `GET`, `HEAD`, `POST`, `DELETE`, `put`]) {
      await expectEmptyStatus(
        await ask({ "x-forwarded-method": method, "x-forwarded-uri": uri }),
        403,
      )
    }
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([])
  })

  it(`refuses non-Traefik peers, missing peers and excluded *-mpa hosts with zero queries`, async () => {
    const resolver = {
      resolve: (host: string) =>
        Promise.resolve(
          host === `traefik` ? [TRAEFIK_IP] : host === `seed-mpa` ? [MPA_IP] : [],
        ),
    }
    const isTraefikPeer = createProxyPeers({
      hosts: [`traefik`, `seed-mpa`].filter((host) => !host.endsWith(`-mpa`)),
      resolver,
    })
    const { ask, claims, videoChecks } = fixture({ isTraefikPeer })
    const headers = {
      "x-forwarded-method": `PUT`,
      "x-forwarded-uri": `/${BUCKET}/${STAGING_PREFIX}${uuidV7()}`,
    }

    await expectEmptyStatus(await ask(headers, OTHER_IP), 403)
    await expectEmptyStatus(await ask(headers, MPA_IP), 403)
    await expectEmptyStatus(await ask(headers, null), 403)
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([])

    await expectEmptyStatus(await ask(headers, TRAEFIK_IP), 204)
    expect(claims).toHaveLength(1)
  })

  it(`refuses all requests with zero queries when files are off`, async () => {
    const { ask, claims, videoChecks } = fixture({ bucket: null })
    await expectEmptyStatus(
      await ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri": `/${BUCKET}/${STAGING_PREFIX}${uuidV7()}`,
      }),
      403,
    )
    expect(claims).toEqual([])
    expect(videoChecks).toEqual([])
  })

  it(`fails closed with an empty 503 when the database or peer check throws`, async () => {
    const dbError = new Error(`sensitive connection detail`)
    const staging = fixture({ claimAttempt: () => Promise.reject(dbError) })
    await expectEmptyStatus(
      await staging.ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri": `/${BUCKET}/${STAGING_PREFIX}${uuidV7()}`,
      }),
      503,
    )
    expect(staging.errors).toHaveLength(1)
    expect(staging.errors[0].error).toBe(dbError)

    const video = fixture({ hasActiveVideoUpload: () => Promise.reject(dbError) })
    await expectEmptyStatus(
      await video.ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri":
          `/${BUCKET}/blog/videos/${uuidV7()}/${uuidV7()}.mp4?partNumber=1&uploadId=u1`,
      }),
      503,
    )
    expect(video.errors).toHaveLength(1)
    expect(video.errors[0].error).toBe(dbError)

    const peer = fixture({ isTraefikPeer: () => Promise.reject(dbError) })
    await expectEmptyStatus(
      await peer.ask({
        "x-forwarded-method": `PUT`,
        "x-forwarded-uri": `/${BUCKET}/${STAGING_PREFIX}${uuidV7()}`,
      }),
      503,
    )
    expect(peer.errors).toHaveLength(1)
    expect(peer.errors[0].error).toBe(dbError)
  })
})
