import type { APIRequestContext, Page } from "@playwright/test"
import { expect } from "@playwright/test"
import { Buffer } from "node:buffer"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/**
 * A 734-byte WebM that plays: two seconds of a blue 16 x 16 frame, made with ffmpeg and libvpx-vp9.
 * It is WebM because the browser Playwright drives has no H.264.
 */
export const WEBM = Buffer.from(
  `GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAKuEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEiTbuMU6uEHFO7a1OsggKG7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECfQAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAvrwgDgkLCBELqBEJqBAlWwhFW5gQFV7oEA7AEAAAAAAAACAAASVMNn1HNz0WPAi2PFiAAAAAAAAAABZ8icRaOHRU5DT0RFUkSHj0xhdmMgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnVBBeeBAKOrgQAAgIJJg0IAAPAA9gA4JBwYQgAAMGAAABC///w6xP////+frH///22QAKOTgQDIAIYAQJKcAElAAAMgAABCQKOTgQGQAIYAQJKcAErAAAMgAABCQKOTgQJYAIYAQJKcAEnAAAMgAABCQKOTgQMgAIYAQJKcAEigAAMgAABCQKOrgQPogIJJg0IAAPAA9gA4JBwYQgAAMGAAABC///w6xP////+frH///22QAKOTgQSwAIYAQJKcAEeAAAMgAABCQKOTgQV4AIYAQJKcAEbgAAMgAABCQKOTgQZAAIYAQJKcAEZAAAMgAABCQKOTgQcIAIYAQJKcAEXAAAMgAABCQBxTu2uju4+zgQC3iveBAfGCAXvwgQO7kLOCA+i3iveBAfGCAXvwgYQ=`,
  `base64`,
)

/**
 * Calls the admin API from the admin page, because the browser resolves `admin.localhost` and
 * the CI container's Node resolver does not. With `secret`, the call sends only the upload token
 * and no cookie, as `video:send` does; without it, the operator's session.
 */
export async function callAdmin(
  page: Page,
  method: string,
  route: string,
  body?: unknown,
  secret?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  return await page.evaluate(async ({ method, route, body, secret }) => {
    const response = await fetch(route, {
      method,
      credentials: secret ? `omit` : `same-origin`,
      headers: {
        ...(body === undefined ? {} : { "content-type": `application/json` }),
        ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, json: text ? JSON.parse(text) : {} }
  }, { method, route, body, secret })
}

/**
 * Sends a one-part WebM cut of `kind` to `postId` with a new upload token, as `video:send` would,
 * and answers the token. `password` is the signed-in operator's, which making a token asks for.
 */
export async function sendCut(
  page: Page,
  request: APIRequestContext,
  postId: string,
  password: string,
  kind: `video` | `short` = `video`,
): Promise<string> {
  const token = await callAdmin(page, `POST`, `/api/admin/blog/upload-tokens`, {
    name: `Studio ${uuidV7().slice(-6)}`,
    expiresInDays: 30,
    password,
  })
  expect(token.status, JSON.stringify(token.json)).toBe(201)
  const secret = token.json.secret as string
  const uploads = `/api/admin/blog/posts/${postId}/videos/${kind}/uploads`
  const started = await callAdmin(
    page,
    `POST`,
    uploads,
    { contentType: `video/webm`, size: WEBM.length },
    secret,
  )
  expect(started.status, JSON.stringify(started.json)).toBe(201)
  const uploadId = started.json.uploadId as string
  const parts = await callAdmin(page, `GET`, `${uploads}/${uploadId}/parts`, undefined, secret)
  expect(parts.status, JSON.stringify(parts.json)).toBe(200)
  const missing = parts.json.missing as { partNumber: number; url: string }[]
  expect(missing).toHaveLength(1)
  // The signed URL names the store's public host on app.localhost, which Node resolves.
  const put = await request.put(missing[0].url, { data: WEBM })
  expect(put.ok(), await put.text()).toBe(true)
  const done = await callAdmin(page, `POST`, `${uploads}/${uploadId}/complete`, {}, secret)
  expect(done.status, JSON.stringify(done.json)).toBe(200)
  return secret
}

/** The titles a review suggests, the last as long as a title may be. */
export const TITLES = [
  `Forms that never lose what you typed`,
  `Save a draft as you go`,
  `Build a form that saves every draft, shows every error at once and works before any script has run`,
]

/**
 * Sends `names` as thumbnail candidates of the first cut of `postId`'s video with the upload token,
 * as `video:send` would: each a PNG frame of its own colour with its name on it.
 */
export async function sendCandidates(
  page: Page,
  postId: string,
  secret: string,
  names: string[],
): Promise<void> {
  const statuses = await page.evaluate(async ({ postId, secret, names }) => {
    const statuses: number[] = []
    for (const [index, name] of names.entries()) {
      const canvas = new OffscreenCanvas(640, 360)
      const draw = canvas.getContext(`2d`)!
      draw.fillStyle = `hsl(${(index * 75 + 200) % 360} 55% 35%)`
      draw.fillRect(0, 0, 640, 360)
      draw.fillStyle = `white`
      draw.font = `bold 72px sans-serif`
      draw.textAlign = `center`
      draw.fillText(name, 320, 200)
      const response = await fetch(
        `/api/admin/blog/posts/${postId}/videos/video/thumbnail-candidates/${name}?cutVersion=1`,
        {
          method: `PUT`,
          credentials: `omit`,
          headers: { authorization: `Bearer ${secret}`, "content-type": `image/png` },
          body: await canvas.convertToBlob({ type: `image/png` }),
        },
      )
      statuses.push(response.status)
    }
    return statuses
  }, { postId, secret, names })
  expect(statuses).toEqual(names.map(() => 200))
}

/** One passage of a review: its words, and why the editor removed it. */
export interface Passage {
  text: string
  cut?: { reason: `silence` | `filler` | `retake` | `off-topic`; note?: string }
}

/**
 * Sends the review of the first cut of `postId`'s video: `words`, `keeps` and `cuts`, with the first
 * chapter, the three titles and the one Short that a request for changes needs. The Short is the
 * first 50 seconds, so 30 to 55 of them must be left after the cuts.
 */
export async function sendReview(
  page: Page,
  postId: string,
  secret: string,
  review: { recordingSeconds: number; words: unknown[]; keeps: unknown[]; cuts: unknown[] },
): Promise<void> {
  const sent = await callAdmin(
    page,
    `PUT`,
    `/api/admin/blog/posts/${postId}/videos/video/review`,
    {
      cutVersion: 1,
      review: {
        ...review,
        chapters: [{ start: 0, title: `Welcome` }],
        shorts: [{
          start: 0,
          end: Math.min(review.recordingSeconds, 50),
          title: `A form that never loses a word`,
        }],
        titles: TITLES,
      },
    },
    secret,
  )
  expect(sent.status, JSON.stringify(sent.json)).toBe(200)
}

/**
 * A long, realistic review: about sixty sentences, all four reasons, a long note, one word with
 * no break in it and one sentence in another script.
 */
export function longReview() {
  const kept: Passage[] = [
    `Welcome back, today we build a form that never loses what you typed.`,
    `Start with a plain HTML form, because it already works without any script.`,
    `Then we add the part that saves a draft as you go.`,
    `The server answers with every field that failed, all at once.`,
    `Notice that the button stays in place while the request is on its way.`,
  ].map((text) => ({ text }))
  const removed: Passage[] = [
    { text: `Um, so, like,`, cut: { reason: `filler` } },
    {
      text: `Then we add the part that saves. No, let me say that again.`,
      cut: {
        reason: `retake`,
        note: `Said again right after, more clearly. The second take names the draft, ` +
          `keeps the pace and does not stumble over the word "idempotent" the way this one does.`,
      },
    },
    { text: `By the way, my coffee machine broke this morning.`, cut: { reason: `off-topic` } },
    { text: `Hmm.`, cut: { reason: `silence` } },
  ]
  const passages: Passage[] = Array.from({ length: 12 }, (_, round) => [
    ...kept,
    removed[round % removed.length],
  ]).flat()
  // The long note comes early, so a removed row shows without scrolling the transcript.
  passages.splice(1, 0, removed[1], {
    text: `The setting is called ${`supercalifragilistic`.repeat(4)} in the file.`,
  }, { text: `هذه جملة عربية في منتصف النص.` })

  const words: { text: string; start: number; end: number }[] = []
  const keeps: { start: number; end: number }[] = []
  const cuts: { start: number; end: number; reason: string; note?: string }[] = []
  let at = 0
  for (const { text, cut } of passages) {
    const start = at
    for (const word of text.split(` `)) {
      words.push({ text: word, start: at, end: at + 0.3 })
      at += 0.4
    }
    if (cut) cuts.push({ start, end: at, ...cut })
    else keeps.push({ start, end: at })
  }
  return { recordingSeconds: Math.ceil(at), words, keeps, cuts }
}
