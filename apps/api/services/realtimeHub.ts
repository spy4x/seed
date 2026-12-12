import { type Actor, GuestReminderKind } from "@domain/identity"
import { RealtimeRequestError } from "@spy4x/realtime"
import { guestRefusal } from "../middlewares/guest-limits.ts"
import { createOperationRateLimits } from "../middlewares/operation-rate-limits.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import type { Operations } from "@spy4x/realtime/operations"
import { createGroupOperations } from "../features/groups/operations.ts"
import { createOnboardingOperations } from "../features/onboarding/operations.ts"
import { createPreferencesOperations } from "../features/preferences/operations.ts"
import { createWeeklyDigestOperations } from "../features/weekly-digest/operations.ts"
import { createProfileOperations } from "../features/profile/operations.ts"
import { createFeedbackOperations } from "../features/feedback/operations.ts"
import { createPushOperations } from "../features/push/operations.ts"
import { createPictureOperations } from "../features/profile/picture.ts"
import { createNotesOperations } from "../features/notes/switch.ts"
import { createAttachmentOperations } from "../features/attachments/attachments.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { createTagOperations } from "../features/tags/operations.ts"
import { signIn } from "./auth.ts"
import { kv } from "./cache.ts"
import { commandBus } from "./commandBus.ts"
import { config } from "./config.ts"
import { db } from "./db.ts"
import { groupListCursor } from "./group-list-cursor.ts"
import { log } from "./log.ts"
import { noteListCursor } from "./note-list-cursor.ts"
import { queryBus } from "./queryBus.ts"
import { Realtime } from "./realtime.ts"

/** The per-person budget both adapters spend from; they `identify` each call's caller. */
export const operationRateLimits = createOperationRateLimits({
  budget: config.operationBudget,
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
  onStoreError: (error) => log("error: operation rate limit store failed and was let pass", error),
})

/**
 * Everything the API can be asked to do by name (`note.create`). Each aggregate lists its own
 * operations once, and two adapters serve this one table: the socket ({@link realtime}) and
 * `POST /api/call/<name>` (`routes/call.ts`). Every call spends the caller's operation budget.
 */
export const operations: Operations<Actor> = operationRateLimits.limit({
  ...createGroupOperations({
    create: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    get: (query) => queryBus.execute(query),
    select: (command) => commandBus.execute(command),
    selected: (query) => queryBus.execute(query),
    rename: (command) => commandBus.execute(command),
    updateDetails: (command) => commandBus.execute(command),
    delete: (command) => commandBus.execute(command),
    restore: (command) => commandBus.execute(command),
    deleted: (query) => queryBus.execute(query),
    members: (query) => queryBus.execute(query),
    changes: (query) => queryBus.execute(query),
    setRole: (command) => commandBus.execute(command),
    removeMember: (command) => commandBus.execute(command),
    leave: (command) => commandBus.execute(command),
    moveAll: (command) => commandBus.execute(command),
    cursor: groupListCursor,
  }),
  ...createProfileOperations({
    get: (query) => queryBus.execute(query),
    update: (command) => commandBus.execute(command),
  }),
  ...createOnboardingOperations({
    get: (query) => queryBus.execute(query),
    mark: (command) => commandBus.execute(command),
  }),
  ...createPreferencesOperations({
    get: (query) => queryBus.execute(query),
    save: (command) => commandBus.execute(command),
    device: (command) => commandBus.execute(command),
  }),
  ...createWeeklyDigestOperations({
    get: (query) => queryBus.execute(query),
    save: (command) => commandBus.execute(command),
  }),
  ...createFeedbackOperations({ send: (command) => commandBus.execute(command) }),
  ...createPushOperations({
    // A guest needs a sign-in method first, on the socket as over REST.
    register: async (command) => {
      if (await db.guests.isGuest(command.data.actor.userId)) {
        const { error } = guestRefusal("push")
        throw new RealtimeRequestError(error.code, error.message, error.details, error)
      }
      return await commandBus.execute(command)
    },
    remove: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
  }),
  // Tags stay on with NOTES=false: a product tags its own records without the notes.
  ...createTagOperations({
    create: (command) => commandBus.execute(command),
    update: (command) => commandBus.execute(command),
    delete: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    get: (query) => queryBus.execute(query),
  }),
  // Off with NOTES=false: none, so their names are refused as unknown operations.
  ...createNotesOperations(config.notes, {
    commandBus,
    queryBus,
    cursor: noteListCursor,
    // A guest's first note gets the reminder to keep it; sent once, and only to guests.
    noteCreated: (userId) => signIn.guests.remind(userId, GuestReminderKind.FirstNote),
  }),
  // Every attachment kind's operations: `attachment.*` for the notes' kind, off with NOTES=false.
  ...createAttachmentOperations(attachmentKinds(config.notes), {
    sign: (command) => commandBus.execute(command),
    confirm: (command) => commandBus.execute(command),
    cancel: (command) => commandBus.execute(command),
    remove: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    download: (query) => queryBus.execute(query),
  }),
  ...createPictureOperations({
    sign: (command) => commandBus.execute(command),
    confirm: (command) => commandBus.execute(command),
    cancel: (command) => commandBus.execute(command),
    remove: (command) => commandBus.execute(command),
  }),
})

/** The API's one realtime socket service; see {@link Realtime}. */
export const realtime = new Realtime({
  entitledSession: (sessionId) => signIn.entitledSession(sessionId),
  memberUserIds: (groupId) => db.group.listMemberUserIds(groupId),
  operations,
  identify: operationRateLimits.identify,
  log,
})
