import { QueryHandler } from "@spy4x/platform/cqrs"
import { UserProfileGetQuery } from "@api/cqrs/queries.ts"
import type { AppDbBase } from "@api/services/db-base.ts"

export function createUserProfileGetHandler(db: AppDbBase): QueryHandler<UserProfileGetQuery> {
  return async (query) => {
    // The image worker changes picture_state in Postgres without updating the user cache.
    const user = await db.user.findOne({ id: query.data.actor.userId })
    if (!user || user.deletedAt) {
      throw new Error("User not found")
    }
    return { user }
  }
}
