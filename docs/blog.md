# The blog

Operators write posts in the admin app; the public website shows the published ones. A post is a
**draft**, **scheduled** for a time, or **published**. Posts live in Postgres (`blog_posts`).

## Posts kept as files

A product can also keep its posts as Markdown files in `libs/server/blog/seed-posts/`
([format](../libs/server/blog/seed-posts/README.md)): delete Seed's own posts first, or they are
published as yours, then set `BLOG_POST_FILES=true` in your own production env file. It is off by
default, so people who self-host your product do not get your marketing posts.

Moving a file's `date` earlier publishes and mails the post at the new time. A date over 7 days
past publishes it without mailing ([The newsletter send](#the-newsletter-send)).

A post deleted in the admin app comes back at the next start until its file is removed too; a
mailed one is not mailed again.

## Where it lives

| Where                                                                                                                                                 | What                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/domain/blog/+lib.ts`                                                                                                                            | Shapes, limits, request schemas, field checks, errors, audit kinds.                                                                                                           |
| `libs/server/blog/postgres-blog-repository.ts`                                                                                                        | The admin's reads and writes, each write with its audit row in one transaction.                                                                                               |
| `libs/server/blog/public-blog.ts`                                                                                                                     | The website's reads: live posts only.                                                                                                                                         |
| `libs/server/blog/blog-publish-job.ts`                                                                                                                | The `blog.publish` job (registered in `JOBS`), and `queueDueBlogJobs`, which the hourly `blog.publish-due` job and the worker's start call.                                   |
| `libs/server/blog/blog-crosspost-job.ts`                                                                                                              | The `blog.crosspost` job, which copies a live post to Dev.to once ([below](#the-devto-cross-post)).                                                                           |
| `libs/domain/blog/sharing.ts`, `libs/domain/blog/share-jobs.ts`, `libs/server/blog/postgres-sharing-repository.ts`                                    | Sharing channels, each post's checklist and its results ([below](#sharing-channels)).                                                                                         |
| `libs/server/blog/blog-share-results-job.ts`                                                                                                          | The hourly `blog.share-results` job, which reads each posted copy's numbers, and the one-off `blog.share-read` ([below](#sharing-results)).                                   |
| `libs/server/blog/social-texts.ts`                                                                                                                    | The LinkedIn, Telegram and X texts of a post, printed by `deno task blog:social` ([below](#channel-texts)).                                                                   |
| `apps/mpa/blog-covers.ts`, `apps/mpa/screenshots/blog-og.ts`                                                                                          | Covers as the pages draw them, and the link-preview cards of Seed's own posts ([below](#covers-and-link-previews)).                                                           |
| `libs/domain/blog/images.ts`, `libs/server/blog/blog-images.ts`, `apps/api/routes/admin/blog-images.ts`                                               | Images in a post: their types and addresses, storing and reading them, and the admin's upload and preview routes ([below](#images-in-a-post)).                                |
| `libs/ui/admin/blog-image.tsx`, `apps/mpa/routes/blog/images/`                                                                                        | The editor's "Insert image" dialog, and the website's address of each image.                                                                                                  |
| `libs/server/blog/blog-indexnow-job.ts`                                                                                                               | The `blog.indexnow` job, which tells search engines about a post ([below](#indexnow)).                                                                                        |
| `libs/server/blog/render.ts`                                                                                                                          | Markdown to safe HTML and the reading time. The only place a body is rendered.                                                                                                |
| `libs/domain/blog/figures.ts`                                                                                                                         | The check of a figure tag against the figures that exist, and the figures' ids.                                                                                               |
| `libs/ui/blog/islands/`                                                                                                                               | The interactive figures a post can hold, one file per tag ([below](#interactive-figures)).                                                                                    |
| `libs/ui/blog/post-figures.tsx`                                                                                                                       | The folder's registry, and a body's figures resolved for the page, the feed and the admin.                                                                                    |
| `apps/mpa/body-pictures.ts`                                                                                                                           | Adds `width` and `height` to a body's `/shots/` pictures, read from the files, so the text under one does not jump.                                                           |
| `libs/server/blog/seed-posts.ts`, `seed-posts/`                                                                                                       | Seed's own posts as Markdown files, loaded in demo mode and by `deno task db:seed` ([demo.md](demo.md#seeds-own-blog-posts)), or a product's ([above](#posts-kept-as-files)). |
| `apps/api/routes/admin/blog.ts`                                                                                                                       | `/api/admin/blog/*`, behind the operator gate.                                                                                                                                |
| `libs/domain/blog/videos.ts`, `apps/api/services/blog-videos.ts`, `apps/api/services/blog-upload-tokens.ts`                                           | A post's video and Short, and the upload tokens that send them ([below](#videos)).                                                                                            |
| `libs/domain/blog/video-edit-list.ts`                                                                                                                 | The edit list of a requested change to a cut, with the limits `video:cut` shares ([below](#approval)).                                                                        |
| `libs/server/blog/post-video-sends.ts`, `libs/server/blog/blog-video-send-job.ts`, `apps/api/routes/admin/blog-video-approval.ts`                     | A video's approval, its sends and the `blog.video-send` job ([below](#approval)).                                                                                             |
| `apps/admin/src/modules/blog/`                                                                                                                        | The admin pages: the list (`/blog`), the editor (`/blog/new`, `/blog/:id`), the channels (`/blog/channels`) and a post's sharing page (`/blog/:id/sharing`).                  |
| `libs/ui/admin/blog-*.tsx`                                                                                                                            | Their screens: the list, the editor and its dialogs.                                                                                                                          |
| `apps/api/routes/blog.ts`                                                                                                                             | `/api/blog/*`, public: `posts?topic=`, `posts/:slug`, `topics`, `feed`.                                                                                                       |
| `libs/domain/blog/comments.ts`, `libs/server/blog/postgres-comments.ts`, `apps/api/routes/blog-comments.ts`, `apps/api/routes/admin/blog-comments.ts` | Comments under posts ([below](#comments)).                                                                                                                                    |
| `apps/mpa/routes/[[lang]]/blog/`, `apps/mpa/blog.ts`                                                                                                  | The public pages, below.                                                                                                                                                      |

## The life of a post

- **Publish now** makes the post live at once. **Schedule** sets `publish_at` and queues a
  `blog.publish` job for that time; the job publishes it, which can be a few minutes late while a
  long newsletter send runs ([jobs.md](jobs.md#lanes)). Moving the time or unscheduling leaves
  the old job in place: when it runs it finds the post not due, or a draft, and does nothing.
- In the admin's Jobs module, **Run now** on a scheduled post's job publishes nothing early: the
  run finds the post not due and queues the job for the post's time again, unless another run
  waits that would run by that time. **Cancel** is refused for `blog.publish`; Unschedule on the
  Blog page stops a post.
- **A given-up job is queued again.** Every hour, at minute 29 (UTC), the `blog.publish-due` job
  queues a new `blog.publish` job for a scheduled post that has none waiting, and for a post that
  went live in the last 7 days whose latest run was given up. The worker's start does the same, and
  also queues one for a live post whose newsletter or Dev.to copy still waits.
- `published_at` is set the first time a post goes live and never moves, so unpublishing and
  publishing again keeps the date readers saw. From then on the slug is locked; **Change URL**
  changes it, and the old address redirects to the new one ([below](#old-addresses)).
- Saving a published post with **Significant update** sets `content_updated_at`, shown as
  "Updated" and used by the sitemap and the feed.
- Every write names the version the operator saw. A stale one gets 409 with the current version.
  Each write locks the post, so two operators acting at once are served one after the other.
- Every operator action writes one `audit_events` row (`blog.post_*`) on the operator, shown in
  the audit log.

## Languages and translations

Every post has a `language`, one the website serves (`SITE_LANGUAGES`), and may name the
post it translates in `translation_of` (#527). A translation names the original, never another
translation, and in another language; a post has at most one translation per language. The
editor's Language and "Translation of" fields set both; anything else is refused with
`TRANSLATION_INVALID`. A save that leaves out `language` or `translationOf` keeps the post's own
(#530). The check reads the original under a share lock, so two saves at once cannot build a chain
of translations. Deleting the original keeps its translations linked: the one in the main
language, else the oldest, becomes the original, and the others translate it (#530). Changing a
published post's language moves its address; the editor says where, and the old address
redirects there.

Two checksummed migrations describe old behaviour. Since `2026_12_13_0002_blog_slug_redirects.sql`,
Change URL redirects old links despite the comment in `2026_11_30_0001_blog_posts.sql`. The
independent posts described in `2026_12_10_0001_blog_language.sql` now stay linked as above. A save
locks the original before its translation. Deleting the original records each changed post's old
and new `translationOf` in the audit log, including the new original's null link (#2261).

A post lives at its own language's address: `/blog/<slug>` in the main language,
`/<language>/blog/<slug>` in any other (`blogPostPath`). Its address in another language answers 301
to that one. Slugs are unique across languages.

## Old addresses

A post that has been live keeps every slug it had before **Change URL** (#418), so links already
shared, indexed or mailed in a newsletter keep working. `/blog/<old>` and `/<language>/blog/<old>`
answer 301 to the post's current address, in its own language.

- `blog_slug_redirects` holds one row per old slug, naming the post, not the next slug: a chain of
  changes (a → b → c) sends `a` straight to `c`, and no chain can loop. Slugs are unique across
  languages, so the slug alone names the address in every language.
- Triggers on `blog_posts` write the rows in the transaction of the slug change, so every writer
  (the admin, Seed's own post files, a later one) keeps them. A draft's or a scheduled post's slug
  changes freely and leaves no row: nobody saw that address.
- A slug a post takes is that post's: its row is deleted in the same write. A new post that takes
  an old address owns it from then on, also as a draft, and the old row never comes back, so a link
  to the new post never lands on the old one. A post moved back to an old slug has no row either.
- Only a live post redirects. An old address of a draft, a scheduled or an unpublished post
  answers 404, as the post's own address does, so a redirect never shows that the post exists.
  Deleting a post deletes its rows.
- The website asks for a moved post only when no live post has the slug (`GET /api/blog/posts/:slug`
  answers `{ moved: { language, slug } }`), so a post's own address costs no extra read. The
  sitemap, the RSS feed and `llms.txt` list current addresses only.

## IndexNow

With `INDEXNOW_KEY` set (8 to 128 letters, digits and dashes) and `MPA_DOMAIN` set, Seed tells
[IndexNow](https://www.indexnow.org/) about a post whenever it goes live, changes while live, moves
with **Change URL** or is unpublished. Bing, Yandex and the other engines that share IndexNow, and
the AI answer engines that read Bing's index, then hear of the change at once instead of at their
next crawl. Without the key nothing is sent.

- **Its own job.** Each of those writes queues a `blog.indexnow` job in its own transaction: the
  admin's Publish now, a save, Change URL and Unpublish, the `blog.publish` job when it publishes a
  scheduled post, and Seed's own post files when one that is live is written. The worker sends the
  ping, so no request to IndexNow ever holds a post's lock or slows an operator's save. One job
  waits per post at a time: saves made before it runs share it, and it reads the post when it runs.
- **Every address.** The job sends the post's address in its language (`blogPostPath`) and every
  old address a Change URL left (`blog_slug_redirects`), at most `INDEXNOW_MAX_URLS` in one call. An
  unpublished post's addresses are sent too: the engines find them gone. A post that was never live
  sends nothing.
- **Fail-open.** A refused or failed ping is logged once, without the key, and the job still
  succeeds: it is not retried and never touches the post.
- **The key file.** IndexNow checks a ping against `/<key>.txt` on the website, so the website
  serves the key there as plain text, and only while `INDEXNOW_KEY` is set. The key is public by
  IndexNow's design; a malformed one stops the website and the worker at start.
- **The demo.** The public demo has no sample posts: its blog is Seed's own posts
  ([demo.md](demo.md#seeds-own-blog-posts)), which are real, so demo mode pings like any server.

## The newsletter send

Publishing with a list ("Also email this post") stores `newsletter_list`. When the post is live,
the `blog.publish` job queues a newsletter issue. Under the app's icon and name come the post's
cover linked to the post (when it has one), the intro (or, without one, the description), "In
short" with the key points (when there are any) and a "Read the post" button to the post's own
address on `MPA_DOMAIN`. The subject is the title, so the body does not repeat it. The issue id is
the post's id.

**Nothing goes out before the website shows the post** (#733). Before it queues the issue or the
Dev.to cross-post, the job asks the website for the post's address: it must answer 200, without a
redirect, with the post's title on the page. Otherwise the job fails with `BlogPostNotLiveError`
and the job system tries again later ([jobs.md](jobs.md)), so no reader follows a link to a page
that is not there yet. The question is asked only while an email or a cross-post waits.

**An issue goes only to the subscribers of the post's language** (#527). A subscriber's language is
the one of the page they signed up on (`subscribers.language`); one with none, such as an address
from before languages existed, counts as the main language's. The issue stores its language
(`subscriber_issue_content.language`), the send job mails only those subscribers, and the button
label and the footer come from the mail catalog in that language, so nobody gets a post in a
language they did not sign up in. The publish dialog counts only those subscribers and names the
language; with none, it offers no email (#530). An issue
queued with `subscribers:send` in the worker container
([Mailing list issues](development.md#mailing-list-issues)) has no language and goes to the whole
list.

A post enters the newsletter queue **at most once**. The editor shows when the job queued the
issue and how many confirmed subscribers matched the list and language then. The count does
not confirm delivery. The job records `newsletter_sent_at` and `newsletter_recipients` in the
same transaction that queues the issue. It locks the post and checks the timestamp so retries,
concurrent runs and republishing never queue a second issue. The newsletter's
`subscribers.send-issue` job uses its send log to mail each address at most once. Deleting a post
whose newsletter was settled records its slugs in `blog_mailed_slugs`, and a post file loaded at
one of them is not mailed. A new post written in the admin app can still be mailed.

Below the queue count, the editor shows the worker's latest sent, skipped and failed totals.
Failures on the last attempt can overlap the failed total. Never add the two. A missing count
is unknown, even after processing finishes. Only `completedAt` confirms the worker finished.
Saving keeps the report for that mailing. Reopen the post to see the latest results after a retry.

Emailing needs mail subscriptions on and `MPA_DOMAIN` set; otherwise the admin API refuses a list
with `NEWSLETTER_OFF`, and `GET /api/admin/blog/newsletter` says `enabled: false`.

**A newsletter over 7 days late is held.** When a post has been live for over 7 days, counted from
its `publish_at`, and its newsletter was never queued (its job was given up, or the database was
restored), nothing sends it on its own. The editor says in Publishing that it was not sent. To send
it, unpublish the post and publish it again. The Dev.to copy and the automatic posts are not held.

**A post that goes live while the newsletter is off is never emailed** (#414). That happens to a
post scheduled with a list before the newsletter was turned off, or to a list the app no longer
has. The job publishes it and settles it as never emailed: it clears `newsletter_list` and sets
`newsletter_sent_at`. It also sets `newsletter_skipped` to true. A file that opts out also has a
timestamp but leaves the flag false. Older posts keep the default false because the timestamp
alone cannot tell those cases apart. Turning the
newsletter on later emails only the posts that go live after that, never one that went live while
it was off. The editor shows “Newsletter skipped” in Publishing only when the flag is true,
even after the post returns to draft.

The publish call's `newsletterList` names the list to email, or `null` for none. Left out, the post
keeps the list it has, so an API client that publishes a scheduled post now without naming the
list still sends its email. While the newsletter is off, the publish dialog sends `null` for a
scheduled post's list and says that the post will not be emailed.

## The Dev.to cross-post

With `DEVTO_API_KEY` set (a Dev.to API key, from Settings → Extensions on Dev.to), `MPA_DOMAIN`
set and an active Dev.to channel with "Post automatically" on, a post that goes live is copied to
Dev.to once, as the `blog.crosspost` job. The copy names
the post's own address as its `canonical_url`, so search engines credit the website and not
Dev.to. It carries the intro, the body (an interactive figure becomes a link to the original), the
topic as its tag, the cover, and an "Originally published at" line.

- **Once ever.** The job records `crossposted_at` (and `devto_url`, the article's address) and never
  posts a post where it is set: not on a retry, not after unpublishing and publishing again. Two
  runs at once are kept apart by a lock on the post. Before it posts, a run asks Dev.to for an
  article with the post's canonical address, so a run that posted and then died finds the article
  and records it instead of posting again.
- **A failure is retried.** A Dev.to error fails the run, records nothing, and the job system tries
  again later. The key never appears in a log line, an error or a response.
- **Off without the key.** Each post that goes live is settled as never cross-posted, with one log
  line, so setting the key later copies only the posts that go live after that. The same holds for
  a translation, which is never cross-posted: Dev.to gets the original once.
- **It fills the checklist.** A copy that lands, or an article found, also marks the post posted
  on the active Dev.to channel with the article's address, and a missing key or a refusal is kept
  on that row, so the sharing page says why nothing was posted.
- **Seed's own posts** are cross-posted only when their file says `devto: true`. Posts that were
  live before the cross-post existed are settled by its migration and never copied.

## Automatic posts

The operator API stores `copyDelayDays` separately for each full-copy channel. It accepts 0 to 365
whole days. For example, `3` delays the copy by 72 hours from `published_at`; `0` queues
immediately. Omit it to keep the current value or start at zero on creation. Switching to a link
clears it.

In the admin app, Dev.to and Hashnode channels show **Wait before posting (days)** directly under
**Post automatically** when automatic posting is enabled. Enter 0 to 365 whole days (default 0).
Other channel kinds and manual full-copy channels hide the field; toggling automatic posting off
preserves the saved delay on the server. The channels list shows `waits 1 day` or `waits {count}
days` when the delay is greater than zero and the channel posts automatically.

Both full-copy jobs (`blog.crosspost` for Dev.to and `blog.post-hashnode` for Hashnode) schedule
from `published_at` plus `copyDelayDays` days and enforce the delay at run time too, so retries and
early runs (such as "Run now") still wait until the scheduled time; cancelling the waiting job stops
it. If a post is queued late, the remaining time is counted from `published_at`, and a post already
past its delay queues immediately. Link posts and newsletters stay immediate.
`GET /api/admin/blog/posts/:id/sharing` reports `scheduledAt` only for a matching waiting delayed
copy. A delay only gives the original a head start and cannot guarantee which page a search engine
indexes first, because search engines crawl and index on their own schedule (canonical URLs still
point to the original).

A channel of a kind Seed can post to (Dev.to, Telegram, Mastodon, Bluesky, Hashnode and LinkedIn)
has a "Post automatically" switch, on for a new channel. With it on, a post that goes live goes to
the channel by itself: `blog.publish` gives each such channel that has the post to do an automatic
"to do" row and queues its kind's job (`blog.post-telegram`, `blog.post-mastodon`,
`blog.post-bluesky`, `blog.post-hashnode`, `blog.post-linkedin`; Dev.to keeps its
[cross-post](#the-devto-cross-post)). A row the operator already marked posted, suggested or
skipped is left alone, and a translation never goes where its original was posted or suggested.
With the switch off, the row is a to-do the operator posts by hand.

| Kind     | What it posts                                               | Keys (worker)                                                              |
| -------- | ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| Telegram | The Telegram text and the cover, by the bot, to `@name`     | `TELEGRAM_BOT_TOKEN`; the bot must be an admin of the channel              |
| Mastodon | The short text with the link, which makes the link card     | `MASTODON_ACCESS_TOKEN` (scope `write:statuses`), `MASTODON_INSTANCE_URL`  |
| Bluesky  | The short text with the link and a link card                | `BLUESKY_IDENTIFIER`, `BLUESKY_APP_PASSWORD`, `BLUESKY_SERVICE`            |
| Hashnode | The whole article, naming the post as its canonical address | `HASHNODE_TOKEN`, `HASHNODE_PUBLICATION_ID`                                |
| LinkedIn | The LinkedIn text on the owner's profile, with a link card  | `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_MEMBER_ID`, `LINKEDIN_TOKEN_EXPIRES_AT` |

The channel's address says where: `https://t.me/name` for Telegram, `@you@instance` for Mastodon.
The Mastodon token goes only to the server `MASTODON_INSTANCE_URL` names: a channel on another
server is refused with that reason and no request, so an operator who edits a channel's address
cannot send the token elsewhere.
Bluesky, Hashnode and LinkedIn post to the account the keys belong to. Telegram sends the text as
the photo's caption, or, over Telegram's 1,024 characters, as a message with the post's own preview
above it. A Hashnode translation's address ends in `-<language>`.

**A Short on Telegram.** An approved Short (see [Approval](#approval)) goes to each Telegram
channel that lists the post, at the video's publish time, as an uploaded video with the channel's
Telegram text as its caption (the bold title and the link alone when the text passes 1,024
characters). The bot uploads the file once, so a file over 50 MB, Telegram's limit for a bot, fails
the send with its size and the limit, and no link is posted in its place. A video is never posted
twice: the job marks the send before it uploads, and a run cut off after that fails the send for
the operator to check the channel. A Telegram error that may still have sent the video says so.
The video list shows each send's address or failure.

- **A copy that lands** marks the row posted with its address, the date and "automatic", so
  [Sharing results](#sharing-results) reads its numbers. While a delayed full copy waits for its
  time (`scheduledAt` is set), the checklist shows **Scheduled for** with its date and time instead
  of "Posting…", without polling every 5 seconds, and **Mark posted** stays enabled so an operator
  can record a manual post at any time. The scheduled line clears after delivery, cancellation,
  failure, or once the copy is due. Otherwise (including delay 0), the checklist shows "Posting…"
  while the job waits or runs, reads itself again every 5 seconds until it is done, and waits
  "Mark posted" meanwhile. While `blog.publish` waits for the website to show the post, only the
  rows it would queue show "Posting…" for that job. These are automatic rows still to do, excluding
  Dev.to on translations.
- **A row with nothing queued**, such as a channel added or switched to automatic after the post
  went live, or a row put back to "to do", says so and offers "Post now", which works like "Try
  again" below. A LinkedIn row whose sign-in has expired shows only that.
- **The checklist lists automatic rows after the manual ones** in each group, each part by name,
  so the rows the operator posts by hand come first.
- **A second copy is avoided, not ruled out.** A posted row is done. Each kind guards against a
  second copy after a run that may have posted, whether it failed unsure, died, or ran past its
  job lease. Mastodon sends the row's id as its idempotency key, so a repeat returns the first
  status; Mastodon keeps that key for about an hour, so a copy that landed while every retry in
  that hour failed in transport can be posted again. Bluesky, Hashnode, Telegram and LinkedIn mark
  the row before the post. A marked Bluesky or Hashnode row looks the copy up before it posts
  again, Bluesky after a 5-second wait for its search to catch up; a copy its search has not shown
  yet can still be posted twice. A marked Telegram or LinkedIn row is never posted again by itself:
  they have no lookup, so it keeps "Couldn't post: {reason}" and the operator checks the channel.
- **A clear refusal is retried** by the job system and the row shows the reason meanwhile.
  "Try again" on the row asks once more (`POST /api/admin/blog/posts/:id/shares/:channelId/retry`,
  operators only, written to the audit log). The API clears the mark even while the job is
  running. A retry can then post a second copy. Wait for the job to finish and check the
  channel for a copy before using "Try again". If you find one, mark the row posted instead.
- **Without its keys** a kind stays manual: the row names each key the server's env lacks,
  `MPA_DOMAIN` included, and the worker logs one line. Setting the keys later posts nothing by
  itself; "Try again" does. Keys stay in the
  env, never in the database or the admin panel, and a stored reason has every key replaced by
  `<REDACTED:TOKEN>`.

### LinkedIn

LinkedIn has no lasting key: the owner signs in once and the token lasts 60 days.

1. Create an app at linkedin.com/developers with the "Share on LinkedIn" and "Sign In with LinkedIn
   using OpenID Connect" products, and add `http://localhost:8789/callback` to its redirect URLs.
2. Run `LINKEDIN_CLIENT_ID=… LINKEDIN_CLIENT_SECRET=… deno task linkedin:sign-in` on your own
   computer, open the address it prints and sign in. Keep the client secret out of the env file.
3. Paste the three lines it prints (`LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_TOKEN_EXPIRES_AT`,
   `LINKEDIN_MEMBER_ID`) into the server's env file and deploy.

The channels list and the LinkedIn row show when the sign-in runs out and warn 14 days before; the
API sends the admin only that date. Past it, the channel stays manual until you sign in again
(`LINKEDIN_REDIRECT_PORT` picks another port than 8789).

### YouTube

Once `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN` are set on the worker
(with file storage and `MPA_DOMAIN`), approving a post's long video or Short uploads it to that
YouTube channel right away, private with `publishAt` set to the approved time (or public when the
time is now, in the past or unset). A Short is vertical and three minutes or less so YouTube makes
it a Short; its description includes the long video's link when the long video is already sent on
that channel, and goes without it otherwise. The post's sharing checklist marks the row as posted
with the watch link and shows the Short with its link. Signing in gets the three settings:

1. In a Google Cloud project, enable the YouTube Data API v3 and the YouTube Analytics API.
2. Set up the project's OAuth consent screen for external users and publish the app, so its status
   is "In production". While it is "Testing", the sign-in stops working after 7 days.
3. Create an OAuth client of the type "Web application" with the redirect URI
   `http://127.0.0.1:8790/callback`.
4. On your own computer, run these lines one at a time. The first waits, showing nothing, for you to
   paste the client secret and press Enter, which keeps it out of the shell's history:

   ```bash
   read -rs YOUTUBE_CLIENT_SECRET
   export YOUTUBE_CLIENT_SECRET
   YOUTUBE_CLIENT_ID=… deno task youtube:sign-in
   unset YOUTUBE_CLIENT_SECRET
   ```

   Open the address it prints and sign in. Google warns that the app is unverified; continue past
   it, since the app is yours.
5. Check the channel it prints: that is where the videos will go. To use another one, run
   step 4 again and pick that channel.
6. Paste the three lines it prints (`YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`,
   `YOUTUBE_REFRESH_TOKEN`) into the server's env file.

The sign-in asks for three scopes: `youtube.upload` uploads videos, `youtube.force-ssl` manages
captions, and `yt-analytics.readonly` reads the numbers. `youtube.force-ssl` can also edit and
delete the channel's videos, so guard the refresh token like a password. It has no end date, but
it stops working once unused for six months or when you remove the app's access in your Google
account; then sign in again. `YOUTUBE_REDIRECT_PORT` picks another port than 8790: change the
redirect URI to match.

## Sharing channels

The channels page (`/blog/channels`) lists the places posts go: Dev.to, Telegram, Mastodon,
Bluesky, Hashnode, LinkedIn, YouTube, X, Reddit, Hacker News, a newsletter or anything else. Each
channel takes one or more languages and either every live post or only those from the day it
was added. A channel with shares is archived, never deleted; one without can be deleted after a
confirmation.

Each live post has a checklist (`/blog/:id/sharing`), reached from the blog list's Sharing column,
its "Needs sharing" chip (`?sharing=todo`) and the editor's summary. A channel is **to do** for a
post when the post is live, the channel is active and takes the post's language, the post went
live on or after the channel's start, and the channel has no row for it or its row is to do. A
row can also be suggested, posted (with its link) or skipped (with an optional reason); every
change takes effect at once and offers Undo. A translation shows a channel the original was
already shared on as covered. Keys `j` and `k` move between rows, `t` copies its text, `o` opens
the channel's own page, `p` moves to the link field (Enter there marks the row posted), `s` skips it
and `e` enters its numbers.

- **`utm_source` on links.** Every link the page hands out (the copied text, the submit form, the
  shown address) carries the channel's source tag unless its "Add utm_source to links" is off.
  The post's canonical address and the Dev.to `canonical_url` stay clean.
- **Results are counts only:** views, reactions, comments and score, read by a job
  ([below](#sharing-results)) or typed in by hand. Each reading is a new row and the latest one
  shows, with when it was read and whether by hand; an unknown number shows as "–". A posted
  row's menu has "Read numbers now" to ask for new ones.
- **Visits** come from Umami, by the link's `utm_source`, through Stats' five-minute copy, so they
  show only when `UMAMI_API_URL`, `UMAMI_API_TOKEN` and `MPA_UMAMI_WEBSITE_ID` are set. The token
  stays on the server.

## Sharing results

The `blog.share-results` job runs every hour, at minute 17 (UTC). It reads the numbers of each copy
that is marked posted with a link, on an active channel of a kind that reports them, and stores
each reading as a new row (`source = 'job'`). A number the channel does not report stays empty
("–"), never 0.

| Kind        | Numbers                                                                    | Needs                                                                    |
| ----------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Dev.to      | views, reactions, comments                                                 | `DEVTO_API_KEY` (the cross-post's key) and `MPA_DOMAIN`                  |
| Reddit      | score, comments                                                            | `MPA_DOMAIN`, named in the `User-Agent` Reddit asks for                  |
| Hacker News | score, comments                                                            | nothing: Algolia's public search                                         |
| Mastodon    | reactions (favourites), replies                                            | nothing: a public or unlisted status                                     |
| Bluesky     | reactions (likes), replies                                                 | nothing: the public AppView                                              |
| Hashnode    | views, reactions, comments                                                 | nothing, but Hashnode answers only for a publication on its Pro plan     |
| YouTube     | views, average view duration, minutes watched, subscribers gained, sources | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN` |

- **When.** A copy is read for its first 90 days after it was shared, then never again: daily
  while it is under 14 days old, weekly after that. "Daily" means at least 23 hours since the last
  read, and "weekly" 6 days and 23 hours: the hour of slack keeps an hourly job from drifting a
  day later each time. A run reads at most 50 copies, those read longest ago first.
- **Which copy.** The id comes from the copy's link, checked strictly: a Dev.to article
  (`https://dev.to/you/post`, read by the post's canonical address, as the cross-post set it), a
  Reddit post (`/r/name/comments/id/…` or `redd.it/id`), a Hacker News item (`item?id=`), a
  Mastodon status on the channel's own instance (`https://instance/@you/id`), a Bluesky post page
  that names the account by its `did:` or by its handle
  (`https://bsky.app/profile/name.bsky.social/post/…`; the reader asks the public Bluesky API for
  the handle's `did:`), a Hashnode post (`https://host/slug`), and a YouTube video
  (`https://www.youtube.com/watch?v=…`, `/shorts/…`, `m.youtube.com`, or `https://youtu.be/…`).
  Only Mastodon's request goes to a host taken from the database, and only to the instance in the
  channel's address.
- **Expired YouTube sign-in.** When Google answers `invalid_grant` (or keeps answering `401`
  after one refresh), the row stores `sign-in-expired` as `read_error` with no token in any text.
  The checklist shows the `deno task youtube:sign-in` command to sign in again instead of
  numbers.
- **Read numbers now.** A posted row of these kinds with a link has "Read numbers now" in its
  menu. It queues a one-off `blog.share-read` job
  (`POST /api/admin/blog/posts/:id/shares/:channelId/read`, 202; asking twice while one waits
  queues one). The job reads that copy whatever the schedule above says, but it may wait behind
  other jobs. The reading is stored as the hourly job's (`source = 'job'`), so it counts as the
  copy's last read: the next automatic read comes a day later, or a week for an older copy. The
  row says "Reading numbers…" and the checklist reads itself every 5 seconds until the job is
  done. A refused ask shows why on the row. A kind with no reader here shows why as its failed
  read, as the next item does. Each ask writes a `blog.share_read_asked` audit row.
- **A failed read is kept on the copy** (`read_error`, `read_failed_at`), and the checklist says
  "Couldn't read new numbers from {channel}. Showing numbers from {time}." with the reason. The
  copy then waits as long as after a good read, so a refusal, such as Reddit's `403` to
  unauthenticated reads from some hosts, is not retried every hour. One copy's failure never
  stops the others. A good read, or a new link from the operator, clears it. A failure is stored
  only on a copy that is still posted with the link that was read.
- **Off without its setting.** A kind whose setting is missing is skipped, with one log line per
  run. Keys stay in the env, never in the database or the admin panel, and never in a log line.

## Channel texts

`deno task blog:social <slug>` prints the texts the owner pastes into LinkedIn, Telegram and X
for one of Seed's own posts once it is live: the title, the intro, the key points and the address,
in the post's language, with a clean address; the sharing page's copies of the same texts carry
each channel's `utm_source`. The X text keeps to 280 characters: it drops the intro first, then cuts
the title. Nothing is posted for you. The links point at the website's host in `MPA_DOMAIN`, as
`https`: `MPA_DOMAIN=www.example.com deno task blog:social <slug>`. Without it, or with a scheme in
it, the task stops with an error instead.

## Images in a post

On the editor's Write tab, "Insert image" beside the body opens a dialog: a JPEG, PNG, WebP or HEIC
file up to 20 MB, and a required description that becomes the image's alt text. The dialog refuses
another type or a larger file in words before anything is sent. Submit uploads the image and puts
`![description](/blog/images/<id>/widest.webp)` in a paragraph of its own: over the selection, at
the cursor, or at the end when the body never had focus. The dialog then closes and the cursor
stands just after the image. The control is hidden from the public demo's admin and when
[Files is off](files.md).

- **Upload.** The app makes the image's id (a UUID v7) and sends the raw bytes to
  `POST /api/admin/blog/images?id=<id>` with the type as `content-type`. The API checks that the
  bytes are that type, stores the original, queues it for processing and writes an audit row
  (`blog.image_uploaded`). A retry with the same id answers the same and stores nothing. With file
  storage off it answers 409 `FILES_OFF`.
- **Processing.** The image becomes an `images` row and goes through the photo jobs
  ([Process photos](file-uploads.md#process-photos)): AVIF and WebP widths with no EXIF or location,
  then the original is deleted. No address ever serves the original.
- **Public address.** The website serves `/blog/images/<id>/<file>`: `widest.webp`, the widest
  width made so far, or one width such as `960.avif`. It works from the first width on and is cached
  for a minute until every width exists, then for a day. An image is public by its address, even
  while only a draft names it. The RSS feed and the Dev.to cross-post make the address absolute.
- **Preview.** The admin's host does not serve the website's paths, so the Preview tab points each
  picture's `/blog/images/` address at `GET /api/admin/blog/images/<id>`. On the
  website such a picture links to its full-size file; in Preview it does not.
- **Dark theme.** The website dims an SVG picture in a post the way it dims a cover, because a
  drawing usually has a light background. A JPEG, PNG or WebP keeps its colours: it is usually a
  screenshot or a photo. So save a light drawing as an `.svg` file (`apps/mpa/styles.css`).
- **Errors.** The API's codes are the photo codes: `PHOTO_TYPE` (415), `PHOTO_TOO_LARGE` (413),
  `PHOTO_CONTENT` (400, the bytes are not the type) and `PHOTO_NOT_FOUND` (404).

## Covers and link previews

A post's cover shows at the top of the post, at its real size, and beside it in the blog's list
and in "Read next": the first row of `/blog` loads at once, the others lazily.

- **Seed's own posts** keep their covers as hand-written SVG files in
  `libs/server/blog/seed-posts/covers/` (`<slug>.svg`, drawn at 1600×900 with no `srcset`), served
  at `/blog/covers/<file>` with a Content-Security-Policy that blocks script; a translation shares
  its original's. How to make one: that folder's `README.md`. A product that has not redrawn its
  covers yet keeps WebP files in three widths, which the pages draw with a `srcset`.
- **A post written in the admin** names an `https://` picture as its cover. An image uploaded from
  the editor goes in the body, not the cover ([above](#images-in-a-post)).
- **The link preview.** Each of Seed's own posts has a card, 1200×630: "Seed blog", the title and
  the reading time on the left, the cover on the right (mirrored in Arabic), one per language. A
  title is never cut: it shrinks, or the post's shorter `seoTitle` takes its place, and a title
  that fits at no size fails the run. `deno task og:blog` in
  `apps/mpa` draws them into `libs/server/blog/seed-posts/og/`, and the website serves them at
  `/blog/og/<slug>.jpg` as the post's `og:image`. They are files made beforehand, so no address of
  the website draws text it was sent. Run it again after a post's title, cover or length changes;
  `apps/mpa/og-cards.test.ts` fails while a post has no card. A post written in the admin shares its
  cover, or the site's own image without one.

Both kinds of file are cached for a month and then checked against their ETag.

## Videos

A post can have one video and one Short. A script on the owner's machine uploads each cut straight
to the file store with an **upload token**, so a large file never passes through the API. A
published long video is shown on the post page (click-to-load poster, optional transcript, and
`VideoObject` structured data); Shorts are not shown on the website.

- **The data.** `post_videos` holds a post's video (`kind` 1) and Short (`kind` 2): the file, its
  type and size, `status` (draft, approved, published) and `cut_version`. `post_video_uploads`
  holds the one upload in progress per post and kind. `blog_upload_tokens` holds the tokens, as
  hashes. Deleting a post deletes its rows and queues their files for deletion; so does a new cut
  for the file it replaces. The demo's nightly wipe keeps the videos and the uploads, like the
  posts, and empties the tokens with the operators who made them.
- **The caps.** A video is at most 2 GiB and a Short at most 512 MiB, `video/mp4` or `video/webm`.
  The store checks the size and the first bytes once the parts are joined; a file that fails is
  deleted.
- **A new cut** becomes the post's draft of its kind: `cut_version` goes up by one and an approval
  of the old cut and its review are cleared. A new cut of either kind also clears the
  [change requested](#approval) to the post's video.

### The upload token

An operator creates one in the admin panel, on the Blog upload tokens page
(`/api-tokens/upload`): open "API tokens and apps", then "Blog upload tokens" in its "More
actions" menu, then New token. It asks for a name, a lifetime and the operator's password, and
shows the token once, with a copy button. The same page lists the live tokens with who made each,
when, when it was last used and when it expires, and revokes one after a confirm. The public
demo's admin sees the list without New token or Revoke.

- A token starts with `tpu_` and lasts 30, 90 or 365 days. It never works as a personal API token,
  and a personal token (`tpl_`) never works here.
- It opens only the four upload routes below, the five `video:send` uses besides them (a post's
  cuts by slug, a draft cut's title, description and chapters, the long video's review, a draft
  cut's captions and the long video's six thumbnail candidates) and the requested edit list, which
  `video:cut` reads after the same slug lookup, only on the admin host. A session cookie opens none
  of them, and the token opens no other admin route.
- Every operator sees every live token and may revoke any of them. A token also stops when its
  maker changes or resets their password, is blocked or deleted, or is no longer an operator.
- Creating, using (a finished upload), revoking and refusing a token each write an audit row on its
  maker. The public demo refuses to create one.

The routes, behind the operator's session: `GET /api/admin/blog/upload-tokens` (the live tokens,
never a secret or a hash), `POST` with `{ "name", "expiresInDays", "password" }` (answers
`{ token, secret }`), and `DELETE /api/admin/blog/upload-tokens/:id`.

### Uploading a cut

`deno task video:send <slug> <folder>` does this for you
([docs/video.md](video.md#sending-the-cut)). By hand, with `KIND` set to `video` or `short`:

```sh
API="https://admin.example.com/api/admin/blog/posts/<post-id>/videos/$KIND/uploads"
AUTH="Authorization: Bearer tpu_..."

# 1. Start: the server makes the key and picks the part size (8 MiB, larger for huge files).
curl -X POST "$API" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"contentType":"video/mp4","size":123456789}'
# → 201 { "uploadId": "...", "partSize": 8388608, "partCount": 15 }

# 2. Ask which parts are missing, and PUT each one to its signed URL, valid for the seconds given.
curl "$API/<upload-id>/parts" -H "$AUTH"
# → { "stored": [], "missing": [{ "partNumber": 1, "url": "https://..." }], "expiresIn": 300, ... }
curl -X PUT --data-binary @part-1 "<url of part 1>"

# 3. Complete: the server joins the parts the store has, checks the file and writes the draft.
curl -X POST "$API/<upload-id>/complete" -H "$AUTH"
# → { "video": { "status": 1, "cutVersion": 1, ... } }

# Or give up: the parts are dropped.
curl -X DELETE "$API/<upload-id>" -H "$AUTH"
```

- **Resume.** After a break, ask for the parts again: `stored` lists the parts the store has, and
  only the others get a new URL. A part of the wrong size counts as missing. Complete answers 409
  `PARTS_MISSING` with the missing part numbers while any is.
- **One upload per post and kind.** A second start replaces the first and drops its parts. Only the
  token that started an upload can see, complete or abort it; any other gets 404.
- **Without a file store** every route answers 409 `FILES_OFF`.
- **Limits.** The token API's rate limits apply, and a request body is at most 1 KiB.
- **The review.** `PUT /posts/<post-id>/videos/video/review` with `{ "cutVersion", "review" }`
  stores what `video:cut` knows about the long video's cut (`review.json`: the transcript's words,
  the ranges kept and removed with each reason, the chapters, the Short and the title options, all
  in recording seconds) and answers `{ video }`. Any status takes it, approved or published too:
  it describes the cut and changes nothing that goes out. It is at most 4 MiB, with at most
  60,000 words, and every range must lie inside the recording (400 `INVALID_REQUEST` with the
  field otherwise). The Short has none (400 `INVALID_REQUEST`); a post with no cut answers 404
  `VIDEO_NOT_FOUND`; a `cutVersion` that is not the current cut answers 409 `VIDEO_CUT_CHANGED`.
  Sending it again overwrites it, and a new cut clears it. The limits are in
  `libs/domain/blog/videos.ts`.
  Only operator video details include `review`. It is `null` for a Short or a cut without a review.
  Upload-token summaries omit the field.
- **The requested edit list.** `GET /posts/<post-id>/videos/video/edit-list` answers the change an
  operator asked for ([below](#approval)) as `{ "cutVersion", "recordingSeconds", "editList" }`,
  for `video:cut` ([video.md](video.md#changing-the-cut)). Nothing requested, and the Short, answer
  404 `VIDEO_NOT_FOUND`.
- **Captions and thumbnail candidates.** Both take the cut in `?cutVersion=<n>` and a raw body.
  `PUT /posts/<post-id>/videos/video/cut-captions` stores the cut's captions (`text/vtt`, at most
  1 MiB) and only for a draft: an approved or published cut answers 409 `VIDEO_NOT_DRAFT`. The
  address is not `captions` because it would take over the operator's upload below.
  `PUT /posts/<post-id>/videos/video/thumbnail-candidates/<name>` stores one of the six candidates
  (`thumb-1`, `thumb-2`, `thumb-3` and the same three with `-text`; `image/jpeg` or `image/png`, at
  most 2,000,000 bytes) in any status; the Short has none (400 `INVALID_REQUEST`). Both answer
  `{ video }`, 404 `VIDEO_NOT_FOUND` with no cut and 409 `VIDEO_CUT_CHANGED` for a stale
  `cutVersion`. A new cut clears the candidates. The operator picks one ([Approval](#approval)); the
  token can neither pick a candidate nor read one.

### Approval

Nothing goes out before an operator approves the cut. The check sits in the job that sends, not
only behind the route, so a send queued for a cut that is no longer approved sends nothing. The
operator routes sit in the operator area, behind its session gate; an upload token opens none of
them. `:kind` is `video` or `short`.

| Route                                                                 | What                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /blog/posts/:id/videos`                                          | Each cut with its title, description, chapters, review, requested change, publish time and sends.                                                                                                                                              |
| `GET /blog/posts/:id/videos/:kind/file`                               | The cut's bytes for the screen's player: 206 with `Content-Range`, at most 4 MiB per answer; no `Range`, a malformed one or several count as `bytes=0-`; a range past the end answers 416. 404 `VIDEO_NOT_FOUND` when the store lost the file. |
| `PUT /blog/posts/:id/videos/:kind`                                    | Writes a draft's `{ title, description, chapters, publishAt? }`. An approved or published cut answers 409 `VIDEO_NOT_DRAFT`.                                                                                                                   |
| `POST /blog/posts/:id/videos/:kind/approve`                           | `{ cutVersion, publishAt? }`: approves the cut the operator watched. Another cut answers 409 `VIDEO_CUT_CHANGED`; while changes to the post's video are requested, either kind answers 409 `VIDEO_CHANGES_REQUESTED`.                          |
| `PUT /blog/posts/:id/videos/:kind/changes`                            | `{ cutVersion, cuts, short }`: asks for another cut of the long video, instead of approving this one.                                                                                                                                          |
| `DELETE /blog/posts/:id/videos/:kind/changes`                         | Cancels the request. With nothing requested it answers the video all the same.                                                                                                                                                                 |
| `POST /blog/posts/:id/videos/:kind/withdraw`                          | Makes the cut a draft again and stops its queued sends. Once a channel sent it, 409 `VIDEO_ALREADY_SENT`.                                                                                                                                      |
| `PUT /blog/posts/:id/videos/:kind/captions`                           | The raw body is a WebVTT file (`text/vtt`), at most 1 MiB; it replaces the cut's captions.                                                                                                                                                     |
| `PUT /blog/posts/:id/videos/:kind/thumbnail`                          | The raw body is a JPEG or PNG image (`image/jpeg`, `image/png`), at most 2,000,000 bytes; it replaces the thumbnail.                                                                                                                           |
| `GET /blog/posts/:id/videos/:kind/thumbnail-candidates/:name`         | The whole image of one of the long cut's thumbnail candidates.                                                                                                                                                                                 |
| `POST /blog/posts/:id/videos/:kind/thumbnail-candidates/:name/choose` | `{ cutVersion }`: makes the candidate the thumbnail.                                                                                                                                                                                           |

- **Captions and thumbnail.** Both routes answer `{ video }`, whose `captions` and `thumbnail` say
  whether the cut has one. Another type answers 415 `FILE_TYPE`, a body over the cap 413
  `FILE_TOO_LARGE` (refused from `Content-Length` before reading it when the header says so), and an
  empty body or bytes that are not the declared type, such as SRT sent as `text/vtt`, 422
  `FILE_CONTENT`. The server stores the file under a key it makes,
  `blog/videos/<post id>/<uuid>.vtt|.jpg|.png`, and the old file is queued for deletion, unless the
  cut still holds it as a thumbnail candidate. Replacing
  either on an approved cut makes it a draft again and withdraws its queued sends, since the
  approval covered the old file; once a channel sent the cut, or it is published, the route answers
  409 `VIDEO_ALREADY_SENT` and the new file is deleted. Files off answer 409 `FILES_OFF`. Each
  replace writes one audit row (`blog.video_captions_replaced`, `blog.video_thumbnail_replaced`).
- **Picking a candidate** copies nothing: the thumbnail becomes the candidate's own file, so the
  jobs send it like any other. Only the long video has candidates, and video details list them as
  `thumbnailCandidates: [{ name, chosen }]`, never with a file's address. It answers `{ video }`
  and, like an upload, makes an approved cut a draft and writes `blog.video_thumbnail_replaced`,
  with the candidate's name. Picking the chosen one changes nothing. An unknown name or a Short
  answers 400 `INVALID_REQUEST`, no post 404 `POST_NOT_FOUND`, no cut or a candidate that is not
  stored 404 `VIDEO_NOT_FOUND`, another cut 409 `VIDEO_CUT_CHANGED`, a sent or published cut 409
  `VIDEO_ALREADY_SENT`, and files off 409 `FILES_OFF`.

- **A requested change.** `cuts` are the ranges to remove (`{ start, end, reason, note? }`, at most
  2,000) and `short` is the Short's passage (`{ start, end }`), all in recording seconds. They
  replace the edit-list cuts of the cut in `cutVersion`; the silences are not among them, since
  `video:cut` finds those itself. The server adds the chapters, the Short's title and, when there
  are three, the title options from the cut's review, and stores the whole list as the video's
  `changesRequested`, in the shape of `edit-list.json` ([video.md](video.md#changing-the-cut)). It
  answers `{ video }`; asking again replaces the request. `video:cut` fetches it with an upload
  token on the machine that has the recording.
  - A list `video:cut` would refuse answers 400 `INVALID_REQUEST` with the field: a range outside
    the recording, cuts out of order or overlapping, nothing left, or a Short that is not 30–55
    seconds after the cuts and the silences. The body is at most 4 MiB.
  - Only a draft takes a request (409 `VIDEO_NOT_DRAFT`), and a stale `cutVersion` answers 409
    `VIDEO_CUT_CHANGED`. A cut without a review, or one whose review holds no first chapter at 0 or
    not exactly one Short, answers 409 `VIDEO_NO_REVIEW`; so does a Short, which never has one.
  - While it is set, neither the video nor the Short is approved: both files come from one edit
    list. A new cut of either kind clears it, since a change to the Short's passage alone brings
    only a new Short. A cancel clears it too.
  - A request and a cancel each write one audit row (`blog.video_changes_requested`,
    `blog.video_changes_cancelled`), without the list.
- **Only a draft is edited.** To change an approved cut's text, withdraw it first, then approve it
  again. A new cut is always a draft.
- **The publish time** is the one the approval sends, else the one set on the draft, else the
  post's publish time, else when the post last went live, else now. A withdraw keeps it.
- **The sends.** An approval writes one `post_video_sends` row per channel that takes the kind,
  is not archived and lists the post as it will be when live, and queues one `blog.video-send` job
  for each in the same transaction: right away for YouTube (so YouTube holds the video private until
  `publishAt`), and at the publish time for other kinds. A row is queued, sent (with the channel's
  address), withdrawn or failed (with the reason); settling a send as sent also marks the post's
  `blog_post_shares` row as posted with that link unless it is already posted. A withdraw and a new
  cut mark the queued rows withdrawn. The demo's nightly wipe keeps the rows, like the videos.
- **The job** (`libs/server/blog/blog-video-send-job.ts`) sends only a queued row whose video is
  still approved at the same cut on a channel that is not archived, and marks any other queued row
  withdrawn. It reads the file, title, description, chapters, captions and thumbnail when it
  sends, so a sender gets what the row holds then. A channel kind without a sender fails the row
  with a clear error. Non-resumable senders write `attempted_at` and commit before calling, and a
  retry after a cut-off fails the row with "An earlier run stopped before the channel answered and
  may have sent the video", calling the sender at most once. Resumable senders (YouTube) persist
  `upload_url` before sending bytes and `external_video_id` once done, and YouTube sends also
  persist `captions_sent_at` and `thumbnail_sent_at` once each asset uploads, so a retry resumes
  the same session, leaves one captions track, skips already-sent assets (or finishes without
  calling YouTube again) and never uploads a second copy. Uncertain `captions.insert` failures
  (`5xx`, `408`, timeout, dropped connection, unreadable `200`) fail for operator inspection
  instead of retrying, while `429` and `401` retry. Settling a
  send clears `upload_url`, and no API response or admin screen includes it. While an attempted row
  is queued, a withdraw or a replaced caption or thumbnail answers 409 `VIDEO_ALREADY_SENT`, and a
  new cut leaves the row alone.
- **A deploy during a send.** The worker finishes the upload before it stops, so a deploy may wait
  up to seven and a half minutes while a video uploads. A file not read within a minute fails the
  send, and nothing is sent.
- **Which channels take a video.** `BLOG_VIDEO_CHANNEL_KINDS` lists YouTube for the long video and
  Telegram and YouTube for a Short; other social networks
  ([#1134](https://github.com/spy4x/seed/issues/1134))
  add theirs (`JobDeps.videoSenders`). The worker adds the Telegram sender when the bot, file
  storage and `MPA_DOMAIN` are set, and the YouTube sender when `YOUTUBE_CLIENT_ID`,
  `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`, file storage and `MPA_DOMAIN` are set; without
  them a send for that kind fails with "No sender for `<kind>` channels".

### The video page

A saved post's settings link to its video page, `/blog/<id>/video` in the admin app
(`libs/ui/admin/blog-video.tsx`). It shows one kind at a time, the Video or the Short, as tabs kept
in the address (`?kind=short`). For each kind it shows the cut's status and number, then:

- **No cut yet:** how to send one, with `deno task video:send`.
- **The long video's transcript,** under its player: kept sentences with their time in the cut,
  which move the player there, and removed passages struck through with the time in the cut where
  they were taken out, the editor's reason and, on a line of its own, the note. The list is one Tab
  stop: the arrow keys, Home and End move between kept sentences, and between all rows where the
  cut can be changed (below). Enter or Space moves the player. A cut without review material says
  so, and so does a recording with no speech.
- **Changing a draft's cut,** on that transcript: the footer removes a kept sentence, restores a
  removed passage, or starts or ends the Short at the chosen row (keys R, S and E). A silence
  cannot be restored. The footer counts the changes and shows the Short's new length; Request
  changes sends them all in one request. When nothing is left, or the Short is not 30–55 seconds
  long, it sends nothing and moves focus to the reason. Changes not requested yet stay
  when the tab changes and go when the browser reloads the page or a newer cut is read. Until they
  are requested or discarded, Approve is disabled.
- **An open request:** the status on both tabs says Changes requested, Approve is disabled with a
  link to the request, and Cancel request, behind a confirmation, turns Approve on again. The page
  only records the request: `deno task video:cut` makes the new cut, fetching the request when
  `SEED_UPLOAD_TOKEN` is set ([video.md](video.md#changing-the-cut)).
- **Suggested titles,** under a draft's title field when the review has them: choosing one fills
  the field, and Save draft stores it.
- **A draft:** its title, description, chapters and publish time, editable, with Save draft and the
  one primary action, Approve and schedule. Approve sends the cut number on screen, so a newer cut
  that arrived meanwhile answers 409 `VIDEO_CUT_CHANGED`; the page then reloads and says so.
- **Approved or published:** the same text, read-only. While approved, Withdraw approval sits in
  "More actions" behind a confirmation, and is disabled with its reason once a channel sent it.
- **Captions and thumbnail,** for every cut: each shows Added or Missing, with a button to upload
  or replace it (WebVTT up to 1 MiB; JPEG or PNG up to 2,000,000 bytes). The page sends the file
  as chosen and shows the server's refusal next to its row. On an approved cut a hint says that a
  replacement makes it a draft again; once a channel sent the cut, or it is published, the
  buttons go and the files are locked. A long cut with thumbnail candidates shows them under the
  thumbnail, the chosen one marked: pressing another makes it the thumbnail, and locked files show
  them without buttons. With [Files off](files.md), only the Added or Missing badges and any
  lock notice remain in this section.
- **The sends,** each with its channel, status, address and error, or a note while no channel takes
  videos.

On the public post page (`/blog/<slug>`), a published long video (`kind` 1, status approved or
published, sent to a YouTube channel for the current `cut_version` with a valid 11-character
`external_video_id`, and `COALESCE(publish_at, send.updated_at) <= now()`) replaces the standalone
cover image above the body. The page renders a click-to-load `YouTubeVideo` poster served from
`/blog/video-thumbnails/<slug>` (proxied from `/api/blog/posts/:slug/video-thumbnail` with PNG/JPEG
magic-byte checks and `nosniff`), falling back to the post cover or a quiet external YouTube link.
When captions are stored, a collapsed `<details>` transcript sits below the player, and JSON-LD
adds a `VideoObject` node. `apps/mpa/middleware.ts` allows `https://www.youtube-nocookie.com` in
`frame-src` only on blog pages. The demo's welcome post already has a video and a Short
([demo.md](demo.md)).

## On the public website

The website (`apps/mpa`) renders every blog page on its server, with no JavaScript needed:

| Address        | What                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/blog`        | Every live post in the page's language, newest first; topics as `?topic=` links, whose canonical address stays `/blog`. `/<language>/blog` is the same for that language. |
| `/blog/<slug>` | One post: trail, dates, reading time, the related feature's link, "In short", cover, the body, one call to action and "Read next".                                        |
| `/rss.xml`     | RSS 2.0 of the newest English posts with their full HTML; `/<language>/rss.xml` is the same for that language.                                                            |

`apps/mpa/blog.ts` reads the public API and checks each answer's shape. A post that is not live
answers 404 "This post is not here". With no live post, `/blog` says so and keeps out of search
results, and the Blog link, the RSS link, the sitemap entries and the `llms.txt` section stay
hidden; the website asks the API at most once a minute whether a post is live
(`blogLinkMiddleware`). Each post page carries `BlogPosting` and `BreadcrumbList` JSON-LD and
`og:type` `article`. A post with an author link (`author_url`, the editor's "Author link") shows
the author's name as a link to it with `rel="author"`, and its `BlogPosting` author carries the
link as `url`; a link on the site author's own domain (`AUTHOR_URL`) adds the `@id` of
`PERSON_JSON_LD`, so the post and the author's own site name one person. A post with no author
name shows no link and its author is the site, with no `url` or `@id`. Its `inLanguage` is the
post's language, and the page names its live translations as `hreflang` alternates and links them
by name under the byline ("Also in"); a post with none names neither. The blog index of a language
names the indexes of the other languages that have a live post, and the language links send a
language without one to its home page, never to its empty blog (#530). A post in a language the
website does not serve is left out of every public read, so cutting a language from
`SITE_LANGUAGES` hides its posts instead of failing the blog. The Blog link shows on a
language's pages only while that language has one, and the sitemap lists each language's index
and each post once, at its own address. A translated post's sitemap entry names itself and each
live translation as `hreflang` alternates, with `x-default` when one of them is English.

The Lighthouse run (`deno task lighthouse`) measures `/blog` and two English posts from
`apps/mpa/lighthouse/posts/`. They link to each other under "Read next". One also links to its
German translation and loads an interactive cost calculator, so the run measures the time it
takes to make the calculator interactive. The run needs no
database: `apps/mpa/lighthouse/blog-api.ts` answers the public routes with that folder's posts only,
so deleting Seed's posts changes nothing there. The fixtures never appear on the website.

## What the website never sees

The public routes answer only posts that are published and due. A draft, a scheduled post or an
unpublished one is a 404, like an address that never existed. No public answer carries a post's
id, its author's account id or address, or its newsletter.

## The editor

The list filters by status (the address keeps it, `?status=`) and searches by title or slug; `c`
opens a new post. The editor saves with Ctrl S (Command S on a Mac). The slug follows the title
until it is typed by hand or the post is first published. The Preview tab asks the API to render
the body (`POST /api/admin/blog/preview`), so it shows exactly what the website will; the admin
app never renders Markdown itself. A scheduled post keeps its newsletter list when it is
published now or moved to another time, unless the operator unticks it or the newsletter is off.

Beside the description and the "In short" points, a post has an **Intro**, two or three sentences
that open its newsletter issue and its Dev.to copy but do not show on its page, and a **Related
feature**, the slug of one of the website's feature pages (`realtime` for `/features/realtime`),
which the post links under its byline. The website shows no link for a slug it has no page for.
Both are kept in the post's earlier versions.

A tag that will not show is listed in a Problems panel under the Write and Preview tabs, rechecked
about a second after typing stops. Each row's "Line N" button selects that line in the body, and
F8 and Shift+F8 in the body jump to the next and the previous problem. The Preview tab draws each
figure live, from the shared islands, and a warning where a tag will not show. Publishing
and scheduling warn about the problems and offer "Go to problems", but never refuse: a broken tag
hides one figure and leaves the rest of the post as written.

## Markdown

Bodies are rendered on the server by `renderBlogBody` (`libs/server/blog/render.ts`), which calls
`renderMarkdownSegments` from `@spy4x/platform/universal/markdown`: GitHub-flavoured Markdown with
raw HTML escaped, links limited to `https:`, `http:`, `mailto:` and relative paths, and ids on
headings. A picture with alt text and an `https:` or root-relative (`/…`) address links to its own
file, so a reader can open it at full size; any other picture, and one already inside a link, is
left as written. The reading time is
`readingMinutes` from `@spy4x/platform/universal/text`: words at 230 a minute, and Chinese and
Japanese, which put no spaces between words, by their characters. The editor's length line counts
the same way and says "characters" instead of "words" when the post's Chinese and Japanese
characters outnumber its other words.
The `reading_minutes` column that the index and the post page read is the same count in SQL
(`blog_reading_minutes` in `libs/server/db/schema.sql`); a change to one changes the other, and
`tests/integration/blog.integration.test.ts` checks that they agree.

## Interactive figures

A post can hold an interactive figure: a tag on a line of its own, outside any list or quote.

```md
What does a team pay? Move the slider.

<CostCalculator members={4} />
```

The parser (`renderMarkdownSegments`) splits the body around each tag, and the API returns the
pieces as `segments`. The website looks each tag up in `libs/ui/blog/islands/` by its exact
name, checks its props against the file's schema and draws it inside `Explorable`, as
`figure[data-live]` with an id from its name (`cost-calculator`, `cost-calculator-2` on repeat).
With JavaScript off the figure shows its starting numbers and a note. A tag that fails (an unknown
name, refused props, a tag inside a list) shows nothing, and the server logs one warning per
render naming the post, the line and the tag. The RSS feed, where no script runs, shows the
figure's `fallback` text, or a link to it on the post's page.

### Adding a figure

Add one file to `libs/ui/blog/islands/`, named after its tag: `MyChart.tsx` is `<MyChart />`.
Nothing else lists the figures. The file exports:

- `default`: the island. It takes its props and `figure` (`FigureFrame`), and draws `PostFigure`
  (`libs/ui/blog/post-figure.tsx`) around its content, so its root is `figure[data-live]`.
- `props`: the arktype definition of its props, with `"+": "reject"`: a plain object such as
  `{ "members?": "1 <= number.integer <= 50", "+": "reject" }`, never a `type()` call. The
  server compiles it, and a tag's props reach the island only after it accepted them. The
  browser loads an island's whole file, every export, so importing arktype there would add about
  190 KB and break the website's Content Security Policy.
- `fallback` (optional): `(props, t) => string`, the sentence the RSS feed shows instead.

A figure's prices go through `sitePrice` (`libs/ui/blog/site-price.ts`), never `formatMoney` or
`MoneyDisplay`, which an Arabic page draws as `$US`.

Its words go in `i18n/site/` under `PostFigure.<Tag>.*`, in every language. `CostCalculator.tsx`
is the example to copy, and `apps/mpa/post-figures.test.tsx` checks every file in the folder.

## Comments

A signed-in person may comment on a live post; an operator reads every comment before anyone else
does. The storage, the API and the operator's queue (the admin blog's `/blog/comments` page,
opened from the blog list's "More actions" menu) are built, and the website's post page shows
the approved comments (`apps/mpa/components/post-comments.tsx`: server-rendered, text only, and the
page still renders when the comments API fails) and always a "Write a comment" link. The website
has no session, so the link opens the app's page `/blog/:slug/comment`
(`apps/spa/src/views/BlogCommentView.tsx`), which sends a signed-out reader to sign in and back.
After Send it says that the comment waits for approval, never that it is published.

- **States.** A comment is `pending`, `approved` or `removed` (table `blog_comments`). It starts
  `pending`, and only `approved` comments are ever answered publicly.
- **Reading.** `GET /api/blog/posts/:slug/comments` answers `{ comments }`, the approved ones
  oldest first, 200 at most, each with the author's first name and last name (`authorName`, or
  `null`), never an address. A post that is not live answers 404 `BLOG_POST_NOT_FOUND`.
- **Writing.** `POST /api/blog/posts/:slug/comments` takes `{ body }` (1 to 2000 characters after
  trimming) and answers 201 with the comment, `pending`. It needs a full session: 401 without
  one, 403 across sites, 403 to a guest account (`GUEST_LIMITED_PATHS.comment`), 429 past 5
  comments per person in 10 minutes (every attempt counts; a failing store refuses), 404 for a
  post that is not live.
- **Moderating.** Under the operator gate: `GET /api/admin/blog/comments?status=&limit=&cursor=`
  (default `pending`, oldest first; the others newest first; a page is 50 by default, 100 at most;
  the answer's `next` is the cursor of the following page, which the admin page's "Show more
  comments" button reads) and
  `POST /api/admin/blog/comments/:id/approve` or `/remove`, each with an audit row
  (`blog.comment_approved`, `blog.comment_removed`). Repeating a move changes nothing. The public
  demo's admin may read the queue but not moderate. The routes are served beside the blog
  module's routes (`apps/api/routes/admin/mount.ts`), not in `ADMIN_API_MODULES`, and the blog
  module's `/blog/comments` page calls them: Waiting, Approved and Removed filters, Approve and
  Remove (the latter after a confirmation) on each comment, whose text is shown as plain text.
- A deleted post or person takes their comments with them.

## Demo and development

The public demo's nightly wipe keeps `blog_posts`, `blog_slug_redirects`, `blog_mailed_slugs` and
the sharing tables ([demo.md](demo.md)); the demo seeds no posts and no channels.
In development, `deno task db:seed` loads Seed's own posts, adds a draft and a scheduled post by
`admin@example.com` (`libs/server/blog/sample-posts.ts`), and adds four sample channels
(`libs/server/blog/sample-sharing.ts`).
