import type { Hono, MiddlewareHandler } from "hono"
import { preferencesDefinition } from "@domain/identity"
import type { APIContext } from "../../_types.ts"
import type { BlogUploadTokens } from "../../services/blog-upload-tokens.ts"
import type { BlogVideos } from "../../services/blog-videos.ts"
import type { OperatorTokens } from "../../services/operator-tokens.ts"
import { type AdminRouteDependencies, createAdminRoute } from "./+routes.ts"
import { createAdminBlogComments, createAdminBlogCommentsRoutes } from "./blog-comments.ts"
import { createAdminBlogUploadTokensRoute } from "./blog-upload-tokens.ts"
import { createBlogVideosRoute } from "./blog-videos.ts"
import type { AdminModuleContext } from "./module.ts"
import { operatorMcpStores } from "./operator-mcp-tools.ts"
import { createOperatorMcpRoute, type OperatorMcpDependencies } from "./operator-mcp.ts"
import { createAdminOperatorTokensRoute } from "./operator-tokens.ts"
import { createAdminOwnPreferencesRoute } from "./own-preferences.ts"
import { adminModuleRoutes } from "./registry.ts"

/** What everything under `/api/admin` is built from. `index.ts` passes the singletons. */
export interface AdminAreaDependencies extends Omit<AdminRouteDependencies, `modules`> {
  /** What every module builds its routes from; the operator MCP server reads the same stores. */
  context: AdminModuleContext
  /** The budgets and the error report of the routes that take a token instead of a session. */
  tokenOptions: Pick<OperatorMcpDependencies, `limitByIp` | `limitByToken` | `reportError`>
  /** The stricter limit of a step that checks the password. */
  passwordLimit: MiddlewareHandler<APIContext>
  blogUploadTokens: BlogUploadTokens
  blogVideos: BlogVideos
  operatorTokens: OperatorTokens
  /** The operator's half of "view as" (`createViewAsRoutes().admin`). */
  viewAs: Hono<APIContext>
}

/**
 * Mounts everything under `/api/admin` on `app`: the two servers that take a token, then the
 * operator area. Mount a new admin route here, never in `index.ts`: `mount.test.ts` reads the
 * routes this function mounts and fails when one hides another.
 */
export function mountAdminArea(
  app: Hono<APIContext>,
  {
    context,
    tokenOptions,
    passwordLimit,
    blogUploadTokens,
    blogVideos,
    operatorTokens,
    viewAs,
    ...gate
  }: AdminAreaDependencies,
): void {
  const { db, sql, limit } = context
  // Mounted before the operator area, so these routes answer first and its session gate never runs
  // for them: they take an upload token only. Every other `/admin/blog` path falls through to it.
  app.route(
    `/admin/blog`,
    createBlogVideosRoute({
      authenticate: (c, presented) => blogUploadTokens.authenticate(c, presented),
      videos: blogVideos,
      limitByIp: tokenOptions.limitByIp,
      limitByToken: tokenOptions.limitByToken,
    }),
  )
  app.route(
    `/admin/mcp`,
    createOperatorMcpRoute({
      lookup: (c, presented) => operatorTokens.lookup(c, presented),
      audit: (...row) => db.operatorTokens.audit(...row),
      isPublicDemoAdmin: gate.isPublicDemoAdmin,
      ...operatorMcpStores(context),
      ...tokenOptions,
    }),
  )
  // The operator area and its modules. The gate answers 404 to anyone below operator.
  app.route(
    `/admin`,
    createAdminRoute({
      ...gate,
      modules: adminModuleRoutes(context, viewAs).concat(
        createAdminBlogCommentsRoutes({
          limit,
          comments: createAdminBlogComments(sql),
          cursorSecret: context.cursorSecret,
        }),
        createAdminBlogUploadTokensRoute({ limit, passwordLimit, tokens: blogUploadTokens }),
        createAdminOperatorTokensRoute({ limit, passwordLimit, tokens: operatorTokens }),
        createAdminOwnPreferencesRoute({
          limit,
          read: async (userId) =>
            preferencesDefinition.resolve(await db.preferences.store.read(String(userId))),
        }),
      ),
    }),
  )
}
