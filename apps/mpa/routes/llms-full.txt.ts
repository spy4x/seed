import { PUBLISHED_GUIDES } from "../docs-site.ts"
import { define } from "../utils.ts"

/**
 * Every published guide's Markdown in one text, in reading order and one blank line apart
 * (llmstxt.org's `llms-full.txt`), so an assistant reads the docs in one request.
 */
export const handler = define.handlers({
  GET() {
    const body = PUBLISHED_GUIDES.map(({ text }) => text).join(`\n\n`)
    return new Response(body, { headers: { "content-type": `text/plain; charset=utf-8` } })
  },
})
