import { ADMIN_VIDEO } from "../admin-video.ts"
import { define } from "../utils.ts"
import { ADMIN_HERO } from "./[[lang]]/admin.tsx"
import { HOME_VIDEO, homeVideoText } from "./index.tsx"
import { siteEnglishText } from "@ui/site-text.ts"

/** The home page's one-minute demo, in English like the admin video's entry. */
const HOME_VIDEO_TEXT = homeVideoText(siteEnglishText())

/** Escapes the five characters XML gives a meaning to. */
function xml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

/**
 * The home page's demo and the admin panel video, each on its page, so search engines index them. It is a sitemap of its own
 * because the page sitemap's builder writes plain `loc` and `lastmod` entries only.
 */
export const handler = define.handlers({
  GET(ctx) {
    const origin = ctx.state.webAppOrigin
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ` +
      `xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n` +
      `  <url><loc>${origin}/</loc><video:video>` +
      `<video:thumbnail_loc>${origin}${HOME_VIDEO.poster}</video:thumbnail_loc>` +
      `<video:title>${xml(HOME_VIDEO_TEXT.title)}</video:title>` +
      `<video:description>${xml(HOME_VIDEO_TEXT.description)}</video:description>` +
      `<video:content_loc>${origin}${HOME_VIDEO.mp4}</video:content_loc>` +
      `<video:duration>${HOME_VIDEO.seconds}</video:duration>` +
      `<video:publication_date>${HOME_VIDEO.uploadDate}</video:publication_date>` +
      `</video:video></url>\n` +
      `  <url><loc>${origin}/admin</loc><video:video>` +
      `<video:thumbnail_loc>${origin}${ADMIN_VIDEO.poster}</video:thumbnail_loc>` +
      `<video:title>${xml(ADMIN_HERO.title)}</video:title>` +
      `<video:description>${xml(ADMIN_HERO.lead)}</video:description>` +
      `<video:content_loc>${origin}${ADMIN_VIDEO.mp4}</video:content_loc>` +
      `<video:duration>${ADMIN_VIDEO.seconds}</video:duration>` +
      `<video:publication_date>${ADMIN_VIDEO.uploadDate}</video:publication_date>` +
      `</video:video></url>\n</urlset>\n`
    return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } })
  },
})
