import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BlogPostNotLiveError, checkBlogPostLive } from "./blog-publish-job.ts"

const SITE = `https://www.example.com`
const POST = {
  id: `post-1`,
  slug: `tips`,
  title: `Tips & "tricks" 'n' <more>`,
  language: `en` as const,
}

/** A fake `fetch` that answers `response` and keeps what it was asked. */
function answering(response: Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  const fetcher = ((url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return Promise.resolve(response)
  }) as typeof fetch
  return { calls, fetcher }
}

describe(`checkBlogPostLive`, () => {
  it(`finds a title the page wrote with HTML entities`, async () => {
    const page = `<h1>Tips &amp; &quot;tricks&quot; &#39;n&#39; &lt;more&gt;</h1>`
    const { fetcher } = answering(new Response(page, { status: 200 }))
    await checkBlogPostLive(POST, SITE, fetcher)
  })

  it(`asks without following redirects, and rejects a redirect even with the title in its body`, async () => {
    const redirect = new Response(
      `<h1>Tips &amp; &quot;tricks&quot; &#39;n&#39; &lt;more&gt;</h1>`,
      {
        status: 301,
        headers: { location: `${SITE}/blog/elsewhere` },
      },
    )
    const { calls, fetcher } = answering(redirect)
    await expect(checkBlogPostLive(POST, SITE, fetcher)).rejects.toBeInstanceOf(
      BlogPostNotLiveError,
    )
    expect(calls).toHaveLength(1)
    expect(calls[0].init?.redirect).toBe(`manual`)
  })
})
