/// <reference lib="deno.ns" />
/**
 * Asks a candidate release the readiness questions from inside its own network and prints the
 * answers as JSON. `staged-release.ts` runs it in the candidate API's container and judges them.
 *
 * @module
 */

/** The candidate's addresses, and the article that must be there. */
export interface ProbeRequest {
  api: string
  mpa?: string
  spa?: string
  article?: string
}

/** One answer; status 0 when there was none. */
export interface Answer {
  status: number
  body: string
}

export interface Probe {
  health: Answer
  posts: Answer
  /** The article checked: the requested one, else the newest. */
  article?: { slug: string; status: number; title: string }
  home?: Answer
  page?: Answer
  spa?: Answer
  config?: Answer
}

export async function probe(
  request: ProbeRequest,
  fetcher: typeof fetch = fetch,
): Promise<Probe> {
  const get = async (url: string): Promise<Answer> => {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(20_000) })
      return { status: response.status, body: await response.text() }
    } catch {
      return { status: 0, body: `` }
    }
  }
  const health = await get(`${request.api}/api/health`)
  const posts = await get(`${request.api}/api/blog/posts`)
  const result: Probe = {
    health: { status: health.status, body: `` },
    posts: { status: posts.status, body: `` },
  }
  const slug: string | undefined = request.article ??
    (posts.status === 200 ? JSON.parse(posts.body).posts[0]?.slug : undefined)
  if (slug) {
    const path = encodeURIComponent(slug)
    const { status, body } = await get(`${request.api}/api/blog/posts/${path}`)
    // A moved article answers 200 without a post.
    const post = status === 200 ? JSON.parse(body).post : undefined
    result.article = {
      slug,
      status: status === 200 && !post ? 404 : status,
      title: post?.title ?? ``,
    }
    if (request.mpa) result.page = await get(`${request.mpa}/blog/${path}`)
  }
  if (request.mpa) result.home = { ...await get(`${request.mpa}/`), body: `` }
  if (request.spa) {
    result.spa = { ...await get(`${request.spa}/`), body: `` }
    result.config = await get(`${request.spa}/config.json`)
  }
  return result
}

if (import.meta.main) {
  console.log(JSON.stringify(await probe(JSON.parse(Deno.args[0]))))
}
