// Seed's own site: see docs/start-a-product.md
/**
 * The admin panel video, as the website describes it: one source for the line under the player,
 * its `aria-label`, the JSON-LD and sitemap `duration`, the `/features` link and the transcript.
 * `deno task video:admin` (`docs/screenshots/admin-video.ts`) records the files and prints their
 * length and sizes; a new recording updates this module in the same change.
 *
 * The videos are in `media/video/` (served by `routes/video/[file].ts` through `video-files.ts`),
 * the posters (960 and 1920 px wide) and the 1280 px still in `static/video/`.
 */
export const ADMIN_VIDEO = {
  webm: `/video/admin-panel.webm`,
  mp4: `/video/admin-panel.mp4`,
  /** The Dashboard, without the pointer, for the JSON-LD and the video sitemap. */
  poster: `/video/admin-panel-poster-1920.webp`,
  /**
   * The same frame at 960 px, the player's poster on `/admin`: the `poster` attribute takes one
   * file, and a phone should not load the 1920 px one. Chromium paints a `<video>` without
   * `poster` opaque, so an `<img>` behind it cannot show a smaller file by `srcset`.
   */
  playerPoster: `/video/admin-panel-poster-960.webp`,
  /** A still of the Users list, cropped to its first five people: the picture on `/features`. */
  still: `/video/admin-panel-users-1280.webp`,
  stillSize: { width: 1280, height: 800 },
  width: 1920,
  height: 1200,
  /** The length, rounded to whole seconds. */
  seconds: 56,
  /** The MP4's size, as the download link names it. */
  mp4Size: `4 MB`,
  /** When the recording was published, with its timezone, for the JSON-LD and the sitemap. */
  uploadDate: `2026-12-23T17:57:00+07:00`,
  /** What the video shows, one sentence per shot, for a reader who cannot watch it. */
  transcript: [
    `A title card: "Seed's admin panel, built for support work."`,
    `The Dashboard shows the last 30 days: people, new sign-ups, who is active, groups, notes, guest accounts and retention, then scrolls down and zooms in on the chart of active people per day.`,
    `On Users, the operator types "hartley" into the search of the filter bar. The list narrows to three people, Claire Hartley among them.`,
    `Claire Hartley's page opens. Its Sessions tab lists her two signed-in devices: Firefox on Windows and Safari on iPhone.`,
    `The operator chooses "End all". A dialog asks them to confirm; they confirm with "End all sessions", and the list empties.`,
    `The audit log's newest row reads "Sessions ended", about Claire Hartley, done by the operator.`,
    `Billing shows €477.00 a month from seven paying groups, one of them past due. The operator opens Running club, whose history shows a refunded payment with the operator's note.`,
    `Newsletter shows 90 subscribers, 44 who joined in the last 30 days, 3 issues sent and a chart of the list growing.`,
    `Blog lists the newest posts with their sharing status: a scheduled one, a draft, and published ones in English, Japanese, Portuguese and Spanish.`,
    `Jobs lists the work the server does in the background, such as password reset emails that are done and scheduled jobs, with each run's attempts.`,
    `System says everything is working: the database, the cache, the file store and the job queue are all OK. It then zooms in on the API's build: version main, commit a4dc3b9a8dc7.`,
    `An end card: "Free and MIT-licensed. The code is on GitHub."`,
  ],
} as const

/** The video's length as ISO 8601, such as `PT45S`, for its JSON-LD. */
export const ADMIN_VIDEO_DURATION = `PT${ADMIN_VIDEO.seconds}S`
