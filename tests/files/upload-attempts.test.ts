/// <reference lib="deno.ns" />
/**
 * Traefik forwardAuth upload-attempt enforcement against a real Traefik 3.7.13 and Garage v2.4.1:
 * `deno task test:files` (tests/files/run.sh) starts both containers and runs this file. Run alone
 * without it, every test fails on the missing settings instead of skipping.
 */
import { expect } from "@std/expect"
import { Hono } from "hono"
import { FileRefusal, fileRule, s3FileStore, STAGING_PREFIX } from "@server/files/files.ts"
import { MAX_UPLOAD_PUT_ATTEMPTS } from "@server/files/upload-ledger.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createUploadAuthRoute } from "../../apps/api/routes/upload-auth.ts"

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`${name} is not set: run this file with deno task test:files`)
  return value
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 1, 2])
const images = fileRule([`image/png`], 1024)

async function put(url: string, contentType: string, body: Uint8Array): Promise<number> {
  const response = await fetch(url, {
    method: `PUT`,
    headers: { "content-type": contentType },
    body: body.slice(),
  })
  await response.body?.cancel()
  return response.status
}

function store() {
  return s3FileStore({
    endpoint: setting(`S3_ENDPOINT`),
    publicEndpoint: setting(`TRAEFIK_ENDPOINT`),
    region: setting(`S3_REGION`),
    bucket: setting(`S3_BUCKET`),
    accessKeyId: setting(`S3_ACCESS_KEY_ID`),
    secretAccessKey: setting(`S3_SECRET_ACCESS_KEY`),
  })
}

Deno.test("Traefik enforces attempt limits, skips forwardAuth on reads, and fails closed", async () => {
  const bucket = setting(`S3_BUCKET`)
  const authPort = Number(setting(`AUTH_PORT`))
  const attempts = new Map<string, number>()
  const settled = new Set<string>()
  const activeVideos = new Map<string, string>()
  const authCalls: { method: string | null; uri: string | null }[] = []
  let failDb = false

  const route = createUploadAuthRoute({
    bucket,
    // The test harness binds the host loopback gateway that Traefik connects from.
    isTraefikPeer: () => Promise.resolve(true),
    claimAttempt: (stagingKey) => {
      if (failDb) return Promise.reject(new Error(`database unavailable`))
      if (settled.has(stagingKey)) return Promise.resolve(false)
      const count = attempts.get(stagingKey) ?? 0
      if (count >= MAX_UPLOAD_PUT_ATTEMPTS) return Promise.resolve(false)
      attempts.set(stagingKey, count + 1)
      return Promise.resolve(true)
    },
    hasActiveVideoUpload: (objectKey, uploadId) => {
      if (failDb) return Promise.reject(new Error(`database unavailable`))
      return Promise.resolve(activeVideos.get(objectKey) === uploadId)
    },
    logError: () => {},
  })

  const authApp = new Hono().route(`/_internal/upload-auth`, route)
  const server = Deno.serve(
    { hostname: `0.0.0.0`, port: authPort, onListen: () => {} },
    (req, info) => {
      authCalls.push({
        method: req.headers.get(`x-forwarded-method`),
        uri: req.headers.get(`x-forwarded-uri`),
      })
      return authApp.fetch(req, { remoteAddr: info.remoteAddr })
    },
  )

  const files = store()
  const confirmedKeys: string[] = []
  let closed = false
  try {
    // 1. Sign once: 3 PUTs succeed, 4th is refused with 403 by forwardAuth.
    const first = await files.signUpload(images, { contentType: `image/png`, size: PNG.length })
    if (!first.success) throw new Error(`refused: ${first.error}`)
    authCalls.length = 0
    expect(await put(first.output.url, `image/png`, PNG)).toBe(200)
    expect(await put(first.output.url, `image/png`, PNG)).toBe(200)
    expect(await put(first.output.url, `image/png`, PNG)).toBe(200)
    expect(await put(first.output.url, `image/png`, PNG)).toBe(403)
    expect(authCalls).toHaveLength(4)
    expect(attempts.get(first.output.stagingKey)).toBe(MAX_UPLOAD_PUT_ATTEMPTS)

    // 2. Confirm + GET download bypasses forwardAuth and keeps security response headers.
    const confirmedKey = `test/${uuidV7()}.png`
    confirmedKeys.push(confirmedKey)
    expect(
      await files.confirmUpload(first.output.stagingKey, confirmedKey, {
        contentType: `image/png`,
        size: PNG.length,
      }),
    ).toEqual({ success: true, output: { contentType: `image/png`, size: PNG.length } })
    settled.add(first.output.stagingKey)

    authCalls.length = 0
    const downloadUrl = await files.signDownload(confirmedKey, {
      contentType: `image/png`,
      filename: `a.png`,
    })
    const download = await fetch(downloadUrl)
    expect(download.status).toBe(200)
    expect(download.headers.get(`content-security-policy`)).toBe(`sandbox; default-src 'none'`)
    expect(download.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(PNG)
    expect(authCalls).toEqual([])

    // 3. PUT after confirm is refused.
    const second = await files.signUpload(images, { contentType: `image/png`, size: PNG.length })
    if (!second.success) throw new Error(`refused: ${second.error}`)
    const secondKey = `test/${uuidV7()}.png`
    confirmedKeys.push(secondKey)
    expect(await put(second.output.url, `image/png`, PNG)).toBe(200)
    expect(
      await files.confirmUpload(second.output.stagingKey, secondKey, {
        contentType: `image/png`,
        size: PNG.length,
      }),
    ).toEqual({ success: true, output: { contentType: `image/png`, size: PNG.length } })
    settled.add(second.output.stagingKey)
    expect(await put(second.output.url, `image/png`, PNG)).toBe(403)

    // 4. Encoded slash path (`uploads%2Ftmp%2F`) is decoded and counted against the same upload.
    const third = await files.signUpload(images, { contentType: `image/png`, size: PNG.length })
    if (!third.success) throw new Error(`refused: ${third.error}`)
    const encodedUrl = third.output.url.replace(
      `/${STAGING_PREFIX}`,
      `/uploads%2Ftmp%2F`,
    )
    expect(encodedUrl).not.toBe(third.output.url)
    authCalls.length = 0
    await put(encodedUrl, `image/png`, PNG)
    expect(authCalls).toHaveLength(1)
    expect(attempts.get(third.output.stagingKey)).toBe(1)
    await files.delete(third.output.stagingKey)

    // 5. Blog video multipart part PUT succeeds while open and is refused once aborted.
    const videoKey = `blog/videos/${uuidV7()}/${uuidV7()}.mp4`
    const uploadId = await files.startMultipart(videoKey, `video/mp4`)
    activeVideos.set(videoKey, uploadId)
    const partUrl = await files.signPart(videoKey, uploadId, 1)
    const part = new Uint8Array(128)
    part.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
    expect(await put(partUrl, `application/octet-stream`, part)).toBe(200)
    activeVideos.delete(videoKey)
    expect(await put(partUrl, `application/octet-stream`, part)).toBe(403)
    await files.abortMultipart(videoKey, uploadId)

    // 6. Failing forwardAuth (503) refuses PUT and writes nothing.
    const fourth = await files.signUpload(images, { contentType: `image/png`, size: PNG.length })
    if (!fourth.success) throw new Error(`refused: ${fourth.error}`)
    failDb = true
    const dbDownStatus = await put(fourth.output.url, `image/png`, PNG)
    expect(dbDownStatus).toBe(503)
    expect(
      await files.confirmUpload(fourth.output.stagingKey, `test/${uuidV7()}.png`, {
        contentType: `image/png`,
        size: PNG.length,
      }),
    ).toEqual({ success: false, error: FileRefusal.Missing })

    // 7. Unreachable forwardAuth refuses PUT and writes nothing.
    failDb = false
    await server.shutdown()
    closed = true
    const downStatus = await put(fourth.output.url, `image/png`, PNG)
    expect(downStatus).toBeGreaterThanOrEqual(500)
    expect(
      await files.confirmUpload(fourth.output.stagingKey, `test/${uuidV7()}.png`, {
        contentType: `image/png`,
        size: PNG.length,
      }),
    ).toEqual({ success: false, error: FileRefusal.Missing })
  } finally {
    if (!closed) await server.shutdown()
    for (const key of confirmedKeys) await files.delete(key).catch(() => {})
  }
})
