import { type Actor, GuestReminderKind } from "@domain/identity"
import { OpenReads } from "../middlewares/open-reads.ts"
import { createOperationRateLimits } from "../middlewares/operation-rate-limits.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import type { Operations } from "@spy4x/realtime/operations"
import { groupOperationsOnBuses } from "../features/groups/operations.ts"
import { onboardingOperationsOnBuses } from "../features/onboarding/operations.ts"
import { preferencesOperationsOnBuses } from "../features/preferences/operations.ts"
import { weeklyDigestOperationsOnBuses } from "../features/weekly-digest/operations.ts"
import { profileOperationsOnBuses } from "../features/profile/operations.ts"
import { feedbackOperationsOnBuses } from "../features/feedback/operations.ts"
import { pushOperationsOnBuses } from "../features/push/operations.ts"
import { pictureOperationsOnBuses } from "../features/profile/picture.ts"
import { createNotesOperations } from "../features/notes/switch.ts"
import { attachmentOperationsOnBuses } from "../features/attachments/attachments.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { tagOperationsOnBuses } from "../features/tags/operations.ts"
import { signIn } from "./auth.ts"
import { kv } from "./cache.ts"
import { commandBus } from "./commandBus.ts"
import { config } from "./config.ts"
import { db } from "./db.ts"
import { groupListCursor, noteListCursor } from "./list-cursors.ts"
import { log } from "./log.ts"
import { queryBus } from "./queryBus.ts"
import { Realtime } from "./realtime.ts"

/** The per-person budget both adapters spend from; they `identify` each call's caller. */
export const operationRateLimits = createOperationRateLimits({
  budget: config.operationBudget,
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
  onStoreError: (error) => log("error: operation rate limit store failed and was let pass", error),
})

/** The large answers open now, over REST, `/api/call`, the token API and the socket together. */
export const openReads = new OpenReads()

/** What every feature's operations dispatch through. */
const buses = { commandBus, queryBus }

/**
 * Everything the API can be asked to do by name (`note.create`). Each aggregate lists its own
 * operations once, and two adapters serve this one table: the socket ({@link realtime}) and
 * `POST /api/call/<name>` (`routes/call.ts`). Every call spends the caller's operation budget.
 */
export const operations: Operations<Actor> = operationRateLimits.limit({
  ...groupOperationsOnBuses({ ...buses, cursor: groupListCursor }),
  ...profileOperationsOnBuses(buses),
  ...onboardingOperationsOnBuses(buses),
  ...preferencesOperationsOnBuses(buses),
  ...weeklyDigestOperationsOnBuses(buses),
  ...feedbackOperationsOnBuses(buses),
  ...pushOperationsOnBuses(buses),
  // Tags stay on with NOTES=false: a product tags its own records without the notes.
  ...tagOperationsOnBuses(buses),
  // Off with NOTES=false: none, so their names are refused as unknown operations.
  ...createNotesOperations(config.notes, {
    ...buses,
    cursor: noteListCursor,
    // A guest's first note gets the reminder to keep it; sent once, and only to guests.
    noteCreated: (userId) => signIn.guests.remind(userId, GuestReminderKind.FirstNote),
  }),
  // Every attachment kind's operations: `attachment.*` for the notes' kind, off with NOTES=false.
  ...attachmentOperationsOnBuses(attachmentKinds(config.notes), buses),
  ...pictureOperationsOnBuses(buses),
})

/** The API's one realtime socket service; see {@link Realtime}. */
export const realtime = new Realtime({
  entitledSession: (sessionId) => signIn.entitledSession(sessionId),
  memberUserIds: (groupId) => db.group.listMemberUserIds(groupId),
  operations: openReads.limit(operations),
  identify: (actor, caller) =>
    openReads.identify(operationRateLimits.identify(actor, caller), caller),
  log,
})
