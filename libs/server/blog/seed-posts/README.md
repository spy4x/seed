# Seed's own blog posts

<!-- Seed's own site: see docs/start-a-product.md -->

The posts of seedsaas.com's blog. The worker loads them into the blog's database at every start
when `DEMO_MODE=true` or `BLOG_POST_FILES=true` (`libs/server/blog/seed-posts.ts`), and
`deno task db:seed` loads them in development. A product built on Seed deletes the posts here, but
keeps this file ([docs/start-a-product.md](../../../../docs/start-a-product.md)). It then writes its
posts in the admin app, or
[keeps them as files here](../../../../docs/blog.md#posts-kept-as-files). The Lighthouse run reads
none of them: it measures a fixture post in the same format (`apps/mpa/lighthouse/posts/`).

One Markdown file per post and language, named `<slug>.md`. The file is the source: a load
updates the post to match its file, and an edit made in the admin app to one of these posts is
overwritten at the next start. A post whose file is deleted stays in the database. A post deleted
in the admin app comes back until its file is deleted too, and is not mailed a second time.

```markdown
---
slug: welcome-to-the-seed-blog # the address, /blog/<slug>; the file is named <slug>.md
language: en # en, ru, es, de, pt-BR, ar, fr, ja or zh-CN
translationOf: null # optional: the slug of the post this one translates, in another language
title: Welcome to the Seed blog # up to 200 characters
seoTitle: null # optional: the title search results show, up to 70 characters
description: What this blog is for. # up to 155 characters; search results cut a longer one
tldr: # the "In short" points: 2 to 4, of up to 200 characters each
  - Seed is a free, MIT-licensed starter for a SaaS.
  - Subscribe to get each new post by email.
topic: Seed # optional, up to 50 characters
intro: "I'm starting a blog for Seed." # 2 or 3 sentences that open the email and the Dev.to copy
relatedFeature: null # optional: a feature page's slug, such as realtime for /features/realtime
cover: covers/welcome-to-the-seed-blog.svg # the original's cover; a translation leaves it out
coverAlt: "A violet seedling in a pot." # what the cover shows, in the post's own language
author: Anton Shubin # the name shown on the post
authorUrl: https://antonshubin.com/about # optional: the https:// page the author's name links to
publishAt: 2026-11-01T09:00:00Z # in the past: published with this date; in the future: scheduled
newsletter: false # optional, default false: true emails the post to subscribers, once
devto: false # optional, default false: true copies an original to Dev.to, once
---

The body, in Markdown.
```

`newsletter: true` emails the post when it goes live, once ever, through the `blog.publish` job. A
post with `newsletter: false` is marked as already mailed, so turning it on later sends nothing.
A file deployed over 7 days after its `date` publishes but is not emailed; to send it, unpublish
the post and publish it again in the admin ([docs/blog.md](../../../../docs/blog.md#the-newsletter-send)).

`devto: true` copies the post to Dev.to once it is live, when the server has `DEVTO_API_KEY`
([docs/blog.md](../../../../docs/blog.md#the-devto-cross-post)); a translation is never copied.

Every original has a cover in `covers/` (how to make one: [covers/README.md](covers/README.md)),
and every post a link-preview card in `og/`, drawn by `deno task og:blog` in `apps/mpa`. Run it
again after a title, a cover or the length of a post changes. Once a post is live,
`deno task blog:social <slug>` prints its LinkedIn, Telegram and X texts.

A body can hold an interactive figure, a tag such as `<CostCalculator members={4} />` on a line
of its own ([docs/blog.md](../../../../docs/blog.md#interactive-figures)).

`deno task test` checks every file here (`seed-posts.test.ts`): a broken file fails the check.

## Posting calendar

The post loader skips this file (`NOT_A_POST` in `libs/server/blog/seed-posts.ts`). This table is
only a plan; the real schedule is each post file's own `publishAt`.

Every post goes to Telegram, Bluesky and Dev.to on Tuesday at 13:00 UTC.

| Date       | Title                                                           | The question it answers                                     | Built from                                        |
| ---------- | --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------- |
| 2027-01-05 | What's new in Seed: November and December 2026                  | What changed in Seed since October?                         | The changelog; the last such post covers October  |
| 2027-01-12 | How to let support see a customer's account without changing it | How do I add read-only user impersonation to a SaaS?        | #2203, #3623, #3671                               |
| 2027-01-19 | How to import a CSV without filling your database with bad rows | How do I build a CSV import with a review step and an undo? | #910, #1045, #1047, #1104, #1114, docs/imports.md |
| 2027-01-26 | Docker Compose deploys on one server without 404s               | How do I deploy Docker Compose with no downtime?            | #3644, #3676                                      |
| 2027-02-02 | How to build a SaaS starter with parts you can switch off       | How do I make features and services optional?               | #911, #1012, #1020, #1033, #1106                  |
| 2027-02-09 | What happens when a user loses their 2FA phone                  | How should 2FA recovery codes and resets work?              | #2780, #3563, #3694, #3712                        |
| 2027-02-16 | What your SaaS should do when a customer disputes a payment     | How do I handle Stripe chargebacks in my app?               | #3877, #3905                                      |
| 2027-02-23 | How to measure whether AI agents can work in your codebase      | How do I benchmark a coding agent on my own repository?     | #1356, bench/README.md                            |

- Set `devto: true` in the front matter from the start (adding it after a post has loaded changes
  nothing).
- Merge each post at least two days before its `publishAt` date (the server updates once a night,
  and a post arriving after its date without `devto: true` or a newsletter gets no publish job, so
  no channel gets it).
- If the first post cannot merge by 3 January 2027, move every date one week later. The list is a
  default: a fresher piece of merged work may take a week, moving the replaced post down.
- Two posts need care: the deploy post must say that a deploy with pending migrations still needs
  downtime; the benchmark post needs real runs and a method section first (if missing, use "How to
  read older records beyond the offline copy", #3797).
