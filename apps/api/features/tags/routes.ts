import { createTagsRoute } from "../../routes/tags.ts"
import type { FeatureRoute } from "../feature-routes.ts"

/**
 * The tags aggregate's REST route, registered in `apps/api/features/feature-routes.ts`.
 * Tags stay on with `NOTES=false`: a product tags its own records without the notes.
 */
export const tagsFeatureRoute: FeatureRoute = {
  path: `/groups/:groupId/tags`,
  routes: ({ queryBus }) =>
    createTagsRoute({
      list: (query) => queryBus.execute(query),
    }),
}
