---
slug: how-the-speed-check-measures-a-live-figure
language: en
title: How the speed check measures a post with a live figure
description: Why the Lighthouse check measures a second blog post, one with an interactive figure, and what that page tells us about the cost of loading an island.
tldr:
  - A post with an interactive figure loads JavaScript that a plain post does not.
  - The full speed check measures one such post, so a slow figure fails the budget.
  - A pull request measures one post per template, so it skips this page.
topic: Guides
intro: "Most posts are plain text, but some hold a figure you can move. Here is why the speed check measures one of those too."
cover: covers/admin-panel-for-every-feature.svg
coverAlt: "A row of potted violet plants on a shelf, each with its own round gauge on the control desk in front of it."
author: Seed
publishAt: 2026-01-02T09:00:00Z
newsletter: false
---

This post is the page the Lighthouse check measures for a post with an interactive figure. It lives
next to the check, in `apps/mpa/lighthouse/posts/`, and never appears on the website: only the
check's stand-in API serves it.

## Why a second post

A plain post ships no JavaScript. A figure is an island: the page loads its code and hydrates it,
and that costs blocking time on a slow phone. Without a post that holds one, the check could not
notice a figure that grew too heavy.

<CostCalculator members={4} />

## What is measured

| Run            | Pages measured                     |
| -------------- | ---------------------------------- |
| Pull request   | One page of each kind, once each   |
| Merge and tags | Every address, including this post |

The figure above is the one a real post would hold. See the shared
[Lighthouse overview](https://developer.chrome.com/docs/lighthouse/overview) for how scores weigh
blocking time.

```sh
deno task lighthouse
```
