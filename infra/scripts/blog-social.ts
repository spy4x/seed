/// <reference lib="deno.ns" />
/**
 * Prints the LinkedIn, Telegram and X texts of one of Seed's own posts (#733), for the owner to
 * paste once the post is live: `deno task blog:social <slug>`. The words come from the post's file
 * (`libs/server/blog/seed-posts/<slug>.md`); `socialTexts` says how each text is built.
 *
 * @module
 */
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { processEnv } from "@spy4x/platform/server/process"
import { readSeedPosts } from "../../libs/server/blog/seed-posts.ts"
import { socialTexts } from "../../libs/server/blog/social-texts.ts"
import { readSiteUrl } from "../../libs/server/subscribers/subscribers.ts"

const slug = Deno.args[0]
if (!slug) {
  console.error(`Usage: deno task blog:social <slug>`)
  Deno.exit(2)
}
/** The website the posts live on, from `MPA_DOMAIN`, as the website and the API read it. */
let origin: string | null
try {
  origin = readSiteUrl(processEnv, `prod`)
} catch (error) {
  console.error((error as Error).message)
  Deno.exit(2)
}
if (!origin) {
  console.error(
    `Set MPA_DOMAIN to the website's host, such as MPA_DOMAIN=www.example.com deno task blog:social ${slug}`,
  )
  Deno.exit(2)
}
const post = (await readSeedPosts(denoFileSystem)).find(({ fields }) => fields.slug === slug)
if (!post) {
  console.error(`No post file has the slug ${slug}.`)
  Deno.exit(1)
}
const texts = socialTexts(post.fields, origin)
for (
  const [channel, text] of [[`LinkedIn`, texts.linkedin], [`Telegram`, texts.telegram], [
    `X`,
    texts.x,
  ]]
) {
  console.log(`--- ${channel} ---\n${text}\n`)
}
