import { define } from "../../../utils.ts"
import { seedPostFiles } from "../../../seed-post-files.ts"

/**
 * The covers of Seed's own posts (`apps/mpa/blog-covers.ts`), `<slug>.svg` in
 * `libs/server/blog/seed-posts/covers/`; a product that has not redrawn its covers yet keeps
 * `<slug>.webp`, `<slug>-960.webp` and `<slug>-640.webp`. The source (`routes/blog/covers/`) and the build
 * (`dist/server/assets/`) sit at the same depth, so the path holds in both.
 */
export const COVERS = await seedPostFiles(
  new URL(`../../../../../libs/server/blog/seed-posts/covers/`, import.meta.url),
  `svg`,
  `webp`,
)

export const handler = define.handlers({
  GET: (ctx) => COVERS.serve(ctx.req, ctx.params.file),
})
