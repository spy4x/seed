import { sitemapXml } from "@spy4x/platform/universal/seo"
import { ADMIN_VIDEO } from "../admin-video.ts"
import { define } from "../utils.ts"
import { ADMIN_HERO } from "./[[lang]]/admin.tsx"
import { HOME_VIDEO, homeVideoText } from "./index.tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"

/** The home page's one-minute demo, in English like the admin video's entry. */
const HOME_VIDEO_TEXT = homeVideoText(siteEnglishText())

/**
 * The home page's demo and the admin panel video, each on its page, so search engines index them.
 * It stays a sitemap of its own, the one `robots.txt` names, so the page sitemap keeps its entries.
 */
export const handler = define.handlers({
  GET(ctx) {
    const origin = ctx.state.webAppOrigin
    const body = sitemapXml([
      {
        url: `${origin}/`,
        videos: [{
          thumbnailUrl: `${origin}${HOME_VIDEO.poster}`,
          title: HOME_VIDEO_TEXT.title,
          description: HOME_VIDEO_TEXT.description,
          contentUrl: `${origin}${HOME_VIDEO.mp4}`,
          duration: HOME_VIDEO.seconds,
          publicationDate: new Date(HOME_VIDEO.uploadDate),
        }],
      },
      {
        url: `${origin}/admin`,
        videos: [{
          thumbnailUrl: `${origin}${ADMIN_VIDEO.poster}`,
          title: ADMIN_HERO.title,
          description: ADMIN_HERO.lead,
          contentUrl: `${origin}${ADMIN_VIDEO.mp4}`,
          duration: ADMIN_VIDEO.seconds,
          publicationDate: new Date(ADMIN_VIDEO.uploadDate),
        }],
      },
    ])
    return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } })
  },
})
