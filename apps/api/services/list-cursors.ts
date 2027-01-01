/**
 * Every list's paging cursor, keyed from the cookie secret. A new list adds its cursor here.
 *
 * @module
 */
import { createActivityCursor } from "@server/groups/activity-cursor.ts"
import { createGroupListCursor } from "@server/groups/group-list-cursor.ts"
import { createInvitationCursor } from "@server/groups/invitation-cursor.ts"
import { createNoteListCursor } from "@server/notes/note-list-cursor.ts"
import { createNotificationCursor } from "@server/notifications/notification-cursor.ts"
import { config } from "./config.ts"

/** Signs the paging cursors of a group's activity log. */
export const activityCursor = await createActivityCursor(config.authCookieSecret)

/** Signs the paging cursors of the group list. */
export const groupListCursor = await createGroupListCursor(config.authCookieSecret)

/** Signs the paging cursors of a group's pending invitations. */
export const invitationCursor = await createInvitationCursor(config.authCookieSecret)

/** Signs the paging cursors of a group's note list. */
export const noteListCursor = await createNoteListCursor(config.authCookieSecret)

/** Signs the paging cursors of a person's inbox. */
export const notificationCursor = await createNotificationCursor(config.authCookieSecret)
