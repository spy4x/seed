/** Rows, channels and props the sharing checklist's tests render. */
import type {
  AdminBlogShareRow,
  AdminBlogSharingResponse,
  BlogChannel,
  BlogShare,
} from "@domain/blog"
import type { AdminBlogSharingScreenProps } from "./blog-sharing.tsx"

const POST_ID = "0195f0b4-3c1e-7a00-8000-0000000000a1"
export const NOW = "2026-11-01T10:00:00.000Z"

export function channelOf(id: string, overrides: Partial<BlogChannel>): BlogChannel {
  return {
    id,
    name: "r/selfhosted",
    kind: "reddit",
    address: "https://www.reddit.com/r/selfhosted/",
    utmSource: "reddit-selfhosted",
    addUtm: true,
    autoPost: false,
    copyDelayDays: 0,
    languages: ["en"],
    startsAt: null,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    ...overrides,
  }
}

export function shareOf(channelId: string, overrides: Partial<BlogShare>): BlogShare {
  return {
    id: `0195f0b4-3c1e-7a00-8000-0000000001${channelId.slice(-2)}`,
    postId: POST_ID,
    channelId,
    status: "posted",
    url: null,
    sharedAt: NOW,
    skipReason: null,
    automatic: false,
    error: null,
    readError: null,
    readFailedAt: null,
    updatedAt: NOW,
    ...overrides,
  }
}

export function automaticFailure(channelId: string, error: string): BlogShare {
  return shareOf(channelId, { status: "todo", sharedAt: null, automatic: true, error })
}

export function rowOf(
  channel: BlogChannel,
  state: AdminBlogShareRow["state"],
  overrides: Partial<AdminBlogShareRow> = {},
): AdminBlogShareRow {
  return {
    channel,
    share: null,
    state,
    text: null,
    link: "https://example.com/blog/post?utm_source=x",
    submitUrl: null,
    result: null,
    visits: null,
    posting: false,
    reading: false,
    scheduledAt: null,
    shortUrl: null,
    ...overrides,
  }
}

export const REDDIT = channelOf("0195f0b4-3c1e-7a00-8000-000000000001", {})
export const TELEGRAM = channelOf("0195f0b4-3c1e-7a00-8000-000000000002", {
  name: "Seed channel",
  kind: "telegram",
  address: "https://t.me/seed",
  utmSource: "telegram",
})
export const NEWSLETTER = channelOf("0195f0b4-3c1e-7a00-8000-000000000003", {
  name: "Weekly",
  kind: "newsletter",
  address: "Weekly",
  utmSource: "weekly",
})
export const DEVTO = channelOf("0195f0b4-3c1e-7a00-8000-000000000004", {
  name: "Dev.to",
  kind: "devto",
  address: "https://dev.to/seed",
  utmSource: "devto",
  autoPost: true,
})

export const ROWS: AdminBlogShareRow[] = [
  rowOf(REDDIT, "todo", {
    text: "Seed is out https://example.com/blog/post?utm_source=reddit-selfhosted",
    submitUrl: "https://www.reddit.com/r/selfhosted/submit?url=x",
  }),
  rowOf(TELEGRAM, "todo", { text: "Seed is out" }),
  rowOf(NEWSLETTER, "suggested", {
    share: shareOf(NEWSLETTER.id, { status: "suggested" }),
  }),
  rowOf(DEVTO, "posted", {
    share: shareOf(DEVTO.id, { url: "https://dev.to/seed/post", automatic: true }),
    result: {
      readAt: NOW,
      source: "job",
      views: 120,
      reactions: 4,
      comments: 1,
      score: null,
      minutesWatched: null,
      averageViewDurationSeconds: null,
      subscribersGained: null,
      trafficSources: null,
    },
    visits: 9,
  }),
]

export function sharingOf(rows: AdminBlogShareRow[] = ROWS): AdminBlogSharingResponse {
  return {
    post: {
      id: POST_ID,
      title: "Seed is out",
      language: "en",
      status: "published",
      translationOf: null,
      publishedAt: NOW,
    },
    hasChannels: true,
    linkedinExpiresAt: null,
    autoPostMissingKeys: {},
    rows,
    visits: { setup: true, missing: [], readAt: NOW, stale: false },
  }
}

export function props(
  calls: unknown[][],
  overrides: Partial<AdminBlogSharingScreenProps> = {},
): AdminBlogSharingScreenProps {
  return {
    postId: POST_ID,
    sharing: sharingOf(),
    loadError: null,
    onRetry: () => calls.push(["retry"]),
    pending: null,
    rowErrors: {},
    onChange: (change) => calls.push(["change", change]),
    resultsPending: false,
    resultsError: null,
    onResults: (channelId, counts) => calls.push(["results", channelId, counts]),
    onRetryPost: (channelId) => calls.push(["retryPost", channelId]),
    onReadNow: (channelId) => calls.push(["readNow", channelId]),
    announcement: "",
    copy: () => Promise.resolve(true),
    ...overrides,
  }
}
