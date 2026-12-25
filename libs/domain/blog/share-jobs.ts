/** The jobs that read how a post's shared copies did (docs/blog.md, "Sharing results"). */

/** The repeating job that reads how each posted copy did on the channels that report it. */
export const BLOG_SHARE_RESULTS_JOB = `blog.share-results`

/** The one-off job, its aggregate id the share id, that reads one posted copy's numbers now. */
export const BLOG_SHARE_READ_JOB = `blog.share-read`
