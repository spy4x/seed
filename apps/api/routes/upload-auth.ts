import { Hono } from "hono"
import { type RateLimitContext, serveRemoteAddr } from "@spy4x/platform/rate-limit/hono"
import type { IsProxyPeer } from "@spy4x/server/http/trusted-proxy"
import { STAGING_PREFIX } from "@server/files/files.ts"

const VIDEO_PREFIX = `blog/videos/`
const POSITIVE_INTEGER = /^[1-9]\d*$/

/** Dependencies of {@link createUploadAuthRoute}. */
export interface UploadAuthOptions {
  /** The file store bucket name, or `null` when files are turned off (`FILES=false`). */
  bucket: string | null
  /** Whether the TCP peer is Traefik itself (never `*-mpa` or another neighbour container). */
  isTraefikPeer: IsProxyPeer
  /** Claims one `PUT` attempt for an open staging upload; `false` refuses the request. */
  claimAttempt: (stagingKey: string) => Promise<boolean>
  /** Whether a multipart blog video upload is still open for `objectKey` and `uploadId`. */
  hasActiveVideoUpload: (objectKey: string, uploadId: string) => Promise<boolean>
  /** Logs an unexpected failure server-side; responses never carry error detail. */
  logError: (message: string, error: unknown) => void
}

const empty = (status: 204 | 403 | 503): Response => new Response(null, { status })

/**
 * Traefik `forwardAuth` handler mounted at `/_internal/upload-auth` (outside `/api` and `/ws`).
 * Allows only `PUT` requests forwarded by Traefik itself into the configured bucket: staging
 * uploads claim one atomic attempt from `file_uploads`, and blog video part uploads must match an
 * open `post_video_uploads` row. Fails closed with an empty body on every refusal or error.
 */
export function createUploadAuthRoute(options: UploadAuthOptions): Hono {
  const route = new Hono()
  route.all(`/`, async (c) => {
    const peer = serveRemoteAddr({ req: c.req.raw, env: c.env } as RateLimitContext)
    if (!peer) return empty(403)
    try {
      if (!(await options.isTraefikPeer(peer))) return empty(403)
    } catch (error) {
      options.logError(`error: upload-auth peer check failed`, error)
      return empty(503)
    }

    if (c.req.header(`x-forwarded-method`) !== `PUT`) return empty(403)
    if (!options.bucket) return empty(403)

    const rawUri = c.req.header(`x-forwarded-uri`)
    if (!rawUri) return empty(403)
    const queryAt = rawUri.indexOf(`?`)
    const rawPath = queryAt === -1 ? rawUri : rawUri.slice(0, queryAt)
    const rawQuery = queryAt === -1 ? `` : rawUri.slice(queryAt + 1)
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(rawPath)
    } catch {
      return empty(403)
    }
    if (decodedPath.includes(`\0`)) return empty(403)

    const prefix = `/${options.bucket}/`
    if (!decodedPath.startsWith(prefix)) return empty(403)
    const key = decodedPath.slice(prefix.length)

    if (key.startsWith(STAGING_PREFIX)) {
      try {
        return (await options.claimAttempt(key)) ? empty(204) : empty(403)
      } catch (error) {
        options.logError(`error: upload-auth attempt claim failed`, error)
        return empty(503)
      }
    }

    if (key.startsWith(VIDEO_PREFIX)) {
      const params = new URLSearchParams(rawQuery)
      const uploadIds = params.getAll(`uploadId`)
      const partNumbers = params.getAll(`partNumber`)
      if (
        uploadIds.length !== 1 ||
        partNumbers.length !== 1 ||
        !uploadIds[0] ||
        !POSITIVE_INTEGER.test(partNumbers[0])
      ) {
        return empty(403)
      }
      try {
        return (await options.hasActiveVideoUpload(key, uploadIds[0])) ? empty(204) : empty(403)
      } catch (error) {
        options.logError(`error: upload-auth video upload check failed`, error)
        return empty(503)
      }
    }

    return empty(403)
  })
  return route
}
