import { createStoreLimiter } from "@spy4x/platform/rate-limit"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import { FEEDBACK_DAILY_MAX } from "@domain/feedback"
import type { FeedbackHandlerDependencies } from "../features/feedback/handlers.ts"
import { kv } from "../services/cache.ts"
import { db } from "../services/db.ts"

const daily = createStoreLimiter(
  createRedisRateLimitStore(kv, { keyPrefix: `ratelimit-feedback` }),
  { windowMs: 86_400_000, limit: FEEDBACK_DAILY_MAX },
)

/** What the feedback handler runs on: the feedback table and each person's daily allowance. */
export const feedbackDependencies: FeedbackHandlerDependencies = {
  feedback: db.feedback,
  allow: async (userId) => (await daily.check(`user:${userId}`)).allowed,
}
