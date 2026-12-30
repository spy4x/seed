/**
 * The SPA palette's one command registry: every command a person can reach with Ctrl K (⌘K), with
 * the names that find it. Pure: it builds options from the app's state and hands each pick back as
 * a {@link SearchChoice}, which the app runs through the same function as the matching button.
 *
 * @module
 */
import {
  type CommandPaletteOption,
  type CommandPaletteSelectDetails,
  type MatchableOption,
  matchOptions,
} from "@spy4x/preact-ui/command-palette"
import { isolate } from "@spy4x/preact-ui/bdi"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { ThemePreference } from "@domain/identity"
import { NOTE_IMPORT_KIND } from "@domain/notes"
import {
  APP_PATHS,
  GROUP_PATHS,
  IMPORT_PATHS,
  NOTE_PATHS,
  OVERVIEW_PATHS,
  PROFILE_SECTIONS,
  profilePath,
  type ProfileSectionId,
  SCREEN_PATHS,
  TAG_PATHS,
} from "./progressive.tsx"
import { PROFILE_SECTION_TEXT } from "../profile/profile-screen.tsx"
import { DATA_EXPORT_ANCHOR } from "../profile/profile-export.tsx"
import { PICTURE_BUTTON_ID, pictureRule } from "../profile/profile-picture.tsx"
import { ACCOUNT_DELETE_BUTTON_ID } from "../profile/account-delete.tsx"
import { TOTP_DISABLE_BUTTON_ID } from "../profile/profile-security.tsx"
import { END_OTHERS_BUTTON_ID } from "../profile/signed-in-devices.tsx"
import { THEME_KEYS, themeName } from "../profile/preferences.tsx"
import type { ShortcutRow } from "./shortcuts.tsx"
import { englishText, type KeyedMessage, messageText } from "./message.ts"

/** What a picked result asks the app to do. */
export type SearchChoice =
  /** Open the note, switching to its group first when it is another one. */
  | { kind: "note"; noteId: string; groupId: string }
  /** Make the group the current one, as the group switcher does. */
  | { kind: "switch-group"; groupId: string }
  /** Open the group's settings page. */
  | { kind: "group-settings"; groupId: string }
  /** Go to a page of the app. */
  | { kind: "page"; href: string }
  /** Open the New note dialog, which adds a note without leaving the page. */
  | { kind: "new-note" }
  /** Run one of the open page's own commands, by its id. */
  | { kind: "command"; id: string }
  /** Paint the app in this theme, as the profile's Appearance section does. */
  | { kind: "theme"; theme: ThemePreference }
  /** Open the "Keyboard shortcuts" dialog. */
  | { kind: "shortcuts" }
  /** Open the Send feedback dialog. */
  | { kind: "feedback" }
  /** Sign out, as the account menu's "Sign out" does: unsent changes are asked about first. */
  | { kind: "sign-out" }
  /** Ask the browser to install the app, as the install offer's button does. */
  | { kind: "install" }
  /**
   * Make a note, tag or group with the typed text as its title or name: open its create form with
   * the text filled in, or, with `now` (Ctrl Enter, ⌘Enter), create it and open it.
   */
  | { kind: "quick-create"; entity: QuickCreateEntity; title: string; now?: boolean }

/** What a quick-create row makes. */
export type QuickCreateEntity = "note" | "tag" | "group"

/** A command of the open page that the palette lists, such as "Change date range". */
export interface PageCommand {
  id: string
  /** What the palette lists, in the person's language. */
  label: string
  /** Other words that find it, which the shortcuts dialog lists. */
  aliases?: readonly string[]
  /** Its English label: it finds the command in every language, but the dialog does not list it. */
  englishWords?: readonly string[]
  /** Its keys from the app's shortcut list, when it has any. */
  kbd?: string
}

/**
 * A palette command found by its English words too: they find it in every language, but the
 * shortcuts dialog lists only `aliases`, so a reader of another language sees no English there.
 */
export interface EnglishWordsOption extends CommandPaletteOption {
  /** The English label and detail, and other English words that find it in every language. */
  englishWords?: readonly string[]
}

/**
 * The palette's default filter (`matchOptions`) with each option's `englishWords` matched as
 * aliases. It returns the given options themselves, so a row's getters stay read when drawn.
 * `limit` defaults to `matchOptions`' own.
 */
export function matchCommands<T extends EnglishWordsOption>(
  options: readonly T[],
  query: string,
  limit?: number,
): T[] {
  const original = new Map<MatchableOption, T>()
  const matchable = options.map((option): MatchableOption => {
    const words = {
      label: option.label,
      detail: option.detail,
      aliases: [...option.aliases ?? [], ...option.englishWords ?? []],
    }
    original.set(words, option)
    return words
  })
  return matchOptions(matchable, query, limit).map((words) => original.get(words)!)
}

/** One row of the palette, carrying what picking it does; a submenu's rows run themselves. */
export interface PaletteOption extends EnglishWordsOption {
  choice?: SearchChoice
  /** The keys of the app's shortcut that does the same, a sequence such as `g n` included. */
  shortcut?: string
}

/** What the registry reads of the app's state. */
export interface PaletteContext {
  t: Translator<string>
  /** The region format's locale, for sizes in a detail. */
  locale: string
  /** The group the notes pages show, and whether the person may add notes and tags to it. */
  currentGroup: { id: string; name: string; canWrite: boolean } | null
  /** Whether the server can be reached. */
  online: boolean
  /**
   * The theme chosen now. A function, read each time a row is drawn: the palette keeps the rows of
   * its last search, so a theme picked with the palette open shows on them without a new search.
   */
  theme: () => ThemePreference
  /** The app's keyboard shortcuts: each command shows the keys of the row it shares a key with. */
  shortcuts: readonly ShortcutRow[]
  /** The group whose Activity the rail shows, or `null` while it shows none. */
  activityGroupId: string | null
  /** The group whose Billing tab the account menu shows, or `null` while it shows none. */
  billingGroupId?: string | null
  /** The open page's own commands. */
  pageCommands: readonly PageCommand[]
  /** Only guests outside the demo can keep their account. */
  guest: boolean
  demo?: boolean
  /** Whether "Open benchmark" is listed: development builds and the public demo only. */
  benchmark: boolean
  /** Whether the browser offers to install the app now. */
  canInstall: boolean
  /** Whether two-factor sign-in is on: "Turn off two-factor sign-in" is listed only then. */
  twoFactor?: boolean
  /**
   * Whether the notes example is on; left out, it is. Off, no command names notes. Tags, New tag
   * and the API tokens setting stay: the token API serves a product's own routes too.
   */
  notes?: boolean
  /**
   * Whether the plan of `currentGroup` lets a note be made; left out, it does. `false` (its note cap
   * is 0) leaves out New note, its row for a typed title and Import notes. Tags stay.
   */
  newNote?: boolean
  /**
   * Whether files are on; left out, they are. Off, "Download your data" and "Change profile
   * picture" are not listed, since the server can neither build an export nor keep a picture.
   */
  files?: boolean
}

/** The Go to commands: the rail's and the shortcuts' destinations, with the words that find them. */
const GO_TO: readonly {
  id: string
  /** The `app` key of the label, which is also the description of its shortcut row. */
  key: string
  href: (context: PaletteContext) => string | null
  /** The `app` key of the older "Open …" name, kept as an alias in every language. */
  open?: string
  aliases: readonly string[]
}[] = [
  {
    id: "overview",
    key: `Frame.overview`,
    href: (context) => context.currentGroup ? OVERVIEW_PATHS.root : null,
    open: `Search.openOverview`,
    aliases: [`dashboard`, `stats`, `charts`, `обзор`, `статистика`, `дашборд`],
  },
  {
    id: "notes",
    key: `Frame.notes`,
    href: (context) => context.notes === false ? null : NOTE_PATHS.list,
    aliases: [`notes list`, `all notes`, `заметки`, `список заметок`],
  },
  {
    id: "tags",
    key: `Frame.tags`,
    href: () => TAG_PATHS.list,
    aliases: [`labels`, `categories`, `метки`, `теги`, `ярлыки`],
  },
  {
    id: "activity",
    key: `Frame.activity`,
    href: (context) =>
      context.activityGroupId === null ? null : GROUP_PATHS.activity(context.activityGroupId),
    aliases: [`history`, `log`, `audit`, `changes`, `активность`, `история`, `журнал`],
  },
  {
    id: "billing",
    key: `GroupEditor.tabBilling`,
    href: (context) => context.billingGroupId ? GROUP_PATHS.billing(context.billingGroupId) : null,
    aliases: [`plan`, `subscription`, `payment`, `оплата`, `подписка`, `тариф`],
  },
  {
    id: "groups",
    key: `Frame.groups`,
    href: () => SCREEN_PATHS.groups,
    aliases: [`teams`, `workspaces`, `members`, `группы`, `команды`],
  },
  {
    id: "notifications",
    key: `Shortcuts.notifications`,
    href: () => SCREEN_PATHS.notifications,
    open: `Search.openNotifications`,
    aliases: [`inbox`, `alerts`, `уведомления`, `входящие`],
  },
  {
    id: "profile",
    key: `Shortcuts.profile`,
    href: () => SCREEN_PATHS.profile,
    open: `Search.openProfile`,
    aliases: [`my account`, `me`, `профиль`, `мой аккаунт`],
  },
]

/** The words a first-time person tries for Theme and the profile sections, all under Settings. */
export const SETTINGS_ALIASES: readonly string[] = [`settings`, `настройки`]

/** The words that find "Keyboard shortcuts". */
export const SHORTCUTS_ALIASES: readonly string[] = [
  `hotkeys`,
  `keys`,
  `keyboard`,
  `горячие клавиши`,
  `сочетания клавиш`,
]

/** The words that find "Sign out". */
export const SIGN_OUT_ALIASES: readonly string[] = [
  `log out`,
  `logout`,
  `sign off`,
  `выйти`,
  `выход`,
]

/** Extra words for each profile section, beyond its English name and description. */
const SECTION_ALIASES: Record<ProfileSectionId, readonly string[]> = {
  account: [`name`, `email`, `e-mail`, `аккаунт`, `имя`, `почта`],
  security: [
    `password`,
    `two-factor`,
    `2fa`,
    `passkey`,
    `sessions`,
    `devices`,
    `пароль`,
    `безопасность`,
    `вход`,
  ],
  region: [
    `language`,
    `time zone`,
    `date format`,
    `clock`,
    `locale`,
    `язык`,
    `часовой пояс`,
    `формат даты`,
  ],
  appearance: [`look`, `colors`, `внешний вид`, `оформление`],
  notifications: [`push`, `email notifications`, `уведомления`, `оповещения`],
  "api-tokens": [
    `delete credentials`,
    `api key`,
    `access token`,
    `client id`,
    `токен`,
    `ключ api`,
    `приложения`,
  ],
  "danger-zone": [`delete account`, `close account`, `remove account`, `удалить аккаунт`],
}

/** The three themes, in the order the profile lists them. */
const THEMES: readonly ThemePreference[] = [`system`, `light`, `dark`]

/** Extra words for each theme. */
const THEME_ALIASES: Record<ThemePreference, readonly string[]> = {
  system: [`auto`, `device`, `системная`, `как на устройстве`],
  light: [`day`, `светлая`],
  dark: [`night`, `тёмная`, `ночная`],
}

/** The keys of the shortcut row described by `key`, or `undefined` when it has none. */
function kbdOf(shortcuts: readonly ShortcutRow[], key: string): string | undefined {
  return shortcuts.find((row) => row.description === key)?.keys
}

/**
 * The keys a row shows: the palette (preact-ui 16.0.0) draws one key press and throws on a
 * sequence such as `g n`, so a sequence is kept in `shortcut` only.
 */
export function shortcutKeys(keys: string | undefined): Pick<PaletteOption, "kbd" | "shortcut"> {
  return { kbd: keys?.includes(` `) ? undefined : keys, shortcut: keys }
}

/**
 * Every command the person can take now, under their headings in the order the palette lists
 * them: This page, Go to, Create, Settings, Account. Go to comes before Create, so a typo that
 * fits both ("notse") finds the page first. A command the person cannot take is left out
 * ("New note" without a group they may write to, Activity while the rail hides it, "Install app"
 * while the browser offers no install, Notes, New note and Import notes with the notes off,
 * Download my data and Change profile picture with files off); one that needs
 * the server ({@link SERVER_ONLY}: Import notes, New group, Keep your account, Download my data,
 * Change profile picture, Delete my account, Turn off two-factor sign-in, Sign out of all other
 * devices) stays listed offline, dimmed, with why it cannot run. Each is found by its label, by its
 * English label in every language, and by the words a person would try, in English and Russian.
 *
 * @param context The app's state.
 * @param select Runs a choice made inside a submenu, which keeps the palette open.
 */
export function paletteCommands(
  context: PaletteContext,
  select: (choice: SearchChoice) => void,
): PaletteOption[] {
  const { t, currentGroup, shortcuts } = context
  const heading = {
    page: t.t(`Shortcuts.page`),
    create: t.t(`Search.create`),
    goTo: t.t(`Shortcuts.goTo`),
    settings: t.t(`Search.settings`),
    account: t.t(`Search.account`),
  }
  // A command is found by its label and detail in English too, so a person who types the English
  // word ("password", "ZIP") finds it in every language; the shortcuts dialog lists none of them.
  // A detail given as text is shown as it is.
  const command = (
    id: string,
    key: string,
    group: string,
    choice: SearchChoice,
    extra: {
      detail?: KeyedMessage | string
      aliases?: readonly string[]
      englishWords?: readonly string[]
      kbd?: string
    } = {},
  ): PaletteOption => ({
    id: `action-${id}`,
    label: t.t(key),
    detail: typeof extra.detail === `string`
      ? extra.detail
      : messageText(t, extra.detail ?? null) ?? undefined,
    aliases: extra.aliases ?? [],
    englishWords: [
      englishText(key),
      ...(extra.detail && typeof extra.detail !== `string`
        ? [englishText(extra.detail.key, extra.detail.values)]
        : []),
      ...(extra.englishWords ?? []),
    ],
    ...shortcutKeys(extra.kbd ?? kbdOf(shortcuts, key)),
    group,
    choice,
  })
  const page = (href: string) => ({ kind: "page", href }) as const
  // New note and New tag need a group the person may write to; New note, the notes on and a plan
  // that lets one be made too.
  const inGroup: KeyedMessage | null = currentGroup?.canWrite
    ? { key: `Search.inGroup`, values: { group: currentGroup.name } }
    : null
  const inNotesGroup = context.notes === false || context.newNote === false ? null : inGroup

  const thisPage = context.pageCommands.map((pageCommand): PaletteOption => ({
    id: `command-${pageCommand.id}`,
    label: pageCommand.label,
    aliases: pageCommand.aliases,
    englishWords: pageCommand.englishWords,
    ...shortcutKeys(pageCommand.kbd),
    group: heading.page,
    choice: { kind: "command", id: pageCommand.id },
  }))

  const create: PaletteOption[] = [
    // The same dialog as `n`: the note is added without leaving the page.
    ...(inNotesGroup
      ? [command("new-note", `Search.newNote`, heading.create, { kind: "new-note" }, {
        detail: inNotesGroup,
        aliases: [`add note`, `create note`, `write`, `новая заметка`, `создать заметку`],
        kbd: kbdOf(shortcuts, `Shortcuts.newNoteRow`),
      })]
      : []),
    ...(inGroup
      ? [command("new-tag", `Search.newTag`, heading.create, page(TAG_PATHS.new), {
        detail: inGroup,
        aliases: [`add tag`, `create tag`, `new label`, `новая метка`, `создать метку`],
      })]
      : []),
    ...(inNotesGroup
      ? [command(
        "import-notes",
        `Search.importNotes`,
        heading.create,
        page(IMPORT_PATHS.new(NOTE_IMPORT_KIND.id)),
        { detail: inNotesGroup, aliases: [`import csv`, `upload notes`, `импорт заметок`] },
      )]
      : []),
    command("new-group", `Search.newGroup`, heading.create, page(GROUP_PATHS.new), {
      aliases: [`add group`, `create group`, `new team`, `новая группа`, `создать группу`],
    }),
    command("connect-app", `ApiTokens.connectApp`, heading.create, page(APP_PATHS.new), {
      aliases: [
        `ai assistant`,
        `mcp`,
        `oauth`,
        `client id`,
        `client secret`,
        `app credentials`,
        `connector`,
        `claude`,
        `gemini`,
        `подключить приложение`,
        `ассистент`,
      ],
    }),
  ]

  const goTo: PaletteOption[] = GO_TO.flatMap((entry) => {
    const href = entry.href(context)
    if (href === null) return []
    return [command(entry.id, entry.key, heading.goTo, page(href), {
      aliases: [...(entry.open ? [t.t(entry.open)] : []), ...entry.aliases],
      englishWords: entry.open ? [englishText(entry.open)] : [],
    })]
  })
  if (context.benchmark) {
    goTo.push(
      command("benchmark", `Search.openBenchmark`, heading.goTo, page(SCREEN_PATHS.benchmark), {
        detail: { key: `Search.benchmarkDetail` },
        aliases: [
          `benchmark`,
          `performance`,
          `speed`,
          `speed test`,
          `load test`,
          `measure`,
          `device test`,
          `perf`,
          `бенчмарк`,
          `производительность`,
          `тест скорости`,
        ],
      }),
    )
  }

  const settings: PaletteOption[] = [
    themeCommand(t, context.theme, heading.settings, (theme) => select({ kind: "theme", theme })),
    ...PROFILE_SECTIONS.map((section) =>
      command(
        `settings-${section}`,
        PROFILE_SECTION_TEXT[section].label,
        heading.settings,
        page(profilePath(section)),
        {
          detail: { key: PROFILE_SECTION_TEXT[section].description },
          aliases: [...SECTION_ALIASES[section], ...SETTINGS_ALIASES],
        },
      )
    ),
    // Both need the file store: with files off each could only fail.
    ...(context.files === false ? [] : [
      command(
        "download-data",
        `Search.downloadData`,
        heading.settings,
        page(`${profilePath("account")}#${DATA_EXPORT_ANCHOR}`),
        {
          detail: {
            key: context.notes === false ? `Search.downloadDetailPlain` : `Search.downloadDetail`,
          },
          aliases: [
            `export my data`,
            `GDPR`,
            `archive`,
            `takeout`,
            `скачать данные`,
            `экспорт данных`,
          ],
        },
      ),
      command(
        "change-picture",
        `Search.changePicture`,
        heading.settings,
        page(`${profilePath("account")}#${PICTURE_BUTTON_ID}`),
        {
          detail: pictureRule(context.locale),
          aliases: [`avatar`, `photo`, `upload picture`, `фото`, `аватар`],
        },
      ),
    ]),
    command("shortcuts", `Frame.shortcuts`, heading.settings, { kind: "shortcuts" }, {
      aliases: SHORTCUTS_ALIASES,
      kbd: kbdOf(shortcuts, `Shortcuts.show`),
    }),
  ]

  const account: PaletteOption[] = [
    ...(context.guest && !context.demo
      ? [command("keep", `Search.keep`, heading.account, page(`/keep`), {
        detail: { key: `Search.keepDetail` },
      })]
      : []),
    ...(context.canInstall
      ? [command("install", `Search.installApp`, heading.account, { kind: "install" }, {
        aliases: [`add to home screen`, `pwa`, `desktop app`, `установить приложение`],
      })]
      : []),
    // The three risky account commands never act: each opens its section's own confirmation, which
    // keeps every check it has (password, current code, the server's rules).
    command(
      "delete-account",
      `AccountDelete.title`,
      heading.account,
      page(`${profilePath("danger-zone")}#${ACCOUNT_DELETE_BUTTON_ID}`),
      { aliases: [`delete account`, `close account`, `remove account`, `удалить аккаунт`] },
    ),
    ...(context.twoFactor && !context.guest
      ? [command(
        "turn-off-two-factor",
        `Search.turnOffTwoFactor`,
        heading.account,
        page(`${profilePath("security")}#${TOTP_DISABLE_BUTTON_ID}`),
        {
          aliases: [
            `disable 2fa`,
            `turn off 2fa`,
            `two-factor`,
            `authenticator`,
            `отключить двухфакторную`,
            `выключить 2fa`,
          ],
        },
      )]
      : []),
    // The palette does not know whether other devices are signed in: the list is read on the
    // profile only. Listed always; with no other device, the section opens without a dialog.
    command(
      "end-other-sessions",
      `SignedInDevices.signOutOthers`,
      heading.account,
      page(`${profilePath("security")}#${END_OTHERS_BUTTON_ID}`),
      {
        aliases: [
          `end other sessions`,
          `sign out everywhere`,
          `log out other devices`,
          `выйти на других устройствах`,
          `завершить другие сеансы`,
        ],
      },
    ),
    command("feedback", `Search.feedback`, heading.account, { kind: "feedback" }, {
      aliases: [`feedback`, `suggestion`, `report a problem`, `отзыв`, `обратная связь`],
      kbd: kbdOf(shortcuts, `Shortcuts.feedbackRow`),
    }),
    command("sign-out", `Frame.signOut`, heading.account, { kind: "sign-out" }, {
      aliases: SIGN_OUT_ALIASES,
    }),
  ]

  return [...thisPage, ...goTo, ...create, ...settings, ...account].map((option) =>
    SERVER_ONLY.has(option.id) ? needsServer(context, option) : option
  )
}

/**
 * The Theme command under `group`: its badge names the theme chosen now, and its submenu's rows,
 * System, Light and Dark, call `setTheme` at once and keep the palette open. `current` is read
 * each time a row is drawn: the palette keeps the rows of its last search, so a theme picked with
 * the palette open shows on them without a new search.
 */
export function themeCommand(
  t: Translator<string>,
  current: () => ThemePreference,
  group: string,
  setTheme: (theme: ThemePreference) => void,
): EnglishWordsOption {
  // Submenu rows: the palette's default filter finds them, and the shortcuts dialog lists none.
  const rows = THEMES.map((theme): CommandPaletteOption => ({
    id: `theme-${theme}`,
    label: themeName(t, theme),
    aliases: [englishText(THEME_KEYS[theme]), ...THEME_ALIASES[theme]],
    // Read when drawn: the palette keeps these rows while it stays open after a pick.
    get state() {
      return current() === theme ? t.t(`Search.current`) : undefined
    },
    keepOpen: true,
    run: () => setTheme(theme),
  }))
  return {
    id: `action-theme`,
    label: t.t(`Preferences.theme`),
    englishWords: [englishText(`Preferences.theme`)],
    aliases: [
      `dark`,
      `light`,
      `dark mode`,
      `light mode`,
      `night mode`,
      `color scheme`,
      `тема`,
      `тёмная тема`,
      `светлая тема`,
      `ночной режим`,
      ...SETTINGS_ALIASES,
    ],
    get state() {
      return themeName(t, current())
    },
    group,
    children: rows,
  }
}

/**
 * One top-level row per theme, such as "Theme → Dark", under `group`: found by the theme's name in
 * the person's language and in English, and by words such as "dark mode", so typing "dark" pins
 * it as the Best match. Enter calls `setTheme` at once and keeps the palette open, as the Theme
 * submenu's rows do; the row's badge says which theme is chosen now, read when it is drawn.
 */
export function themeRows(
  t: Translator<string>,
  current: () => ThemePreference,
  group: string,
  setTheme: (theme: ThemePreference) => void,
): EnglishWordsOption[] {
  return THEMES.map((theme): EnglishWordsOption => {
    const english = englishText(THEME_KEYS[theme]).toLowerCase()
    return {
      id: `action-theme-${theme}`,
      label: t.t(`Search.themeRow`, { theme: themeName(t, theme) }),
      // Aliases, not English words, so each of them can start a Best match in every language;
      // the shortcuts dialog does not list these rows.
      aliases: [
        themeName(t, theme),
        ...THEME_ALIASES[theme],
        english,
        `${english} mode`,
        `${english} theme`,
      ],
      englishWords: [englishText(`Search.themeRow`, { theme: englishText(THEME_KEYS[theme]) })],
      get state() {
        return current() === theme ? t.t(`Search.current`) : undefined
      },
      group,
      keepOpen: true,
      run: () => setTheme(theme),
    }
  })
}

/**
 * `option` with a `run` that hands its `choice` to `pick`, so the palette treats it as a command:
 * it can be the Best match, and a query that starts with ">" lists it. An option without a choice,
 * or with a submenu, comes back as it is. Getters, such as a badge read when drawn, are kept.
 */
export function withRun<C, T extends CommandPaletteOption & { choice?: C }>(
  option: T,
  pick: (choice: C, details: CommandPaletteSelectDetails) => void,
): T {
  const choice = option.choice
  if (choice === undefined || option.children !== undefined) return option
  const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(option)) as T
  copy.run = (details) => pick(choice, details)
  return copy
}

/**
 * What a pick asks for: a group row's Ctrl Enter (⌘Enter) opens the group's settings instead of
 * switching to it, and a quick-create row's creates the item at once instead of opening its form;
 * every other choice is the same either way.
 */
export function pickedChoice(choice: SearchChoice, alternative: boolean): SearchChoice {
  if (!alternative) return choice
  if (choice.kind === "switch-group") return { kind: "group-settings", groupId: choice.groupId }
  if (choice.kind === "quick-create") return { ...choice, now: true }
  return choice
}

/** The most characters of the query a row repeats: a quick-create row, the search's hint row. */
const QUOTED_MAX = 40

/**
 * `query` trimmed and cut to {@link QUOTED_MAX} characters, an emoji counting as one. A cut ends in
 * "…" right after the last word kept, never after a space.
 */
export function quoted(query: string): string {
  const characters = Array.from(query.trim())
  return characters.length > QUOTED_MAX
    ? `${characters.slice(0, QUOTED_MAX).join("").trimEnd()}…`
    : characters.join("")
}

/**
 * The Create rows that make something from what was typed: `New note: "…"`, `New tag: "…"` and
 * `New group: "…"`, with the whole trimmed query as the title or name. None for a query that is
 * empty or only spaces. They are built from the query, never matched against it, so any text gets
 * them. Who may create follows the plain New note, New tag and New group commands: a note or tag
 * needs a group the person may write to, and a note the notes on and a plan that lets one be made
 * too; a group needs the server, so offline its row stays listed, dimmed, with why. The label shows
 * the text capped by {@link quoted} and isolated, so a long or right-to-left query neither overflows
 * the row nor reorders the label.
 */
export function quickCreateRows(context: PaletteContext, query: string): PaletteOption[] {
  const { t, currentGroup } = context
  const title = query.trim()
  if (title === "") return []
  const writable = currentGroup?.canWrite ? currentGroup : null
  const row = (entity: QuickCreateEntity, key: string): PaletteOption => ({
    id: `quick-create-${entity}`,
    label: t.t(`Search.withText`, { label: t.t(key), text: isolate(quoted(title)) }),
    group: t.t(`Search.create`),
    choice: { kind: "quick-create", entity, title },
  })
  const detail = writable ? t.t(`Search.inGroup`, { group: writable.name }) : undefined
  return [
    ...(writable && context.notes !== false && context.newNote !== false
      ? [{ ...row("note", `Search.newNote`), detail }]
      : []),
    ...(writable ? [{ ...row("tag", `Search.newTag`), detail }] : []),
    needsServer(context, row("group", `Search.newGroup`)),
  ]
}

/**
 * The commands only the server can carry out: each makes or changes something there, or opens a
 * section whose one action calls it. Going to a page and the settings that read the device's data
 * work offline; so do New note and New tag, queued until the connection is back, and Sign out,
 * which signs this page out at once and ends the server's session later.
 */
const SERVER_ONLY = new Set(
  [
    `import-notes`,
    `new-group`,
    `keep`,
    `download-data`,
    `change-picture`,
    `delete-account`,
    `turn-off-two-factor`,
    `end-other-sessions`,
  ].map((id) => `action-${id}`),
)

/**
 * `option` as the server must run it: offline it stays listed but dimmed, with why, so the person
 * learns why it does nothing instead of finding it missing.
 */
function needsServer(context: PaletteContext, option: PaletteOption): PaletteOption {
  return {
    ...option,
    disabledReason: context.online ? undefined : context.t.t(`Search.needsConnection`),
  }
}

/**
 * The person's groups whose name matches, one row each: Enter makes it the current group, and
 * Ctrl Enter (⌘Enter) opens its settings. Found by its name and by "Switch to …".
 */
export function groupRow(
  t: Translator<string>,
  group: { id: string; name: string },
  detail: string,
  current: boolean,
): PaletteOption {
  return {
    id: `group-${group.id}`,
    label: group.name,
    detail,
    hint: current ? t.t(`Search.current`) : undefined,
    aliases: [
      t.t(`Search.switchTo`, { group: group.name }),
      englishText(`Search.switchTo`, { group: group.name }),
    ],
    group: t.t(`Search.groups`),
    choice: { kind: "switch-group", groupId: group.id },
  }
}
