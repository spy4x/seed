import type { FileStore, ServerFiles } from "@server/files/files.ts"
import { NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import type { AttachmentKind } from "@server/attachments/kind.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import type { CatalogSetup } from "@server/catalog/setup.ts"
import type { WebsiteStatsContext } from "./stats.ts"
import type { Hono, MiddlewareHandler } from "hono"
import type { RateLimitDecision } from "@spy4x/platform/rate-limit"
import type postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import type {
  PushDevicesUpdatedEvent,
  UserProfileUpdatedEvent,
  UserSignedOutEvent,
  WeeklyDigestUpdatedEvent,
} from "@api/cqrs/events.ts"
import type { AppDbBase } from "@api/services/db-base.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import type { AdminIntegrationSettings, SignUpMode } from "@domain/identity"
import type { BlogChannelKind } from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import type { OpenUploads } from "../../middlewares/open-uploads.ts"

/** The answer to anyone below operator, on every path: the area does not exist for them. */
export const ADMIN_NOT_FOUND = "Not found"

/** The attachment kinds `context` serves: its own list, else the registry's for its notes. */
export function servedAttachmentKinds(context: AdminModuleContext): readonly AttachmentKind[] {
  return context.attachmentKinds ?? attachmentKinds(context.notes ?? NOTES_ON)
}

/** What every operator-area module may build its routes from. `index.ts` passes the singletons. */
export interface AdminModuleContext {
  db: AppDbBase
  /** The raw client, for the reads and library stores `db` does not wrap. */
  sql: postgres.Sql
  /** The mail subscriptions' keys, or `null` when they are off. */
  subscribers: SubscribersSetup | null
  /** The normal per-user budget the session routes spend too. Every module route spends it. */
  limit: MiddlewareHandler<APIContext>
  /** The upload limit every route that reads a file shares, the product's own included. */
  uploads: OpenUploads
  /** The groups module's image tiles' own per-user budget (`createAuthRateLimits().thumbnail`). */
  thumbnailLimit: MiddlewareHandler<APIContext>
  /**
   * Spends one of an address's reset links, from the budget "Forgot password" spends too
   * (`createAuthRateLimits().resetByAddress`). Throws when its store fails.
   */
  resetByAddress(email: string): Promise<RateLimitDecision>
  /**
   * Closes a person's sockets after their sessions end, or tells their open tabs that their push
   * devices, their profile or their weekly digest changed.
   */
  emit(
    event:
      | UserSignedOutEvent
      | PushDevicesUpdatedEvent
      | UserProfileUpdatedEvent
      | WeeklyDigestUpdatedEvent,
  ): void
  now(): Date
  /** The secret that signs the audit log's page cursors, the one note cursors use. */
  cursorSecret: string
  /** Whether the cache (Valkey) answers, for the System page. */
  cacheConnected(): Promise<boolean>
  /** Whether the file store answers, for the System page; `null` while files are off. */
  fileStoreReachable: (() => Promise<boolean>) | null
  /** Reads a small file from the file store (`FileStore.read`). */
  readFile: FileStore["read"]
  /** The release tag and commit the API was built from, or `null` each for a local build. */
  build: { version: string | null; commit: string | null }
  /** Who may make an account (`SIGN_UP`), for the System page. */
  signUp: SignUpMode
  /** Whether this is a demo (`DEMO_MODE=true`), which sends no operator's text to anyone. */
  demo: boolean
  /** Whether the bot check is on (both `TURNSTILE_*` keys set), for the System page. */
  botCheck: boolean
  integrations: AdminIntegrationSettings
  /**
   * The public website's address from `MPA_DOMAIN` (`readSiteUrl`), or `null` while it is not
   * deployed. Read on its own, so it holds while the newsletter is off.
   */
  siteUrl: string | null
  /**
   * When the LinkedIn sign-in expires (`LINKEDIN_TOKEN_EXPIRES_AT`, `readLinkedinExpiry`), or
   * `null` when unset. Only the date: the token never reaches the API. Left out, it is `null`.
   */
  linkedinExpiresAt?: string | null
  /**
   * The env keys each automatic blog kind lacks (`missingAutoPostKeys`): names only, never a
   * value. Left out, it is empty.
   */
  autoPostMissingKeys?: Partial<Record<BlogChannelKind, string[]>>
  /** The payment provider for the billing module; `provider` is `null` while billing is off. */
  billing: {
    provider: Required<BillingProvider> | null
    graceDays: number
    dashboardUrl: string | null
  }
  /** Whether the catalog is on (`CATALOG=true`), with its currency and languages. */
  catalog: CatalogSetup
  /** Whether the notes are on (`readNotesSetup`); left out, they are. */
  notes?: NotesSetup
  /**
   * The attachment kinds the API serves (`attachmentKinds`); left out, `attachmentKinds(notes)`.
   * The group's file routes and the admin app's Files tab follow it, not the notes.
   */
  attachmentKinds?: readonly AttachmentKind[]
  /** The file store's server-side writes, for files that pass through the API. */
  files: Pick<ServerFiles, `put` | `read` | `readRange` | `delete`>
  /** Stats' Umami settings, or which are missing, and the website's item address. */
  websiteStats: WebsiteStatsContext
  /** Whether search insights collection is on (`SEARCH_INSIGHTS`); left out, it is. */
  searchInsights?: boolean
}

/**
 * One module of the operator area's API (`docs/admin-modules.md`). Its routes are mounted under
 * `/api/admin` behind the gate in `+routes.ts`, which has already refused anyone below operator
 * and every cross-site write, so a module adds no check of its own for either.
 */
export interface AdminApiModule {
  /** The same id as the admin app's module (`apps/admin/src/modules/`). */
  id: string
  /**
   * Whether the module is on, for a module a product turns on with a setting. Off, its routes are
   * not mounted and `GET /api/admin/modules` leaves it out, so the admin app hides it. Omitted: on.
   */
  enabled?(context: AdminModuleContext): boolean
  routes(context: AdminModuleContext): Hono<APIContext>
}
