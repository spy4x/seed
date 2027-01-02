// Leaf shell modules only (zero sibling libs/ui/* imports, zero preact/compat).
// Composite SPA/admin shell modules live in ./+app.ts so apps/mpa stays small and SSR stays clean.
export { AuthCard } from "./auth-card.tsx"
export { pageTitle, PRODUCT_NAME } from "./brand.ts"
export { clientIdStart, nameWithClientId, UnbrokenClientIds } from "./client-id.tsx"
export { HoneypotField, honeypotOf, useHoneypot } from "./honeypot.tsx"
export { useAdminText, useAppText } from "./i18n.ts"
export { fieldText, type KeyedMessage, known, type Message, messageText, say } from "./message.ts"
export {
  ADMIN_PATHS,
  API_TOKEN_PATHS,
  APP_PATHS,
  FORM_ACTIONS,
  GROUP_PATHS,
  IMPORT_PATHS,
  isApprovalPath,
  isInvitationPath,
  type Navigate,
  NOTE_PATHS,
  OVERVIEW_PATHS,
  PROFILE_SECTIONS,
  profilePath,
  type ProfileSectionId,
  SCREEN_PATHS,
  ScreenForm,
  TAG_PATHS,
  withNext,
} from "./progressive.tsx"
export { type RemovalFailure, RemovalFailures, useNextRowFocus } from "./row-removals.tsx"
export {
  entryKeys,
  generalRows,
  SHORTCUT_GROUPS,
  type ShortcutRow,
  ShortcutsList,
} from "./shortcuts.tsx"
export { SCROLLING_TABS } from "./tab-row.ts"
export { matching, TimeZonePicker } from "./time-zone-picker.tsx"
// Test-only: shared by the screen tests of the sibling features.
export { passTime } from "./clock-testing.ts"
