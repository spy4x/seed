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
