import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

/** How long after its post went live an unsent newsletter still goes out by itself. */
export const NEWSLETTER_HOLD_AFTER_MS = 7 * ONE_DAY_IN_MILLISECONDS

/**
 * Whether a post's newsletter is held at `now`: the post is live, has a list, was never emailed,
 * and went live more than {@link NEWSLETTER_HOLD_AFTER_MS} ago. Only publishing the post again
 * sends it, which sets a new `publishAt`.
 */
export function isNewsletterHeld(
  post: {
    status: string
    newsletterList: string | null
    newsletterSentAt: string | Date | null
    publishAt: string | Date | null
  },
  now: number,
): boolean {
  return post.status === `published` && post.newsletterList !== null &&
    post.newsletterSentAt === null && post.publishAt !== null &&
    now - new Date(post.publishAt).getTime() > NEWSLETTER_HOLD_AFTER_MS
}

/** The mailing list and delivery results for a blog post. */
export interface BlogPostNewsletter {
  /** The mailing list the post is emailed to when it goes live, or `null` for none. */
  newsletterList: string | null
  /** When its newsletter issue was queued; set once ever. */
  newsletterSentAt: string | null
  /** How many confirmed subscribers the list had when the issue was queued. */
  newsletterRecipients: number | null
  /** Worker results on the admin detail read, once sending starts. Older logs can lack counts. */
  newsletterOutcome?: {
    sent: number | null
    /** Distinct failure marks without a success. Temporary marks expire on completion. */
    failed: number | null
    /** Includes unclassified errors and temporary failures. Never add this to failed. */
    lastAttemptFailed: number | null
    /** Remaining worker audience, known only after completion. */
    skipped: number | null
    completedAt: string | null
  }
}
