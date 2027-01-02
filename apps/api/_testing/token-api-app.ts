import { Hono } from "hono"
import { CommandBus, type Query, QueryBus } from "@spy4x/platform/cqrs"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { createIdempotencyMiddleware, MemoryIdempotencyStore } from "@spy4x/server/idempotency"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ApiTokenAccess } from "@domain/api-tokens"
import {
  AttachmentCancelCommand,
  AttachmentConfirmCommand,
  AttachmentDownloadQuery,
  AttachmentListQuery,
  AttachmentRemoveCommand,
  AttachmentSignCommand,
} from "@domain/attachments"
import { FREE_PLAN_ID } from "@domain/billing"
import {
  GroupActivityQuery,
  GroupChangesQuery,
  GroupExportCommand,
  GroupGetQuery,
  GroupMembersQuery,
  GroupRole,
} from "@domain/groups"
import { type Actor, UserMFAStatus } from "@domain/identity"
import {
  NoteAddedWidgetQuery,
  NoteCreateCommand,
  NoteDeleteCommand,
  NoteGetQuery,
  NoteListQuery,
  NoteRestoreCommand,
  NoteSearchQuery,
  NoteSeriesWidgetQuery,
  NoteTotalWidgetQuery,
  NoteUpdateCommand,
} from "@domain/notes"
import {
  TagCreateCommand,
  TagDeleteCommand,
  TagGetQuery,
  TagListQuery,
  TagUpdateCommand,
} from "@domain/tags"
import type { LiveApiToken } from "@server/api-tokens/api-tokens.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { useCommandMiddleware } from "../cqrs/command-middleware.ts"
import { createEntitlementGate } from "../cqrs/entitlement-gate.ts"
import { createGuestGate } from "../cqrs/guest-gate.ts"
import { ENTITLEMENT_NEEDS } from "../cqrs/entitlement-needs.ts"
import { createSessionGate } from "../cqrs/session-gate.ts"
import { tokenMessagesOf, TokenNeed } from "../cqrs/token-scope.ts"
import {
  createNoteCreateHandler,
  createNoteDeleteHandler,
  createNoteGetHandler,
  createNoteListHandler,
  createNoteRestoreHandler,
  createNoteSearchHandler,
  createNoteUpdateHandler,
} from "../features/notes/handlers.ts"
import { createNoteSearchLimit } from "../features/notes/search-rate-limit.ts"
import {
  createNoteAddedWidgetHandler,
  createNoteSeriesWidgetHandler,
  createNoteTotalWidgetHandler,
} from "../features/notes/widgets.ts"
import {
  createTagCreateHandler,
  createTagDeleteHandler,
  createTagGetHandler,
  createTagListHandler,
  createTagUpdateHandler,
} from "../features/tags/handlers.ts"
import {
  createAttachmentCancelHandler,
  createAttachmentConfirmHandler,
  createAttachmentDownloadHandler,
  createAttachmentListHandler,
  createAttachmentRemoveHandler,
  createAttachmentSignHandler,
} from "../features/attachments/attachments.ts"
import { createGroupActivityHandler } from "../features/groups/activity.ts"
import { createGroupFileRateLimits } from "../features/groups/file-rate-limits.ts"
import { createGroupExportHandler } from "../features/groups/files.ts"
import {
  createGroupChangesHandler,
  createGroupGetHandler,
  createGroupMembersHandler,
} from "../features/groups/handlers.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { OpenReads } from "../middlewares/open-reads.ts"
import { createTokenRateLimits } from "../middlewares/token-rate-limits.ts"
import {
  createTokenApiRoute,
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "../routes/token-api.ts"
import type { APIContext } from "../_types.ts"
import { apiError } from "./api-error.ts"
import { buildAuthData } from "./fake-auth.ts"
import { memoryFiles, memoryNoteAttachments } from "./memory-attachments.ts"
import { MemoryGroupRepository } from "./memory-groups.ts"
import { MemoryNoteRepository, roles } from "./memory-notes.ts"
import { MemoryTagRepository } from "./memory-tags.ts"

/**
 * The token API over real buses, the real session gate and the real note, tag, note file and group
 * read handlers, with notes, tags, groups, files and the file store in memory: what a token may reach is
 * decided where the SPA's requests are decided too. Only the token lookup is a stand-in; `tests/integration/api-tokens.integration.test.ts` covers it.
 */

export const API = "http://app.example.com/api/v1"
export const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
/** A group the owner belongs to as well, but no token here is for. */
export const otherGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"
/** A group where the owner is only a viewer. */
export const viewerGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111004"
export const noteId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
export const OWNER = 1

export const READER = "tpl_reader000000000000000"
export const WRITER = "tpl_writer000000000000000"
export const WRITER_TWO = "tpl_writer200000000000000"
export const VIEWER_WRITER = "tpl_viewer000000000000000"
/** A read-only token of the group where the owner is a viewer. */
export const VIEWER_READER = "tpl_viewerreader000000000"

function live(id: string, group: string, access: ApiTokenAccess): LiveApiToken {
  return { id, userId: OWNER, userMfa: UserMFAStatus.NOT_CONFIGURED, groupId: group, access }
}

/** The live tokens, by the secret a request presents. */
export const TOKENS = new Map<string, LiveApiToken>([
  [READER, live("token-reader", groupId, ApiTokenAccess.READ)],
  [WRITER, live("token-writer", groupId, ApiTokenAccess.WRITE)],
  [WRITER_TWO, live("token-writer-two", groupId, ApiTokenAccess.WRITE)],
  [VIEWER_WRITER, live("token-viewer", viewerGroupId, ApiTokenAccess.WRITE)],
  [VIEWER_READER, live("token-viewer-reader", viewerGroupId, ApiTokenAccess.READ)],
])

/** Where the MCP endpoint's 401 sends a client to find the authorization server. */
export const RESOURCE_METADATA_URL =
  "https://app.example.com/.well-known/oauth-protected-resource/api/v1/mcp"

/** An OAuth access token, which `/mcp` alone looks up. */
export const GRANT = "oauth-access-token"
const GRANTS = new Map([[GRANT, live("approval", groupId, ApiTokenAccess.WRITE)]])

/** A rate-limit store in memory. */
export function memoryKv() {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

/** A rate-limit store whose backend fails on every call. */
function downKv() {
  const down = () => Promise.reject(new Error(`store down`))
  return createKvStore({ backend: { get: down, set: down, delete: down } })
}

/** A query of a product's resource, as a test stands one in: it reads the actor it is sent with. */
export class PingQuery implements Query<{ actor: Actor; groupId: string }, { actor: Actor }> {
  readonly __resultType?: { actor: Actor }
  constructor(public data: { actor: Actor; groupId: string }) {}
}

/** A query no resource names: a token may never send it. */
export class UnnamedQuery implements Query<{ actor: Actor; groupId: string }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor; groupId: string }) {}
}

/** An error only the test resource knows how to answer. */
class PingError extends Error {}

/**
 * A product's resource, as a test stands one in: `GET /groups/:groupId/ping` sends `PingQuery`,
 * `/unnamed` sends a message it does not name, and `/broken` throws its own error, answered 418.
 */
export const PING_RESOURCE: TokenApiResource = {
  messages: new Map([[PingQuery, TokenNeed.READ]]),
  routes: ({ queryBus }) => {
    const app = new Hono<TokenApiContext>()
    app.get("/groups/:groupId/ping", async (c) => {
      const query = new PingQuery({ actor: tokenActorOf(c), groupId: c.req.param("groupId") })
      return c.json(await queryBus.execute(query))
    })
    app.get("/groups/:groupId/unnamed", async (c) => {
      const query = new UnnamedQuery({ actor: tokenActorOf(c), groupId: c.req.param("groupId") })
      return c.json(await queryBus.execute(query))
    })
    app.get("/groups/:groupId/broken", () => {
      throw new PingError("broken")
    })
    return app
  },
  errorResponse: (c, error) =>
    c.json({ ping: error instanceof PingError ? `refused` : `other` }, 418),
}

/**
 * The token API on in-memory stores, `limit` requests a window per budget. With `ipStoreDown` the
 * address budget's store throws on every call, as when Valkey is down, and the failure is recorded
 * in `storeErrors` instead of thrown. Commands pass the idempotency store and the entitlement gate
 * as in the app; a search spends the owner's real search budget. The note widgets count the live
 * notes of the group on every day, and the group has no start day, so no period compares.
 *
 * The plan catalog comes from the test file (`tokenApiAppOn(TEST_PLANS, testUsage)`): only a test
 * may import the tests' catalog (`tests/test-catalog-boundary.test.ts`).
 */
export function tokenApiAppOn(plans: EntitlementGate[`plans`], usage: UsageOf) {
  return (
    limit = 100,
    ipStoreDown = false,
    notesSetup: NotesSetup = NOTES_ON,
    extra: TokenApiResource[] = [],
    filesOn = true,
    countError: Error | null = null,
  ) => buildApp(plans, usage, limit, ipStoreDown, notesSetup, extra, filesOn, countError)
}

/** What one person may sign in the test app: two files, a mebibyte in all. */
export const UPLOAD_BUDGET = { files: 2, bytes: 1024 * 1024 }

type EntitlementGate = Parameters<typeof createEntitlementGate>[0]

/** `testUsage` from the tests' catalog: every count it is not given rejects. */
type UsageOf = (
  counts: { maxNotes: (groupId: string) => Promise<number> },
) => EntitlementGate[`usage`]

function buildApp(
  plans: EntitlementGate[`plans`],
  usage: UsageOf,
  limit: number,
  ipStoreDown: boolean,
  notesSetup: NotesSetup,
  extra: TokenApiResource[],
  filesOn: boolean,
  countError: Error | null,
) {
  const groups = roles({
    [`${groupId}:${OWNER}`]: GroupRole.OWNER,
    [`${otherGroupId}:${OWNER}`]: GroupRole.OWNER,
    [`${viewerGroupId}:${OWNER}`]: GroupRole.VIEWER,
  })
  const notes = new MemoryNoteRepository(groups)
  const dependencies = { notes, groups }
  const tags = new MemoryTagRepository(notes)
  const tagDependencies = { tags, groups }
  const files = memoryFiles()
  const attachments = memoryNoteAttachments(notes)
  const attachmentDependencies = {
    kinds: [noteAttachmentKind],
    attachments: () => attachments,
    groups,
    files: files.store,
    recordFileAccess: () => {
      throw new Error(`A personal token cannot act as an operator`)
    },
    plans: {
      of: () =>
        Promise.resolve({
          limits: { maxAttachments: null, storageBytes: null } as never,
          rules: { maxFileBytes: 1024 * 1024, maxPerRecord: 10 },
        }),
    },
    budget: UPLOAD_BUDGET,
  }
  const resources = [
    ...createTokenApiResources({
      notes: notesSetup,
      filesOn,
      noteListCursor: {
        encode: () => Promise.resolve("next"),
        decode: () => Promise.resolve({ updatedAt: new Date(0), id: noteId }),
      },
      activityCursor: {
        encode: (_userId, _groupId, pageKey) => Promise.resolve(`after-${pageKey.id}`),
        decode: (cursor) => Promise.resolve({ id: cursor.replace(`after-`, ``) }),
      },
      exportByUser: createGroupFileRateLimits({ store: () => memoryKv() }).exportByUser,
    }),
    ...extra,
  ]
  const sessionGate = createSessionGate([], tokenMessagesOf(resources))
  const commands = new CommandBus()
  commands.use(sessionGate)
  useCommandMiddleware(commands, {
    guests: createGuestGate({ isGuest: () => Promise.resolve(false) }),
    idempotency: createIdempotencyMiddleware({ store: new MemoryIdempotencyStore({}) }),
    entitlements: createEntitlementGate({
      billingEnabled: true,
      plans,
      planOf: () => Promise.resolve({ planId: FREE_PLAN_ID, ownerPlanId: null }),
      roleOf: (group, user) => groups.roleOf(group, user),
      usage: usage({
        maxNotes: (group) =>
          Promise.resolve(
            [...notes.notes.values()].filter((note) => note.groupId === group).length,
          ),
      }),
      exists: { maxNotes: async (group, id) => (await notes.get(group, id)) !== null },
    }, ENTITLEMENT_NEEDS),
  })
  commands.register(NoteCreateCommand, createNoteCreateHandler(dependencies))
  commands.register(NoteUpdateCommand, createNoteUpdateHandler(dependencies))
  commands.register(NoteDeleteCommand, createNoteDeleteHandler(dependencies))
  commands.register(NoteRestoreCommand, createNoteRestoreHandler(dependencies))
  commands.register(TagCreateCommand, createTagCreateHandler(tagDependencies))
  commands.register(TagUpdateCommand, createTagUpdateHandler(tagDependencies))
  commands.register(TagDeleteCommand, createTagDeleteHandler(tagDependencies))
  commands.register(AttachmentSignCommand, createAttachmentSignHandler(attachmentDependencies))
  commands.register(
    AttachmentConfirmCommand,
    createAttachmentConfirmHandler(attachmentDependencies),
  )
  commands.register(AttachmentCancelCommand, createAttachmentCancelHandler(attachmentDependencies))
  commands.register(AttachmentRemoveCommand, createAttachmentRemoveHandler(attachmentDependencies))
  const stores = new Map<string, ReturnType<typeof memoryKv>>()
  const store = (name: string) => stores.get(name) ?? stores.set(name, memoryKv()).get(name)!
  const queries = new QueryBus()
  queries.use(sessionGate)
  queries.register(NoteListQuery, createNoteListHandler(dependencies))
  queries.register(NoteGetQuery, createNoteGetHandler(dependencies))
  queries.register(TagListQuery, createTagListHandler(tagDependencies))
  queries.register(TagGetQuery, createTagGetHandler(tagDependencies))
  queries.register(AttachmentListQuery, createAttachmentListHandler(attachmentDependencies))
  queries.register(AttachmentDownloadQuery, createAttachmentDownloadHandler(attachmentDependencies))
  queries.register(
    NoteSearchQuery,
    createNoteSearchHandler({ notes, searchAllowed: createNoteSearchLimit({ store }) }),
  )
  const live = (group: string) =>
    [...notes.notes.values()].filter((note) => note.groupId === group).length
  const widgets = {
    groups,
    overview: {
      dailyTotals: (group: string, range: { from: string; to: string }) =>
        Promise.resolve(
          Array.from(
            { length: (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1 },
            () => live(group),
          ),
        ),
      added: (group: string) => Promise.resolve(live(group)),
      startDay: () => Promise.resolve(null),
    },
  }
  queries.register(NoteTotalWidgetQuery, createNoteTotalWidgetHandler(widgets))
  queries.register(NoteAddedWidgetQuery, createNoteAddedWidgetHandler(widgets))
  queries.register(NoteSeriesWidgetQuery, createNoteSeriesWidgetHandler(widgets))
  // The group of each token here, with the owner's role in it: one repository per group, as the
  // memory repository answers for any group id.
  const groupRepositories = new Map([
    [groupId, new MemoryGroupRepository(groupId, { [OWNER]: GroupRole.OWNER })],
    [viewerGroupId, new MemoryGroupRepository(viewerGroupId, { [OWNER]: GroupRole.VIEWER })],
  ])
  const inGroup = <M extends { data: { groupId: string } }, R>(
    build: (repository: MemoryGroupRepository) => (message: M) => Promise<R>,
  ) =>
  (message: M) => build(groupRepositories.get(message.data.groupId)!)(message)
  queries.register(GroupGetQuery, inGroup(createGroupGetHandler))
  queries.register(GroupMembersQuery, inGroup(createGroupMembersHandler))
  queries.register(
    GroupChangesQuery,
    inGroup((repository) =>
      createGroupChangesHandler(repository, {
        // Echo the optional paging inputs so tests can see which reached the reader.
        read: (_group, after, window, fullReadSince) =>
          Promise.resolve({
            status: `changes`,
            after,
            through: after,
            current: fullReadSince ?? window ?? after,
            more: false,
            upserts: {},
            tombstones: [],
          }),
      })
    ),
  )
  queries.register(
    GroupActivityQuery,
    inGroup((repository) =>
      createGroupActivityHandler(repository, {
        list: (_group, page) =>
          Promise.resolve({ events: [], nextPageKey: page.after ? null : { id: `5` } }),
      })
    ),
  )
  const notUsed = () => {
    throw new Error(`Not used`)
  }
  commands.register(
    GroupExportCommand,
    createGroupExportHandler({
      roleOf: (group, user) => groups.roleOf(group, user),
      porter: {
        exportGroup: () =>
          Promise.resolve({
            fileName: `team-2026-12-19.json`,
            contentType: `application/json; charset=utf-8`,
            chunks: (async function* () {
              yield `{"a":`
              yield `1}`
            })(),
          }),
        check: notUsed,
        importGroup: notUsed,
      },
      newGroupAllowances: notUsed,
      freeGroupCap: notUsed,
    }),
  )
  const handled: string[] = []
  queries.register(PingQuery, (query) => Promise.resolve({ actor: query.data.actor }))
  queries.register(UnnamedQuery, () => (handled.push("UnnamedQuery"), Promise.resolve("served")))
  const refusals: string[] = []
  const reported: unknown[] = []
  const counted: string[] = []
  const storeErrors: unknown[] = []
  const limits = createTokenRateLimits({
    windowMs: 60_000,
    limit,
    store: (name) => ipStoreDown && name === `ratelimit-api-token-ip` ? downKv() : store(name),
    onStoreError: (error) => {
      if (!ipStoreDown) throw error
      storeErrors.push(error)
    },
  })
  const route = createTokenApiRoute({
    authenticate: (_c, presented) => Promise.resolve(TOKENS.get(presented ?? "") ?? null),
    resourceMetadataUrl: RESOURCE_METADATA_URL,
    authenticateGrant: (_c, presented) => Promise.resolve(GRANTS.get(presented ?? "") ?? null),
    commandBus: commands,
    queryBus: queries,
    limitByIp: limits.failuresByIp,
    limitByToken: limits.byToken,
    openReads: new OpenReads(),
    auditRefusal: (_c, tokenId, reason) => (
      refusals.push(`${tokenId} ${reason}`), Promise.resolve()
    ),
    reportError: (_c, error) => void reported.push(error),
    // The group of every counted request, in order; with `countError`, every count fails with it.
    countCall: (_c, group) =>
      countError ? Promise.reject(countError) : (counted.push(group), Promise.resolve()),
  }, resources)
  // `parseAuth` sets a signed-in session here, as it would for a browser with a cookie: the token
  // API must not use it.
  const app = new Hono<APIContext>().basePath("/api")
  app.use("*", async (c, next) => {
    c.set("requestId", "req-test-1")
    c.set("auth", buildAuthData())
    await next()
  })
  app.route("/v1", route)
  return { app, notes, tags, files, refusals, limits, storeErrors, handled, reported, counted }
}

export function headers(token?: string, ip = "198.51.100.7"): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-real-ip": ip,
    cookie: "sessionIdToken=1:token",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  }
}

export function createNote(app: Hono<APIContext>, token: string | undefined, group = groupId) {
  return app.request(`${API}/groups/${group}/notes`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ id: uuidV7(), title: "From a script", body: "" }),
  })
}

export async function errorCode(response: Response): Promise<string> {
  return (await apiError(response)).reason ?? ``
}
