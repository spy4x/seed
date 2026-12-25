import type { ComponentChildren, JSX, RefObject } from "preact"
import { useRef } from "preact/hooks"
import { canManageBilling, canViewActivity } from "@domain/groups"
import {
  IconChartPie,
  IconClock,
  IconDocumentText,
  IconSearch,
  IconSprout,
  IconTag,
  IconUsers,
} from "@spy4x/preact-icons"
import {
  AppShell,
  type AppShellConnection,
  type AppShellItem,
} from "@spy4x/preact-system/app-shell"
import { RailEntry, type RailItem } from "@spy4x/preact-system/rail"
import { BrandMark } from "@spy4x/preact-ui/brand-mark"
import { Button } from "@spy4x/preact-ui/button"
import { Link } from "@spy4x/preact-ui/link"
import { LanguageButton } from "@spy4x/preact-ui/language-picker"
import type { AccountMenuLanguage } from "@spy4x/preact-system/account-menu"
import { PRODUCT_NAME } from "./brand.ts"
import { GroupPicker, type GroupPickerData, GroupSheet } from "../groups/group-picker.tsx"
import {
  GROUP_PATHS,
  type Navigate,
  NOTE_PATHS,
  OVERVIEW_PATHS,
  SCREEN_PATHS,
  ScreenForm,
  TAG_PATHS,
} from "./progressive.tsx"
import { openSearch, searchHotkeys } from "./search-palette.tsx"
import { entryKeys, ShortcutsList, type ShortcutsProps } from "./shortcuts.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "./i18n.ts"
import { useSelling } from "../billing/selling.ts"

/**
 * The daily destinations, in the order the rail and the phone tab bar show them. Four at most, so
 * the phone bar keeps its last slot for the Account sheet. Activity belongs to the selected group and
 * shows only while there is one whose log the person may read. The profile is in the account menu;
 * so is Tags, and it is in Notes' "More actions" too. With `notes` off, Tags takes Notes' place
 * and leaves the menu. Labels come from `t`, the app's translator. Each entry names the keys
 * `keys` holds for its address ({@link entryKeys}): its tooltip reads "Notes (G then N)".
 */
export function navItems(
  activityGroupId: string | null,
  t: Translator<string>,
  notes = true,
  keys: ReadonlyMap<string, readonly string[]> = new Map(),
): AppShellItem[] {
  const item = (key: string, label: string, href: string, Icon: AppShellItem["Icon"]) => ({
    key,
    label: t.t(label),
    href,
    Icon,
    keyshortcuts: keys.get(href),
  })
  return [
    item("overview", "Frame.overview", OVERVIEW_PATHS.root, IconChartPie),
    notes
      ? item("notes", "Frame.notes", NOTE_PATHS.list, IconDocumentText)
      : item("tags", "Frame.tags", TAG_PATHS.list, IconTag),
    ...(activityGroupId === null
      ? []
      : [item("activity", "Frame.activity", GROUP_PATHS.activity(activityGroupId), IconClock)]),
    item("groups", "Frame.groups", SCREEN_PATHS.groups, IconUsers),
  ]
}

/** Where the live connection to the API stands; the shell shows it while it is not live. */
export type ConnectionStatus = AppShellConnection

/** Who is signed in, as the account menu shows it. */
export interface FrameUser {
  firstName: string
  lastName: string
  /** The address the account signs in with; left out or `null` while unknown or for a username. */
  email?: string | null
  /** Their profile picture's address, shown in the account entry; left out for initials. */
  avatarUrl?: string
}

/** A theme the person can choose; `"system"` follows the device. */
export type ThemeChoice = "system" | "light" | "dark"

/**
 * The slice of the app's theme store the account menu reads and writes, described by shape so this
 * package imports no store: `createThemeStore()` from `@spy4x/preact-signals/theme` satisfies it.
 */
export interface FrameTheme {
  readonly preference: { readonly value: ThemeChoice }
  set(preference: ThemeChoice): void
}

/**
 * The user's full name, else the e-mail address, else `fallback` ("User" in the person's
 * language): how the account entry names them.
 */
export function displayName(user: FrameUser, fallback = "User"): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email || fallback
}

/**
 * The search's entry, drawn by the library as the rail's other cells and the sheet's other rows. It
 * names the palette's keys, so the rail's tooltip reads "Search (Ctrl+K)" and a screen reader hears
 * them; the palette binds them itself. `/` is named only while the single keys are on.
 */
function searchEntry(slashKey: boolean, label: string): RailItem {
  return { key: "search", label, Icon: IconSearch, keyshortcuts: searchHotkeys(slashKey) }
}

/** The "Search" entries of {@link useSearchEntries}, and the ref of the palette's container. */
export interface SearchEntries {
  /** The container the palette is drawn in, once, inside the shell's page column. */
  root: RefObject<HTMLDivElement>
  /** The rail's cell. */
  rail: JSX.Element
  /** The phone Account sheet's row. */
  sheet: JSX.Element
}

/**
 * The "Search" entries a signed-in shell draws in its rail and in the phone's Account sheet, both
 * opening the palette drawn inside `root` ({@link openSearch}). Choosing it in the sheet closes the
 * sheet, which gives focus back to "Account", and then opens the palette; closing the palette
 * gives focus back to "Account" again.
 */
export function useSearchEntries(slashKey: boolean, label: string): SearchEntries {
  const root = useRef<HTMLDivElement>(null)
  const sheetRow = useRef<HTMLDivElement>(null)
  const item = searchEntry(slashKey, label)
  const open = () => openSearch(root.current)
  const openFromSheet = () => {
    const sheet = sheetRow.current?.closest("dialog")
    if (!sheet?.open) return open()
    // The entry closes the sheet after this; the palette opens once it has, so the sheet's own
    // close handler, which focuses "Account", runs first and the palette's field keeps focus.
    sheet.addEventListener("close", open, { once: true })
  }
  return {
    root,
    rail: (
      <div data-e2e="shell-search-rail">
        <RailEntry item={item} place="rail" navigate={open} />
      </div>
    ),
    sheet: (
      <div ref={sheetRow} data-e2e="shell-search-sheet">
        <RailEntry item={item} place="sheet" navigate={openFromSheet} />
      </div>
    ),
  }
}

/** An app's keyboard shortcuts, as the frame draws them; see {@link ShortcutsList}. */
export interface FrameShortcuts extends ShortcutsProps {
  /**
   * Whether the account menu lists "Keyboard shortcuts". The app passes whether the device has a
   * fine pointer (`(any-pointer: fine)`): a phone without a keyboard has no use for the list.
   */
  inMenu: boolean
}

/**
 * The account menu's "Keyboard shortcuts" entry, when the frame has shortcuts to list; `label` is
 * the entry's name in the person's language.
 */
export function shortcutsMenuItems(
  shortcuts: FrameShortcuts | undefined,
  label: string,
) {
  return shortcuts?.inMenu
    ? [{
      label,
      onClick: shortcuts.onOpen,
      dataE2E: "account-shortcuts",
      // Shown, and announced as `aria-keyshortcuts`, only while `?` works.
      keyshortcuts: shortcuts.singleKeys ? ["?"] : undefined,
    }]
    : []
}

/**
 * The signed-in frame: the library's `AppShell`, which draws every piece of chrome the same way in
 * every app, fed with this product's data.
 *
 * - The top of the 72 px rail is the group switcher ({@link GroupPicker}), then "Search", an icon
 *   cell with its tooltip that opens `search`.
 * - The middle is the destinations ({@link navItems}).
 * - The bottom is the connection while it is not live, Notifications with its unread count, and the
 *   account menu: the person's name and portrait, which open the profile, then Tags (only with the
 *   notes on), then Billing for the owner of the selected group where the screens may sell, then
 *   Keyboard shortcuts on a device with a fine pointer, then Sign out. The theme is chosen on the
 *   profile only.
 *
 * On a phone the tab bar's last slot is "Account": the avatar with the unread count, opening a sheet
 * with "Search", the groups ({@link GroupSheet}), Notifications and the account's choices.
 * Choosing "Search" there closes the sheet, which gives focus back to "Account", and then opens
 * the palette; closing the palette gives focus back to "Account" again.
 *
 * `shortcuts` draws the "Keyboard shortcuts" dialog; the app binds the keys ({@link ShortcutsList}).
 * A row that opens a page (`href`) names its keys on that page's entry while they work: a rail
 * cell, the bell, the account menu's header (the profile) or one of its items ({@link entryKeys}).
 *
 * `search` is drawn once, at the end of the page's column, with no trigger of its own (such as
 * `SearchPalette`, which binds Ctrl K and `/` itself). Both "Search" entries open it by clicking
 * its hidden trigger.
 *
 * Every page sits in one centred column of 48 rem; `wide` gives a data table 64 rem, and a form
 * never needs it. `banner` shows at the top of that column, above the page's own header, such as
 * the request to verify the e-mail address. Screens set no width of their own. Signed-out screens
 * use {@link PublicFrame} instead.
 *
 * The navigation entries are real links; with `navigate`, a plain click on one goes through the
 * app's router instead of loading the page, and a Ctrl- or middle-click still opens a new tab.
 */
export function AppFrame(
  {
    user,
    connection,
    currentPath,
    navigate,
    onSignOut,
    groupPicker,
    banner,
    unreadCount,
    search,
    shortcuts,
    language,
    wide = false,
    notes = true,
    children,
  }: {
    user: FrameUser
    connection?: ConnectionStatus
    /** The address of the page shown: its entry is marked, and a page inside a section marks it. */
    currentPath?: string
    navigate?: Navigate
    onSignOut: () => void
    groupPicker?: GroupPickerData
    banner?: ComponentChildren
    /** How many notifications are unread. Left out, the rail has no bell. */
    unreadCount?: number
    /** The search palette, drawn once. Left out, the frame has no search. */
    search?: ComponentChildren
    /** The app's keyboard shortcuts and their dialog. Left out, the frame binds none. */
    shortcuts?: FrameShortcuts
    /** The interface language and its switch: the account menu's "Language" entry. */
    language?: AccountMenuLanguage
    /** Gives the page the wider column (64 rem), for a data table that needs it. */
    wide?: boolean
    /** Whether the product keeps the notes example; off, Tags takes Notes' place in the rail. */
    notes?: boolean
    children: ComponentChildren
  },
): JSX.Element {
  const t = useAppText()
  const selected = groupPicker?.groups.find((group) => group.id === groupPicker.selectedId)
  const activityGroupId = selected && canViewActivity(selected.role) ? selected.id : null
  const selling = useSelling()
  const billingGroupId = selected && canManageBilling(selected.role) && selling ? selected.id : null
  const name = displayName(user, t.t("Frame.user"))
  // A person known only by the address would read it twice.
  const email = user.email && user.email !== name ? user.email : undefined
  const hasSearch = search !== undefined
  const searchEntries = useSearchEntries(shortcuts?.singleKeys ?? true, t.t("Frame.search"))
  // The keys of the `g` rows that work now, shown on the entry each opens.
  const keys = entryKeys(shortcuts?.rows ?? [], shortcuts?.singleKeys ?? true)
  return (
    <AppShell
      items={navItems(activityGroupId, t, notes, keys)}
      currentPath={notes ? inNotesSection(currentPath) : currentPath}
      navigate={navigate}
      switcher={groupPicker || hasSearch
        ? ((place) =>
          place === "sheet"
            ? (
              <div class="flex flex-col gap-2">
                {hasSearch && searchEntries.sheet}
                {groupPicker && <GroupSheet {...groupPicker} navigate={navigate} />}
              </div>
            )
            : (
              <div class="flex flex-col items-center gap-1">
                {groupPicker && <GroupPicker {...groupPicker} navigate={navigate} />}
                {hasSearch && searchEntries.rail}
              </div>
            ))
        : undefined}
      notifications={unreadCount === undefined ? undefined : {
        href: SCREEN_PATHS.notifications,
        unread: unreadCount,
        keyshortcuts: keys.get(SCREEN_PATHS.notifications),
      }}
      account={{
        user: { name, email, avatarUrl: user.avatarUrl },
        headerHref: SCREEN_PATHS.profile,
        headerKeyshortcuts: keys.get(SCREEN_PATHS.profile),
        items: [
          ...(notes
            ? [{
              label: t.t("Frame.tags"),
              href: TAG_PATHS.list,
              keyshortcuts: keys.get(TAG_PATHS.list),
            }]
            : []),
          ...(billingGroupId === null ? [] : [{
            label: t.t("GroupEditor.tabBilling"),
            href: GROUP_PATHS.billing(billingGroupId),
            dataE2E: "account-billing",
          }]),
          ...shortcutsMenuItems(shortcuts, t.t("Frame.shortcuts")),
        ],
        signOut: { label: t.t("Frame.signOut"), onClick: onSignOut },
        language,
      }}
      connection={connection}
      banner={banner}
      width={wide ? "wide" : "default"}
    >
      {children}
      {hasSearch && <div ref={searchEntries.root}>{search}</div>}
      {shortcuts && <ShortcutsList {...shortcuts} />}
    </AppShell>
  )
}

/**
 * The address the navigation marks while the notes are on. Tags lives in Notes' "More actions", so
 * a tags page is read as a page inside the Notes section: the rail marks Notes as its section
 * (`aria-current="true"`), never as the page. Any other address, `/tagsx` included, stays as it is.
 */
function inNotesSection(currentPath: string | undefined): string | undefined {
  if (currentPath === undefined) return currentPath
  const tags = currentPath === TAG_PATHS.list || currentPath.startsWith(`${TAG_PATHS.list}/`)
  return tags ? `${NOTE_PATHS.list}${currentPath}` : currentPath
}

/**
 * The product's mark and name above the signed-out pages. It leads to `/`, which the sign-in gate
 * answers.
 */
function Brand({ navigate }: { navigate?: Navigate }): JSX.Element {
  return (
    <Link
      href={SCREEN_PATHS.home}
      navigate={navigate}
      class="flex shrink-0 items-center gap-2 rounded-md"
    >
      {/* Seed's own site: see docs/start-a-product.md */}
      <BrandMark Icon={IconSprout} name={PRODUCT_NAME} />
    </Link>
  )
}

/** "Sign out" as a form whose submit the app takes through `onSignOut`. */
function SignOutForm({ onSignOut }: { onSignOut: () => void }): JSX.Element {
  return (
    <ScreenForm onSubmit={onSignOut}>
      <Button type="submit" variant="ghost" data-e2e="signout">
        {useAppText().t("Frame.signOut")}
      </Button>
    </ScreenForm>
  )
}

/**
 * The frame for sign-in, sign-up, the second factor and the other signed-out pages: the brand above
 * a narrow, centred column, aligned with it. A user who passed the password step but not the second
 * factor also gets Sign out. With `language`, the header offers the language too, by its own name, so
 * a visitor who landed in a language they cannot read finds theirs before signing in.
 */
export function PublicFrame(
  { canSignOut, onSignOut, navigate, language, children }: {
    canSignOut: boolean
    onSignOut: () => void
    navigate?: Navigate
    /** The interface language and its switch. Left out, the header offers none. */
    language?: AccountMenuLanguage
    children: ComponentChildren
  },
): JSX.Element {
  return (
    <div class="flex min-h-dvh flex-col">
      <header class="mx-auto flex w-full max-w-md items-center justify-between gap-4 px-4 pt-8 pb-6 sm:pt-16">
        <Brand navigate={navigate} />
        <div class="flex items-center gap-2">
          {language && <LanguageButton {...language} buttonDataE2E="public-language" />}
          {canSignOut && <SignOutForm onSignOut={onSignOut} />}
        </div>
      </header>
      <main class="mx-auto w-full max-w-md px-4 pb-12">{children}</main>
    </div>
  )
}
