/**
 * Composite SPA/admin shell modules for sibling `libs/ui/*` features.
 *
 * Kept separate from `./+lib.ts` because these modules import sibling features and `preact/compat`
 * (which mutates Preact's global `options.vnode` hook). Keeping them out of `./+lib.ts` prevents
 * `apps/mpa` from pulling SPA modules or `preact/compat` into its graph and breaks leaf cycles.
 *
 * @module
 */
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
