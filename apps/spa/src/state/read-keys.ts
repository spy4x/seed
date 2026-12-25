/**
 * The name of every read copy the device keeps (ADR 003, level 2 "offline-readable"): one key per
 * list, in the read cache of the signed-in user. A store reads through its key
 * (`localReads` in `apps/spa/src/modules.ts`); nothing else names one. Notes are not here: they are
 * offline-writable and keep their own copy beside their queue (`apps/spa/src/offline/`).
 */
export const READ_KEYS = {
  groups: "groups",
  profile: "profile",
  members: (groupId: string) => `members:${groupId}`,
  groupInvitations: (groupId: string) => `invitations:${groupId}`,
  myInvitations: "invitations:mine",
  /** The first page only: a later page is read live, so its copies cannot pile up. */
  notifications: "notifications:",
  unreadCount: "notifications:unread",
  /** The first page only, as for the notifications. */
  activity: (groupId: string) => `activity:${groupId}:`,
  /** One overview widget's last answer, whatever its range: the value names the range it was for. */
  overviewWidget: (groupId: string, widgetId: string) => `overview:${groupId}:${widgetId}`,
  billing: (groupId: string) => `billing:${groupId}`,
  apiTokens: "api-tokens",
  appCredentials: "app-credentials",
  devices: "devices",
} as const
