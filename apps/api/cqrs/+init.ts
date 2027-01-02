import {
  GuestReminderKind,
  PictureCancelCommand,
  PictureConfirmCommand,
  PictureRemoveCommand,
  PictureSignCommand,
} from "@domain/identity"
import {
  createPictureCancelHandler,
  createPictureConfirmHandler,
  createPictureRemoveHandler,
  createPictureSignHandler,
} from "../features/profile/picture.ts"
import { pictureDependencies } from "./picture-dependencies.ts"
import { commandBus } from "@api/services/commandBus.ts"
import {
  AttachmentCancelCommand,
  AttachmentConfirmCommand,
  AttachmentDownloadQuery,
  AttachmentListQuery,
  AttachmentRemoveCommand,
  AttachmentSignCommand,
} from "@domain/attachments"
import {
  createAttachmentCancelHandler,
  createAttachmentConfirmHandler,
  createAttachmentDownloadHandler,
  createAttachmentListHandler,
  createAttachmentRemoveHandler,
  createAttachmentSignHandler,
} from "../features/attachments/attachments.ts"
import { attachmentDependencies } from "./attachment-dependencies.ts"
import { queryBus } from "@api/services/queryBus.ts"
import { eventBus, subscribe } from "@api/services/eventBus.ts"
import { db, sql } from "@api/services/db.ts"
import { createGuestGate } from "@api/cqrs/guest-gate.ts"
import { log, logger } from "@api/services/log.ts"
import { config } from "@api/services/config.ts"
import { createIdempotencyMiddleware, PostgresIdempotencyStore } from "@spy4x/server/idempotency"
import { entitlementGate } from "@api/cqrs/entitlements.ts"
import { useCommandMiddleware } from "@api/cqrs/command-middleware.ts"
import {
  FeedbackSendCommand,
  OnboardingMarkCommand,
  PreferencesDeviceCommand,
  PreferencesSaveCommand,
  PushRegisterCommand,
  PushRemoveCommand,
  UserProfileUpdateCommand,
  WeeklyDigestSaveCommand,
} from "@api/cqrs/commands.ts"
import {
  OnboardingGetQuery,
  PreferencesGetQuery,
  PushListQuery,
  UserProfileGetQuery,
  WeeklyDigestGetQuery,
} from "@api/cqrs/queries.ts"
import {
  GroupActivityQuery,
  GroupChangesQuery,
  GroupCreateCommand,
  GroupDeleteCommand,
  GroupDeletedListQuery,
  GroupExportCommand,
  GroupGetQuery,
  GroupImportCheckQuery,
  GroupImportCommand,
  GroupImportLimitsQuery,
  GroupImportUploadCheckQuery,
  GroupImportUploadDeleteCommand,
  GroupImportUploadImportCommand,
  GroupImportUploadPartCommand,
  GroupImportUploadStartCommand,
  GroupInvitationAcceptCommand,
  GroupInvitationCreateCommand,
  GroupInvitationDeclineCommand,
  GroupInvitationRevokeCommand,
  GroupInvitationsQuery,
  GroupLeaveCommand,
  GroupListQuery,
  GroupMemberRemoveCommand,
  GroupMemberRoleCommand,
  GroupMembersQuery,
  GroupMoveAllCommand,
  GroupRenameCommand,
  GroupRestoreCommand,
  GroupSelectCommand,
  GroupSelectedQuery,
  GroupTransferCommand,
  GroupUpdateDetailsCommand,
  InvitationPreviewQuery,
  MyInvitationsQuery,
} from "@domain/groups"
import {
  createInvitationAcceptHandler,
  createInvitationCreateHandler,
  createInvitationDeclineHandler,
  createInvitationListHandler,
  createInvitationPreviewHandler,
  createInvitationRevokeHandler,
  createMyInvitationsHandler,
} from "../features/groups/invitations.ts"
import { invitationDependencies } from "./invitation-dependencies.ts"
import { createUserProfileGetHandler } from "@api/cqrs/query-handlers/user-profile-get.ts"
import { createUserProfileUpdateHandler } from "../features/profile/handlers.ts"
import {
  createPushListHandler,
  createPushRegisterHandler,
  createPushRemoveHandler,
} from "../features/push/handlers.ts"
import {
  createOnboardingGetHandler,
  createOnboardingMarkHandler,
} from "../features/onboarding/handlers.ts"
import {
  createPreferencesDeviceHandler,
  createPreferencesGetHandler,
  createPreferencesSaveHandler,
} from "../features/preferences/handlers.ts"
import {
  createWeeklyDigestGetHandler,
  createWeeklyDigestSaveHandler,
} from "../features/weekly-digest/handlers.ts"
import { createFeedbackSendHandler } from "../features/feedback/handlers.ts"
import { feedbackDependencies } from "./feedback-dependencies.ts"
import {
  createGroupChangesHandler,
  createGroupCreateHandler,
  createGroupDeletedListHandler,
  createGroupDeleteHandler,
  createGroupGetHandler,
  createGroupLeaveHandler,
  createGroupListHandler,
  createGroupMemberRemoveHandler,
  createGroupMemberRoleHandler,
  createGroupMembersHandler,
  createGroupMoveAllHandler,
  createGroupRenameHandler,
  createGroupRestoreHandler,
  createGroupSelectedHandler,
  createGroupSelectHandler,
  createGroupUpdateDetailsHandler,
} from "../features/groups/handlers.ts"
import {
  createGroupExportHandler,
  createGroupImportCheckHandler,
  createGroupImportHandler,
  createGroupImportLimitsHandler,
  createGroupImportUploadCheckHandler,
  createGroupImportUploadDeleteHandler,
  createGroupImportUploadImportHandler,
  createGroupImportUploadPartHandler,
  createGroupImportUploadStartHandler,
} from "../features/groups/files.ts"
import { createGroupActivityHandler } from "../features/groups/activity.ts"
import { wireGroupTransferHandler } from "./command-handlers/group-transfer-wiring.ts"
import { groupFileDependencies } from "./group-file-dependencies.ts"
import { freeGroupCap, groupPlanOf } from "./free-group-cap.ts"
import { signIn } from "@api/services/auth.ts"
import { getWebPush } from "@api/services/webPush.ts"
import {
  createNotificationListHandler,
  createNotificationMarkAllReadHandler,
  createNotificationMarkReadHandler,
  createNotificationUnreadCountHandler,
} from "../features/notifications/handlers.ts"
import {
  createImportCancelHandler,
  createImportCheckHandler,
  createImportCommitHandler,
  createImportCreateHandler,
  createImportGetHandler,
  createImportListHandler,
  createImportMayCreateHandler,
  createImportOptionsHandler,
  createImportUndoHandler,
  createImportUploadCompleteHandler,
  createImportUploadDeleteHandler,
  createImportUploadPartHandler,
  createImportUploadStartHandler,
} from "../features/imports/handlers.ts"
import { importDependencies } from "./import-dependencies.ts"
import {
  createTagCreateHandler,
  createTagDeleteHandler,
  createTagGetHandler,
  createTagListHandler,
  createTagUpdateHandler,
} from "../features/tags/handlers.ts"
import { tagDependencies } from "./tag-dependencies.ts"
import {
  createNoteCreateHandler,
  createNoteDeleteHandler,
  createNoteGetHandler,
  createNoteListHandler,
  createNoteLocateHandler,
  createNoteMoveHandler,
  createNoteRestoreHandler,
  createNoteSearchHandler,
  createNoteUpdateHandler,
} from "../features/notes/handlers.ts"
import { createNoteSearchLimit } from "../features/notes/search-rate-limit.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import { kv } from "@api/services/cache.ts"
import {
  createNoteAddedWidgetHandler,
  createNoteSeriesWidgetHandler,
  createNoteTotalWidgetHandler,
} from "../features/notes/widgets.ts"
import { noteDependencies, noteWidgetDependencies } from "./note-dependencies.ts"
import {
  createBillingCheckoutHandler,
  createBillingGetHandler,
  createBillingPortalHandler,
  createBillingPurchaseHandler,
  createBillingTrialHandler,
  createBillingWithdrawHandler,
} from "../features/billing/handlers.ts"
import {
  createPersonalBillingCheckoutHandler,
  createPersonalBillingPortalHandler,
} from "../features/billing/personal-handlers.ts"
import { billingDependencies, personalBillingDependencies } from "./billing-dependencies.ts"
import {
  NotificationListQuery,
  NotificationMarkAllReadCommand,
  NotificationMarkReadCommand,
  NotificationUnreadCountQuery,
} from "@domain/notifications"
import {
  NoteAddedWidgetQuery,
  NoteCreateCommand,
  NoteDeleteCommand,
  NoteGetQuery,
  NoteListQuery,
  NoteLocateQuery,
  NoteMoveCommand,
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
import {
  ImportCancelCommand,
  ImportCheckQuery,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportGetQuery,
  ImportListQuery,
  ImportMayCreateQuery,
  ImportOptionsCommand,
  ImportUndoCommand,
  ImportUploadCompleteCommand,
  ImportUploadDeleteCommand,
  ImportUploadPartCommand,
  ImportUploadStartCommand,
} from "@domain/imports"
import {
  BillingCheckoutCommand,
  BillingGetQuery,
  BillingPortalCommand,
  BillingPurchaseCommand,
  BillingTrialQuery,
  BillingWithdrawCommand,
  PersonalBillingCheckoutCommand,
  PersonalBillingPortalCommand,
} from "@domain/billing"
import {
  GroupSelectedEvent,
  OnboardingMarkedEvent,
  PreferencesUpdatedEvent,
  PushDevicesUpdatedEvent,
  UserProfileUpdatedEvent,
  UserSignedOutEvent,
  WeeklyDigestUpdatedEvent,
} from "@api/cqrs/events.ts"
import { realtimeOnUserProfileUpdatedHandler } from "@api/cqrs/event-handlers/realtime-on-user-profile-updated.ts"
import { realtimeOnGroupSelectedHandler } from "@api/cqrs/event-handlers/realtime-on-group-selected.ts"
import { realtimeOnPushDevicesUpdatedHandler } from "@api/cqrs/event-handlers/realtime-on-push-devices-updated.ts"
import { realtimeOnOnboardingMarkedHandler } from "@api/cqrs/event-handlers/realtime-on-onboarding-marked.ts"
import { realtimeOnPreferencesUpdatedHandler } from "@api/cqrs/event-handlers/realtime-on-preferences-updated.ts"
import { realtimeOnWeeklyDigestUpdatedHandler } from "@api/cqrs/event-handlers/realtime-on-weekly-digest-updated.ts"
import { realtimeOnUserSignedOutHandler } from "@api/cqrs/event-handlers/realtime-on-user-signed-out.ts"

// Audit rows have no listener: sign-up, sign-in, sign-out and the profile change write their
// `auth_audits` row in the transaction of the change itself, so the change and its row are kept
// or undone together.
//
// Every listener is best-effort: a failure is logged and counted (`services/eventBus.ts`) and
// nothing retries it, because the in-process bus holds no copy of the event.
//
// - The socket-closing listener is best-effort by nature: sockets live in this process and the
//   worker, which runs outbox jobs, cannot close them. Its durable backstop is already in place:
//   every socket is revalidated on a timer (`realtime.startRevalidation`) and before each
//   request, so a failure here delays the close by one interval at most.
// - The hint listeners are best-effort for the same reason. A hint a tab misses is caught up
//   by the read the page makes whenever its socket opens again.
subscribe(UserSignedOutEvent, realtimeOnUserSignedOutHandler)
subscribe(UserProfileUpdatedEvent, realtimeOnUserProfileUpdatedHandler)
subscribe(PushDevicesUpdatedEvent, realtimeOnPushDevicesUpdatedHandler)
subscribe(OnboardingMarkedEvent, realtimeOnOnboardingMarkedHandler)
subscribe(PreferencesUpdatedEvent, realtimeOnPreferencesUpdatedHandler)
subscribe(WeeklyDigestUpdatedEvent, realtimeOnWeeklyDigestUpdatedHandler)
subscribe(GroupSelectedEvent, realtimeOnGroupSelectedHandler)

// After the session gate (added where the bus is built), in the order `command-middleware.ts`
// explains. The idempotency store needs the database, so it is attached here and not there.
useCommandMiddleware(commandBus, {
  guests: createGuestGate({
    isGuest: (userId) => db.guests.isGuest(userId),
    // A refused invite reminds the guest, once, to keep the account.
    onRefused: (action, userId) =>
      action === "invite"
        ? signIn.guests.remind(userId, GuestReminderKind.Invite)
        : Promise.resolve(),
  }),
  idempotency: createIdempotencyMiddleware({
    store: new PostgresIdempotencyStore(sql),
    onStoreFailure: log,
  }),
  entitlements: entitlementGate,
})

commandBus.register(
  UserProfileUpdateCommand,
  createUserProfileUpdateHandler({ db, emit: (event) => eventBus.emit(event) }),
)
commandBus.register(
  PushRegisterCommand,
  createPushRegisterHandler({ webPush: getWebPush, emit: (event) => eventBus.emit(event) }),
)
commandBus.register(
  PushRemoveCommand,
  createPushRemoveHandler({ webPush: getWebPush, emit: (event) => eventBus.emit(event) }),
)
commandBus.register(
  OnboardingMarkCommand,
  createOnboardingMarkHandler({ onboarding: db.onboarding, emit: (event) => eventBus.emit(event) }),
)
commandBus.register(
  PreferencesSaveCommand,
  createPreferencesSaveHandler({
    preferences: db.preferences,
    emit: (event) => eventBus.emit(event),
  }),
)
commandBus.register(
  PreferencesDeviceCommand,
  createPreferencesDeviceHandler({ preferences: db.preferences }),
)
commandBus.register(
  WeeklyDigestSaveCommand,
  createWeeklyDigestSaveHandler({
    weeklyDigest: db.weeklyDigest,
    emit: (event) => eventBus.emit(event),
  }),
)
commandBus.register(FeedbackSendCommand, createFeedbackSendHandler(feedbackDependencies))
commandBus.register(GroupCreateCommand, createGroupCreateHandler(db.group, freeGroupCap))
commandBus.register(
  GroupSelectCommand,
  createGroupSelectHandler(db.group, { emit: (event) => eventBus.emit(event) }),
)
commandBus.register(GroupRenameCommand, createGroupRenameHandler(db.group))
commandBus.register(GroupUpdateDetailsCommand, createGroupUpdateDetailsHandler(db.group))
commandBus.register(GroupDeleteCommand, createGroupDeleteHandler(db.group))
commandBus.register(
  GroupRestoreCommand,
  createGroupRestoreHandler(db.group, { freeGroupCap, planOf: groupPlanOf }),
)
commandBus.register(GroupMemberRoleCommand, createGroupMemberRoleHandler(db.group))
commandBus.register(GroupMemberRemoveCommand, createGroupMemberRemoveHandler(db.group))
commandBus.register(GroupLeaveCommand, createGroupLeaveHandler(db.group))
commandBus.register(GroupTransferCommand, wireGroupTransferHandler({ db, signIn }))
commandBus.register(GroupMoveAllCommand, createGroupMoveAllHandler(db.group, db.groupData))
commandBus.register(GroupExportCommand, createGroupExportHandler(groupFileDependencies))
commandBus.register(GroupImportCommand, createGroupImportHandler(groupFileDependencies))
commandBus.register(
  GroupImportUploadStartCommand,
  createGroupImportUploadStartHandler(groupFileDependencies),
)
commandBus.register(
  GroupImportUploadPartCommand,
  createGroupImportUploadPartHandler(groupFileDependencies),
)
commandBus.register(
  GroupImportUploadImportCommand,
  createGroupImportUploadImportHandler(groupFileDependencies),
)
commandBus.register(
  GroupImportUploadDeleteCommand,
  createGroupImportUploadDeleteHandler(groupFileDependencies),
)
commandBus.register(
  GroupInvitationCreateCommand,
  createInvitationCreateHandler(invitationDependencies),
)
commandBus.register(
  GroupInvitationRevokeCommand,
  createInvitationRevokeHandler(invitationDependencies),
)
commandBus.register(
  GroupInvitationAcceptCommand,
  createInvitationAcceptHandler(invitationDependencies),
)
commandBus.register(
  GroupInvitationDeclineCommand,
  createInvitationDeclineHandler(invitationDependencies),
)
commandBus.register(PictureSignCommand, createPictureSignHandler(pictureDependencies))
commandBus.register(PictureConfirmCommand, createPictureConfirmHandler(pictureDependencies))
commandBus.register(PictureCancelCommand, createPictureCancelHandler(pictureDependencies))
commandBus.register(PictureRemoveCommand, createPictureRemoveHandler(pictureDependencies))
commandBus.register(ImportCreateCommand, createImportCreateHandler(importDependencies))
commandBus.register(ImportUploadStartCommand, createImportUploadStartHandler(importDependencies))
commandBus.register(ImportUploadPartCommand, createImportUploadPartHandler(importDependencies))
commandBus.register(
  ImportUploadCompleteCommand,
  createImportUploadCompleteHandler(importDependencies),
)
commandBus.register(ImportUploadDeleteCommand, createImportUploadDeleteHandler(importDependencies))
commandBus.register(ImportCommitCommand, createImportCommitHandler(importDependencies))
commandBus.register(ImportOptionsCommand, createImportOptionsHandler(importDependencies))
commandBus.register(ImportUndoCommand, createImportUndoHandler(importDependencies))
commandBus.register(ImportCancelCommand, createImportCancelHandler(importDependencies))
queryBus.register(ImportGetQuery, createImportGetHandler(importDependencies))
queryBus.register(ImportMayCreateQuery, createImportMayCreateHandler(importDependencies))
queryBus.register(ImportListQuery, createImportListHandler(importDependencies))
queryBus.register(ImportCheckQuery, createImportCheckHandler(importDependencies))
commandBus.register(BillingCheckoutCommand, createBillingCheckoutHandler(billingDependencies))
commandBus.register(BillingPortalCommand, createBillingPortalHandler(billingDependencies))
commandBus.register(BillingPurchaseCommand, createBillingPurchaseHandler(billingDependencies))
commandBus.register(BillingWithdrawCommand, createBillingWithdrawHandler(billingDependencies))
commandBus.register(
  PersonalBillingCheckoutCommand,
  createPersonalBillingCheckoutHandler(personalBillingDependencies),
)
commandBus.register(
  PersonalBillingPortalCommand,
  createPersonalBillingPortalHandler(personalBillingDependencies),
)
queryBus.register(UserProfileGetQuery, createUserProfileGetHandler(db))
queryBus.register(PushListQuery, createPushListHandler({ webPush: getWebPush }))
queryBus.register(OnboardingGetQuery, createOnboardingGetHandler({ onboarding: db.onboarding }))
queryBus.register(PreferencesGetQuery, createPreferencesGetHandler({ preferences: db.preferences }))
queryBus.register(
  WeeklyDigestGetQuery,
  createWeeklyDigestGetHandler({ weeklyDigest: db.weeklyDigest }),
)
queryBus.register(GroupListQuery, createGroupListHandler(db.group))
queryBus.register(GroupGetQuery, createGroupGetHandler(db.group))
queryBus.register(GroupImportCheckQuery, createGroupImportCheckHandler(groupFileDependencies))
queryBus.register(GroupImportLimitsQuery, createGroupImportLimitsHandler(groupFileDependencies))
queryBus.register(
  GroupImportUploadCheckQuery,
  createGroupImportUploadCheckHandler(groupFileDependencies),
)
queryBus.register(GroupSelectedQuery, createGroupSelectedHandler(db.group))
queryBus.register(GroupDeletedListQuery, createGroupDeletedListHandler(db.group))
queryBus.register(GroupMembersQuery, createGroupMembersHandler(db.group))
queryBus.register(GroupChangesQuery, createGroupChangesHandler(db.group, db.groupChanges))
queryBus.register(GroupActivityQuery, createGroupActivityHandler(db.group, db.groupActivity))
queryBus.register(GroupInvitationsQuery, createInvitationListHandler(invitationDependencies))
queryBus.register(InvitationPreviewQuery, createInvitationPreviewHandler(invitationDependencies))
queryBus.register(MyInvitationsQuery, createMyInvitationsHandler(invitationDependencies))
queryBus.register(BillingGetQuery, createBillingGetHandler(billingDependencies))
queryBus.register(BillingTrialQuery, createBillingTrialHandler(billingDependencies))
queryBus.register(NotificationListQuery, createNotificationListHandler(db.notification))
queryBus.register(
  NotificationUnreadCountQuery,
  createNotificationUnreadCountHandler(db.notification),
)
commandBus.register(
  NotificationMarkReadCommand,
  createNotificationMarkReadHandler(db.notification),
)
commandBus.register(
  NotificationMarkAllReadCommand,
  createNotificationMarkAllReadHandler(db.notification),
)

// Tags stay on with NOTES=false: a product tags its own records without the notes.
commandBus.register(TagCreateCommand, createTagCreateHandler(tagDependencies))
commandBus.register(TagUpdateCommand, createTagUpdateHandler(tagDependencies))
commandBus.register(TagDeleteCommand, createTagDeleteHandler(tagDependencies))
queryBus.register(TagListQuery, createTagListHandler(tagDependencies))
queryBus.register(TagGetQuery, createTagGetHandler(tagDependencies))

// The notes example: off with NOTES=false, and then the buses refuse every note and note-widget
// command and query as one with no handler.
if (config.notes.on) {
  commandBus.register(NoteCreateCommand, createNoteCreateHandler(noteDependencies))
  commandBus.register(NoteUpdateCommand, createNoteUpdateHandler(noteDependencies))
  commandBus.register(NoteDeleteCommand, createNoteDeleteHandler(noteDependencies))
  commandBus.register(NoteRestoreCommand, createNoteRestoreHandler(noteDependencies))
  commandBus.register(NoteMoveCommand, createNoteMoveHandler(noteDependencies))
  queryBus.register(NoteListQuery, createNoteListHandler(noteDependencies))
  queryBus.register(NoteGetQuery, createNoteGetHandler(noteDependencies))
  queryBus.register(NoteLocateQuery, createNoteLocateHandler(noteDependencies))
  queryBus.register(
    NoteSearchQuery,
    createNoteSearchHandler({
      notes: noteDependencies.notes,
      searchAllowed: createNoteSearchLimit({
        store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
      }),
    }),
  )
  queryBus.register(NoteTotalWidgetQuery, createNoteTotalWidgetHandler(noteWidgetDependencies))
  queryBus.register(NoteAddedWidgetQuery, createNoteAddedWidgetHandler(noteWidgetDependencies))
  queryBus.register(NoteSeriesWidgetQuery, createNoteSeriesWidgetHandler(noteWidgetDependencies))
}

// Attachments, on every kind the product serves (`attachmentKinds`): the notes' kind only while
// the notes are on. With no kind, the buses refuse every attachment command and query.
if (attachmentDependencies.kinds.length > 0) {
  commandBus.register(AttachmentSignCommand, createAttachmentSignHandler(attachmentDependencies))
  commandBus.register(
    AttachmentConfirmCommand,
    createAttachmentConfirmHandler(attachmentDependencies),
  )
  commandBus.register(
    AttachmentRemoveCommand,
    createAttachmentRemoveHandler(attachmentDependencies),
  )
  commandBus.register(
    AttachmentCancelCommand,
    createAttachmentCancelHandler(attachmentDependencies),
  )
  queryBus.register(AttachmentListQuery, createAttachmentListHandler(attachmentDependencies))
  queryBus.register(
    AttachmentDownloadQuery,
    createAttachmentDownloadHandler(attachmentDependencies),
  )
}

logger.info("✅ CQRS handlers initialized")
