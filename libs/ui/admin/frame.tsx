import type { ComponentChildren, ComponentType, JSX } from "preact"
import { useState } from "preact/hooks"
import type { IconProps } from "@spy4x/preact-icons"
import { type AuthCredentials, AuthForm } from "@spy4x/preact-system/auth-form"
import { type AccountMenuLanguage, AccountTag } from "@spy4x/preact-system/account-menu"
import { AppShell } from "@spy4x/preact-system/app-shell"
import { Button } from "@spy4x/preact-ui/button"
import { CopyButton } from "@spy4x/preact-ui/copy-button"
import { Link } from "@spy4x/preact-ui/link"
import { Notice } from "@spy4x/preact-ui/notice"
import { Stack } from "@spy4x/preact-ui/layout"
import { AuthCard } from "../auth/auth-screen.tsx"
import {
  type FrameShortcuts,
  type FrameTheme,
  shortcutsMenuItems,
  useSearchEntries,
} from "../shell/frame.tsx"
import { entryKeys, ShortcutsList } from "../shell/shortcuts.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { useAdminText, useAppText } from "../shell/i18n.ts"
import { Rich } from "@spy4x/preact-ui/i18n"
import { pageTitle, PRODUCT_NAME } from "../shell/brand.ts"

/** Milliseconds a list the server searches waits after the last keystroke before it asks. */
export const ADMIN_SEARCH_DELAY = 300

/**
 * The pages of the admin app (`apps/admin`) that its screens link to. It runs on a host of
 * its own. Its routes and its links name these, never a string of their own; a module's own page
 * names its path in its module (`apps/admin/src/modules/`).
 */
export const ADMIN_PATHS = {
  dashboard: "/",
  users: "/users",
  user: (userId: number) => `/users/${userId}`,
  signIn: "/sign-in",
  oneTimeCode: "/one-time-code",
} as const

/**
 * The word that marks the operator area, in English: the titles' middle part where no translator
 * is at hand. The badge and the titles read `AdminFrame.tag` in the operator's language.
 */
const ADMIN_TAG = "Admin"

/**
 * The brand of the admin pages outside the operator shell: the product's name and the neutral
 * "Admin" badge, which tells an operator at once that this is not the product. It shows on the
 * signed-out pages and on the no-access page of a signed-in person without operator access. The
 * operator shell has no brand; the same badge sits under the operator's avatar in the rail instead.
 */
function AdminBrand({ navigate }: { navigate?: Navigate }): JSX.Element {
  const t = useAdminText()
  return (
    <Link
      href={ADMIN_PATHS.dashboard}
      navigate={navigate}
      class="-ms-2 flex min-h-11 shrink-0 items-center gap-2 rounded-md px-2"
    >
      <span class="text-base font-semibold text-foreground">{PRODUCT_NAME}</span>
      <span data-e2e="admin-mark">
        <AccountTag tag={t.t("AdminFrame.tag")} />
      </span>
    </Link>
  )
}

/** The signed-in operator, as the frame shows them. */
export interface AdminShellOperator {
  name: string
  email: string | null
}

/** One rail entry: a module's page. */
export interface AdminNavItem {
  name: string
  href: string
  Icon: ComponentType<IconProps>
}

/**
 * The signed-in admin app's frame: the library's `AppShell`, the same shell as
 * the product's, so the two look made by one person.
 *
 * - The rail's top zone holds only "Search", an icon cell with its tooltip that opens `search`, as
 *   the product's rail does under its group switcher. There is no group switcher, because
 *   operators work across every group, and no brand, which would repeat the Dashboard entry.
 * - The middle is one entry per module, Dashboard first.
 * - The bottom is the operator's account menu (the theme and Sign out), with a neutral "Admin"
 *   badge under the avatar, so the cell an operator checks says where they are signed in.
 *
 * On a phone the first four modules are tabs and the last tab, "Admin", opens a sheet with
 * "Search", the rest and the operator's menu. The page sits in the wide column of 64 rem, the width
 * the design language and `docs/design/ui-layout.md` rule 6 give a page of tables and dashboards.
 *
 * `search` is drawn once, at the end of the page's column, with no trigger of its own (such as
 * `AdminSearchPalette`, which binds Ctrl K itself); both "Search" entries open it.
 */
export function AdminShell(
  {
    navItems,
    currentPath,
    operator,
    theme,
    onSignOut,
    navigate,
    shortcuts,
    language,
    search,
    children,
  }: {
    navItems: readonly AdminNavItem[]
    /**
     * The address of the page shown; the entry whose page it is, or is under, is marked. Left out,
     * as on the not-found page, no entry is.
     */
    currentPath?: string
    operator: AdminShellOperator
    /** The theme store; left out, the operator's menu offers no theme. */
    theme?: FrameTheme
    onSignOut: () => void
    navigate?: Navigate
    /** The admin app's keyboard shortcuts and their dialog. Left out, the shell binds none. */
    shortcuts?: FrameShortcuts
    /** The interface language and its switch: the operator's menu's "Language" entry. */
    language?: AccountMenuLanguage
    /** The search palette, drawn once. Left out, the shell has no search. */
    search?: ComponentChildren
    children: ComponentChildren
  },
): JSX.Element {
  const t = useAdminText()
  // `/` focuses a list's own search field here, so only Ctrl K (⌘K) opens the palette.
  const entries = useSearchEntries(false, useAppText().t("Frame.search"))
  const hasSearch = search !== undefined
  // Each module's `g` keys while they work, on its rail cell: "Users (G then U)".
  const keys = entryKeys(shortcuts?.rows ?? [], shortcuts?.singleKeys ?? true)
  return (
    <AppShell
      items={navItems.map(({ name, href, Icon }) => ({
        key: href,
        label: name,
        href,
        Icon,
        keyshortcuts: keys.get(href),
      }))}
      currentPath={currentPath}
      navigate={navigate}
      // The same places and wrappers as the product's frame, so the cell sits where it does there.
      switcher={hasSearch
        ? ((place) =>
          place === "sheet"
            ? <div class="flex flex-col gap-2">{entries.sheet}</div>
            : <div class="flex flex-col items-center gap-1">{entries.rail}</div>)
        : undefined}
      account={{
        // An operator known only by the address would read it twice.
        user: {
          name: operator.name,
          email: operator.email && operator.email !== operator.name ? operator.email : undefined,
        },
        items: shortcutsMenuItems(shortcuts, t.t("AdminFrame.shortcuts")),
        theme: theme?.preference.value,
        onThemeChange: theme && ((choice) => theme.set(choice)),
        signOut: { label: t.t("AdminFrame.signOut"), onClick: onSignOut },
        tag: t.t("AdminFrame.tag"),
        language,
      }}
      width="wide"
      labels={{ nav: t.t("AdminFrame.sections") }}
    >
      {children}
      {hasSearch && <div ref={entries.root}>{search}</div>}
      {shortcuts && <ShortcutsList {...shortcuts} />}
    </AppShell>
  )
}

/**
 * The browser tab's title for an admin page: `Users · Admin · Seed`, named after the entry whose
 * page it is or is under, so the tab itself says it is the operator area. A page under no entry
 * reads `Admin · Seed`. `tag` is "Admin" in the operator's language, and `name` the page's own
 * name when the entry's would mislead.
 */
export function adminPageTitle(
  navItems: readonly Pick<AdminNavItem, "href" | "name">[],
  path: string,
  tag: string = ADMIN_TAG,
  name?: string,
): string {
  const href = adminNavPath(navItems, path)
  const page = navItems.find((item) => item.href === href)?.name
  return pageTitle(name ?? page, tag)
}

/**
 * The rail entry `path` belongs to: the entry whose page it is, or the one whose page it is
 * under (`/users/42` is under `/users`). The dashboard at `/` owns only itself.
 */
export function adminNavPath(
  navItems: readonly Pick<AdminNavItem, "href">[],
  path: string,
): string {
  let best = ""
  for (const { href } of navItems) {
    const under = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`)
    if (under && href.length > best.length) best = href
  }
  return best || path
}

/**
 * The admin app's frame: the brand, the operator's name and Sign out above a column of at most 64
 * rem. Signed out, it has the brand only and a narrow column for the sign-in card.
 */
export function AdminFrame(
  { operatorName, canSignOut, onSignOut, navigate, wide = true, children }: {
    /** The signed-in operator's name, or `null` while nobody is. */
    operatorName: string | null
    /** A session exists, even one that still owes its code: Sign out ends it. */
    canSignOut: boolean
    onSignOut: () => void
    navigate?: Navigate
    /** `false` for the sign-in pages, which take a narrow column. */
    wide?: boolean
    children: ComponentChildren
  },
): JSX.Element {
  const column = wide ? "max-w-5xl" : "max-w-md"
  const t = useAdminText()
  return (
    <div class="flex min-h-dvh flex-col">
      <header
        class={`mx-auto flex w-full ${column} items-center justify-between gap-4 px-4 pt-6 pb-4`}
      >
        <AdminBrand navigate={navigate} />
        <div class="flex min-w-0 items-center gap-2">
          {operatorName && (
            <span
              class="hidden truncate text-sm text-muted sm:inline"
              data-e2e="admin-operator"
            >
              {operatorName}
            </span>
          )}
          {canSignOut && (
            <ScreenForm onSubmit={onSignOut}>
              <Button type="submit" variant="ghost" data-e2e="admin-signout">
                {t.t("AdminFrame.signOut")}
              </Button>
            </ScreenForm>
          )}
        </div>
      </header>
      <main class={`mx-auto w-full ${column} px-4 pb-12`}>{children}</main>
    </div>
  )
}

/**
 * The admin app's sign-in: the password, then the authenticator code when two-factor is on. There
 * is no sign-up, no password reset and no Google or GitHub here; those stay in the product.
 */
export function AdminSignInScreen(
  { step, busy, error, onSignIn, onOneTimeCode, demoAdmin = null }: {
    step: "credentials" | "one-time-code"
    busy: boolean
    error: string | null
    onSignIn: (credentials: AuthCredentials) => void
    onOneTimeCode: (code: string) => void
    /**
     * The public demo's admin account (docs/demo.md), or `null` outside the demo: a notice above
     * the form shows its address and password and signs in with them in one click.
     */
    demoAdmin?: { email: string; password: string } | null
  },
): JSX.Element {
  const credentials = step === "credentials"
  const t = useAdminText()
  // Where the last sign-in came from decides where its error shows: beside the button pressed.
  const [fromDemo, setFromDemo] = useState(false)
  const demoError = !!demoAdmin && credentials && fromDemo ? error : null
  const card = (
    <AuthCard
      title={t.t(credentials ? "AdminFrame.signInTitle" : "AdminFrame.codeTitle")}
      description={t.t(credentials ? "AdminFrame.signInText" : "AdminFrame.codeText")}
      e2e="admin-sign-in"
      after={!credentials && t.t(`AdminFrame.recovery`)}
    >
      <AuthForm
        mode="sign-in"
        step={step}
        busy={busy}
        error={demoError ? null : error}
        labels={{
          login: t.t("AdminFrame.login"),
          submitCode: t.t("AdminFrame.continue"),
          codeHint: t.t("AdminFrame.codeHint"),
        }}
        names={{ login: "login", code: "otp" }}
        onSignIn={(credentials) => {
          setFromDemo(false)
          onSignIn(credentials)
        }}
        onOneTimeCode={onOneTimeCode}
      />
    </AuthCard>
  )
  if (!demoAdmin || !credentials) return card
  return (
    <div class="flex w-full flex-col gap-6">
      {/* Standing information, read before the form: no live region announces it. */}
      <Notice live={false} data-e2e="admin-demo-notice">
        <Stack gap="sm">
          <p>{t.t("AdminFrame.demoNote")}</p>
          <dl class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <dt class="col-span-2 text-muted sm:col-span-1">{t.t("AdminFrame.demoEmail")}</dt>
            <dd>
              <code dir="ltr" data-e2e="admin-demo-email">{demoAdmin.email}</code>
            </dd>
            <dd>
              <CopyButton
                class="shrink-0"
                textToCopy={demoAdmin.email}
                copyLabel={t.t("AdminFrame.demoCopyEmail")}
                copiedLabel={t.t("AdminFrame.demoCopied")}
                failedLabel={t.t("AdminFrame.demoCopyFailed")}
                data-e2e="admin-demo-copy-email"
              />
            </dd>
            <dt class="col-span-2 text-muted sm:col-span-1">{t.t("AdminFrame.demoPassword")}</dt>
            <dd>
              <code dir="ltr" data-e2e="admin-demo-password">{demoAdmin.password}</code>
            </dd>
            <dd>
              <CopyButton
                class="shrink-0"
                textToCopy={demoAdmin.password}
                copyLabel={t.t("AdminFrame.demoCopyPassword")}
                copiedLabel={t.t("AdminFrame.demoCopied")}
                failedLabel={t.t("AdminFrame.demoCopyFailed")}
                data-e2e="admin-demo-copy-password"
              />
            </dd>
          </dl>
          <div>
            <Button
              variant="secondary"
              busy={busy}
              onClick={() => {
                setFromDemo(true)
                onSignIn({ login: demoAdmin.email, password: demoAdmin.password })
              }}
              data-e2e="admin-demo-sign-in"
            >
              {t.t("AdminFrame.demoSignIn")}
            </Button>
          </div>
          {demoError && (
            <Notice tone="danger" urgent data-e2e="admin-demo-error">{demoError}</Notice>
          )}
        </Stack>
      </Notice>
      {card}
    </div>
  )
}

/**
 * What a signed-in person below operator sees: no list, no detail, only the way out. The API
 * refuses them on its own; this page only says so.
 */
export function AdminNoAccess(): JSX.Element {
  const t = useAdminText()
  return (
    <AuthCard
      title={t.t("AdminFrame.noAccess")}
      description={t.t("AdminFrame.noAccessDescription")}
      e2e="admin-no-access"
    >
      <p class="text-sm text-muted">
        <Rich
          parts={t.parts("AdminFrame.noAccessHint", { command: "deno task user:role" })}
          tags={{ code: (text) => <code>{text}</code> }}
        />
      </p>
    </AuthCard>
  )
}
