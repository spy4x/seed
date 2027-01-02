/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { renderToString } from "preact-render-to-string"
import { Window } from "happy-dom"
import type { BlogPost } from "@domain/blog"
import {
  AdminBlogEditorScreen,
  type AdminBlogEditorScreenProps,
  blogDraftOf,
} from "./blog-editor.tsx"
import { NO_BLOG_HISTORY } from "./blog-history.tsx"

const live: BlogPost = {
  id: "0195f0b4-3c1e-7a00-8000-000000000002",
  slug: "jobs-explained",
  title: "Jobs explained",
  seoTitle: null,
  description: "How the worker runs jobs.",
  tldr: ["Jobs run in the background"],
  topic: "Infra",
  coverUrl: null,
  coverAlt: null,
  coverFile: null,
  intro: null,
  relatedFeature: null,
  bodyMd: "It is fast.",
  language: "en",
  translationOf: null,
  status: "published",
  publishAt: "2026-10-01T10:00:00.000Z",
  publishedAt: "2026-10-01T10:00:00.000Z",
  contentUpdatedAt: null,
  authorId: 7,
  authorName: "Ann",
  authorUrl: null,
  newsletterList: "news",
  newsletterSentAt: null,
  newsletterRecipients: null,
  crosspostedAt: null,
  devtoUrl: null,
  createdAt: "2026-10-01T10:00:00.000Z",
  updatedAt: "2026-10-01T10:00:00.000Z",
  version: 3,
}

const ignore = () => {}

/** The editor of `post` as of 10 October, rendered to a page. */
async function editor(post: BlogPost) {
  const props: AdminBlogEditorScreenProps = {
    post,
    loading: false,
    notFound: false,
    loadError: null,
    onRetry: ignore,
    value: blogDraftOf(post),
    onChange: ignore,
    errors: {},
    saveStatus: "saved",
    conflict: false,
    onReload: ignore,
    onSave: ignore,
    significantUpdate: false,
    onSignificantUpdate: ignore,
    topics: [],
    originals: [],
    newsletter: null,
    siteUrl: null,
    preview: null,
    previewPending: false,
    previewError: null,
    onPreview: ignore,
    problems: [],
    figureExample: null,
    dialog: null,
    dialogPending: false,
    dialogError: null,
    onOpenDialog: ignore,
    onCloseDialog: ignore,
    onPublish: ignore,
    onUnschedule: ignore,
    onUnpublish: ignore,
    onChangeUrl: ignore,
    onDelete: ignore,
    history: NO_BLOG_HISTORY,
    onSelectRevision: ignore,
    onRestoreRevision: ignore,
    onRetryHistory: ignore,
    now: new Date("2026-10-10T10:00:00.000Z"),
  }
  const window = new Window()
  window.document.body.innerHTML = renderToString(<AdminBlogEditorScreen {...props} />)
  const found = {
    held: window.document.querySelector("[data-e2e=admin-blog-held]")?.textContent,
    willEmail: window.document.querySelector("[data-e2e=admin-blog-will-email]") !== null,
  }
  await window.happyDOM.close()
  return found
}

Deno.test("the blog editor says a late newsletter was not sent, and how to send it", async () => {
  expect(await editor(live)).toEqual({
    held: "Newsletter not sent: the post has been live for over a week. To send it, unpublish " +
      "the post and publish it again.",
    willEmail: false,
  })
})

Deno.test("the blog editor keeps the held text for held posts only", async () => {
  const others: [Partial<BlogPost>, boolean][] = [
    [{ publishAt: "2026-10-09T10:00:00.000Z" }, true],
    [{ status: "scheduled", publishAt: "2026-10-11T10:00:00.000Z", publishedAt: null }, true],
    [{ newsletterSentAt: "2026-10-01T10:00:05.000Z", newsletterRecipients: 3 }, false],
    [{ status: "draft", publishAt: null }, false],
    [{ newsletterList: null }, false],
  ]
  for (const [change, willEmail] of others) {
    expect(await editor({ ...live, ...change })).toEqual({ held: undefined, willEmail })
  }
})
