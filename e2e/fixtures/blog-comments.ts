import type { APIRequestContext, Page } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/**
 * Makes a post live and leaves one waiting comment on it per entry of `bodies`, oldest first.
 * `ops` is a page of the admin app with an operator signed in (the browser resolves
 * `admin.localhost`, Node does not, so the admin API is called from the page); `reader` is the API
 * client of a signed-in, non-guest person on the app host. Answers the post's slug.
 */
export async function liveWithWaitingComments(
  ops: Page,
  reader: APIRequestContext,
  appBase: string,
  post: { title: string; coverUrl?: string; coverAlt?: string },
  bodies: readonly string[],
): Promise<string> {
  const postId = uuidV7()
  const slug = `comments-${uuidV7().slice(-12)}`
  const callAdmin = (route: string, data: unknown) =>
    ops.evaluate(async ([route, data]) => {
      const response = await fetch(route, {
        method: `POST`,
        headers: { "content-type": `application/json` },
        body: JSON.stringify(data),
      })
      return { status: response.status, text: await response.text() }
    }, [route, data] as const)
  const created = await callAdmin(`/api/admin/blog/posts`, {
    id: postId,
    ...post,
    slug,
    description: `A post that readers comment on.`,
    bodyMd: `Say what you think below.`,
  })
  if (created.status !== 201) throw new Error(`create post: ${created.status} ${created.text}`)
  const published = await callAdmin(`/api/admin/blog/posts/${postId}/publish`, {
    version: JSON.parse(created.text).post.version,
  })
  if (published.status !== 200) {
    throw new Error(`publish post: ${published.status} ${published.text}`)
  }
  for (const body of bodies) {
    const sent = await reader.post(`${appBase}/api/blog/posts/${slug}/comments`, {
      headers: { origin: appBase, "sec-fetch-site": `same-origin` },
      data: { body },
    })
    if (sent.status() !== 201) throw new Error(`comment: ${sent.status()} ${await sent.text()}`)
  }
  return slug
}
