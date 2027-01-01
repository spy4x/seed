// Leaf shell modules (no imports from sibling libs/ui/* features) come first so their
// exports (such as GROUP_PATHS) initialize before composite modules follow sibling +lib.ts links.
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

// Composite shell modules (import from sibling +lib.ts entries inside functions/components).
export {
  AppFrame,
  type FrameShortcuts,
  type FrameTheme,
  PublicFrame,
  shortcutsMenuItems,
  useSearchEntries,
} from "./frame.tsx"
export {
  type EnglishWordsOption,
  matchCommands,
  type PageCommand,
  quoted,
  SETTINGS_ALIASES,
  shortcutKeys,
  SHORTCUTS_ALIASES,
  SIGN_OUT_ALIASES,
  themeCommand,
  themeRows,
  withRun,
} from "./palette-commands.ts"
export { RecordAttachments, type RecordAttachmentsProps } from "./record-attachments.tsx"
export { paletteLabels, recentExtras, SearchPalette, storedRecent } from "./search-palette.tsx"
