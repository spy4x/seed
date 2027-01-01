import type { JSX } from "preact"
import { useEffect, useMemo, useState } from "preact/hooks"
import { computed, signal } from "@preact/signals"
import { LoadingSpinner } from "@spy4x/preact-ui/loading-spinner"
import { Toastr } from "@spy4x/preact-ui/toastr"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import type { createThemeStore } from "@spy4x/preact-signals/theme"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import { matchRoute, Redirect, Route, Switch, useLocation, useRouter } from "wouter-preact"
import { useRouteAnnouncer } from "@spy4x/preact-system/route-announcer"
import {
  ADMIN_PATHS,
  AdminFrame,
  AdminNoAccess,
  adminPageTitle,
  AdminShell,
  AdminSignInScreen,
} from "@ui/admin/frame.tsx"
import { NotFoundScreen } from "@ui/shell/not-found-screen.tsx"
import { pageTitle } from "@ui/shell/brand.ts"
import {
  type AdminStore,
  type DemoAdminCredentials,
  hasAdminAccess,
  isDemoAdmin,
  operatorName,
  readDemoAdmin,
  readOperatorEmail,
} from "./state.ts"
import { ADMIN_MODULES, adminPersonTabs, shownModules } from "./modules/registry.ts"
import type { AdminContext, AdminModule } from "./modules/types.ts"
import { FormatContext } from "@spy4x/preact-ui/format"
import { deviceFormat } from "@spy4x/time/format"
import { I18nContext, useT } from "@spy4x/preact-ui/i18n"
import { isLanguage, LANGUAGES } from "@domain/identity"
import { languageSetting, pickLanguage } from "@platform/i18n.ts"
import { kept, languages as pageLanguages } from "./i18n.ts"
import { createOperatorFormat, type OperatorFormat } from "./preferences.ts"
import {
  adminGoTo,
  adminPageActionCommands,
  adminShortcutRows,
  focusListFilter,
  onListPage,
} from "./shortcuts.ts"
import { pageCommands } from "./page-commands.ts"
import {
  adminPaletteContext,
  type AdminSearchChoice,
  AdminSearchPalette,
  type AdminSearchPaletteProps,
} from "@ui/admin/palette.tsx"
import { adminPaletteCommands } from "@ui/admin/palette-commands.ts"
import { guardNavigate } from "@platform/leave.ts"
import {
  type createSingleKeysSetting,
  hasFinePointer,
  singleKeys as deviceSingleKeys,
  useShortcuts,
} from "@platform/shortcuts.ts"
import { paletteRecent } from "@platform/palette-recent.ts"

export interface AppProps {
  store: AdminStore
  theme: ReturnType<typeof createThemeStore>
  toasts: ToastStore
  /** The modules to show; the registry's by default. Tests pass their own. */
  modules?: readonly AdminModule[]
  /** The operator's own date format; one over `store.request` by default. Tests pass their own. */
  operatorFormat?: OperatorFormat
  /** The single-key shortcuts' switch; this device's by default. Tests pass their own. */
  singleKeys?: ReturnType<typeof createSingleKeysSetting>
  /** The page's languages; the build's by default. Tests pass their own. */
  languages?: Pick<
    typeof pageLanguages,
    "translator" | "use" | "setNumberLocale" | "loading" | "failed"
  >
}

/**
 * The admin app: the operator area. It runs on its own host, signs in with a password
 * (and code) against the same API, and holds no code of the SPA. Signed in, it shows the shell with
 * one sidebar entry per module (`modules/registry.ts`) and the pages each module registers.
 */
export function App(props: AppProps): JSX.Element {
  const languages = props.languages ?? pageLanguages
  // Every word in the operator's language: the one they chose, else this device's.
  return (
    <I18nContext.Provider value={languages.translator.value}>
      <Operator {...props} languages={languages} />
    </I18nContext.Provider>
  )
}

function Operator(
  {
    store,
    theme,
    toasts,
    modules: allModules = ADMIN_MODULES,
    operatorFormat,
    singleKeys = deviceSingleKeys,
    languages = pageLanguages,
  }: AppProps,
): JSX.Element {
  const own = useMemo(() =>
    operatorFormat ?? createOperatorFormat(store.request, {
      language: () => languages.translator.value.language,
      deviceLocales: () => [deviceFormat().locale, ...(globalThis.navigator?.languages ?? [])],
    }), [store])
  const session = store.session.value
  // A sign-out made offline reaches the server as soon as the browser is online again.
  useEffect(() => store.watchOwedSignOut(), [store])
  const [path, navigate] = useLocation()
  // Shortcuts, the sidebar and modules navigate through this one, so a page with unsaved changes
  // asks before any of them leaves it (`@platform/leave.ts`).
  const leaveGuard = useMemo(createLeaveGuard, [])
  const leave = useMemo(() => guardNavigate(leaveGuard, navigate), [leaveGuard, navigate])
  const user = session.step === "signed-in" ? session.user : null
  // The optional modules the API has on (`GET /api/admin/modules`), read once per session; `null`
  // until read. The rail shows an optional module only once it is listed. A signal, so the modules
  // read it through the context (`AdminContext.moduleIds`), which is built before it arrives.
  const moduleList = useMemo(() => signal<ReadonlySet<string> | null>(null), [])
  const moduleIds = moduleList.value
  useEffect(() => {
    moduleList.value = null
    if (!user || !hasAdminAccess(user)) return
    let current = true
    void store.request<{ ids: string[] }>("/api/admin/modules").then((result) => {
      if (current) moduleList.value = new Set(result.ok ? result.data.ids : [])
    })
    return () => {
      current = false
    }
  }, [user?.id])
  const modules = useMemo(() => shownModules(allModules, moduleIds ?? new Set()), [
    allModules,
    moduleIds,
  ])
  // The tab says "Users · Admin · Seed", so an operator never mistakes it for the product's.
  const t = useT()
  const tag = t.t(`AdminFrame.tag`)
  // The modules name their rail entries by catalog key; the rail, the tab title and the shortcuts
  // show them in the page's language.
  const navItems = modules.map((module) => ({ ...module.nav, name: t.t(module.nav.name) }))
  // Until the list is read, every module's pages answer, so a link to one never bounces.
  const routed = moduleIds === null ? allModules : modules
  const { parser } = useRouter()
  const found = routed.flatMap((module) => module.routes)
    .find((route) => matchRoute(parser, route.path, path)[0])
  const title = !user || !hasAdminAccess(user)
    ? pageTitle(tag)
    : found
    ? adminPageTitle(navItems, path, tag, found.title && t.t(found.title))
    : pageTitle(t.t(`AdminNotFound.title`), tag)
  useRouteAnnouncer({ path, title, keepPageFocus: true })
  // A new page starts at its top; the router keeps the old page's scroll, so a person opened from
  // far down the list would show with their header under the top bar. A tab change (`?tab=`) keeps
  // the path and so the scroll.
  useEffect(() => globalThis.scrollTo?.(0, 0), [path])
  // The operator's own region format, zone and clock, read again for each signed-in session.
  useEffect(() => {
    if (user) void own.load()
    else own.reset()
  }, [user?.id])
  // The operator's language: one chosen in this admin app on this device, else their account's,
  // else the browser's. The account's is set in the product's app; the admin app only reads it.
  const chosen = own.language.value
  const [deviceChoice, setDeviceChoice] = useState(() => {
    const value = kept.read()
    return isLanguage(value) ? value : null
  })
  const requested = globalThis.navigator?.languages
  useEffect(() => {
    void languages.use(pickLanguage(LANGUAGES, deviceChoice, chosen, requested))
  }, [chosen, deviceChoice])
  const language = languageSetting({
    languages: LANGUAGES,
    current: deviceChoice,
    // "Automatic" is what the account and the browser give without a choice here.
    automatic: pickLanguage(LANGUAGES, chosen, null, requested),
    loading: languages.loading.value,
    failed: languages.failed.value,
    choose: (tag) => {
      kept.write(tag)
      setDeviceChoice(tag)
    },
  })
  // Numbers inside messages follow the operator's region format.
  const numberLocale = own.format.value.locale
  useEffect(() => languages.setNumberLocale(numberLocale), [numberLocale])
  // The operator's address, the account cell's name when they have none.
  const address = useMemo(() => signal<string | null>(null), [user?.id])
  const email = address.value
  useEffect(() => {
    if (!user) return
    void readOperatorEmail(store.request).then((email) => {
      address.value = email
    })
  }, [address])

  // The public demo's admin account, shown on the sign-in page; read once.
  const demoAdmin = useMemo(() => signal<DemoAdminCredentials | null | undefined>(undefined), [])
  useEffect(() => {
    void readDemoAdmin(store.request).then((admin) => {
      demoAdmin.value = admin
    })
  }, [])

  // One context per signed-in session, so a module's state starts empty for the next one.
  const context = useMemo<AdminContext | null>(
    () =>
      user && {
        request: store.request,
        signedOut: store.signedOut,
        drafts: store.drafts,
        toasts,
        operator: user,
        demoAdmin: computed(() => isDemoAdmin(demoAdmin.value, address.value)),
        navigate: leave,
        leaveGuard,
        // An optional module adds no person tabs, so the context need not wait for the list.
        personTabs: adminPersonTabs(allModules.filter((module) => !module.optional)),
        moduleIds: moduleList,
        format: () => own.format.value,
        opened: paletteRecent.open,
      },
    [user?.id, allModules],
  )
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const shortcutRows = adminShortcutRows({
    modules,
    t,
    path,
    navigate: leave,
    openShortcuts: () => setShortcutsOpen(true),
    focusListFilter,
  })
  // Bound only in the signed-in shell, which draws the list too.
  useShortcuts(user && hasAdminAccess(user) ? shortcutRows : [], singleKeys.on.value)
  // The open page's commands: the view's own, then its `c` action, as its key opens it.
  const page = [...pageCommands.value, ...adminPageActionCommands(t, path, leave)]
  // A palette pick runs what its shortcut, menu entry or switch runs.
  const pick = (choice: AdminSearchChoice) => {
    if (choice.kind === "page") leave(choice.href)
    else if (choice.kind === "command") page.find((command) => command.id === choice.id)?.run()
    // The account menu's Theme sets it the same way.
    else if (choice.kind === "theme") theme.set(choice.theme as Parameters<typeof theme.set>[0])
    else if (choice.kind === "single-keys") singleKeys.set(choice.on)
    else if (choice.kind === "shortcuts") setShortcutsOpen(true)
    else if (choice.kind === "list-filter") focusListFilter()
    // The account menu's Sign out runs the same.
    else if (choice.kind === "sign-out") store.signOut()
  }
  const toastr = <Toastr toasts={toasts.list.value} onDismiss={toasts.remove} dataE2E="toasts" />

  if (session.step === "loading") {
    return <LoadingSpinner size="lg" label={t.t(`AdminApp.loading`)} class="min-h-dvh bg-canvas" />
  }

  if (!user || !context) {
    const step = session.step === "one-time-code" ? "one-time-code" : "credentials"
    const wanted = step === "one-time-code" ? ADMIN_PATHS.oneTimeCode : ADMIN_PATHS.signIn
    if (path !== wanted) return <Redirect to={wanted} replace />
    return (
      <AdminFrame
        operatorName={null}
        canSignOut={step === "one-time-code"}
        onSignOut={store.signOut}
        navigate={navigate}
        wide={false}
      >
        <AdminSignInScreen
          step={step}
          busy={session.busy}
          error={session.error}
          onSignIn={store.signIn}
          onOneTimeCode={store.oneTimeCode}
          demoAdmin={demoAdmin.value ?? null}
        />
      </AdminFrame>
    )
  }

  if (path === ADMIN_PATHS.signIn || path === ADMIN_PATHS.oneTimeCode) {
    return <Redirect to={context.drafts?.resume?.path ?? ADMIN_PATHS.dashboard} replace />
  }
  if (context.drafts?.resume && context.drafts.resume.path !== path) delete context.drafts.resume
  if (!hasAdminAccess(user)) {
    return (
      <AdminFrame operatorName={operatorName(user, email)} canSignOut onSignOut={store.signOut}>
        <AdminNoAccess />
      </AdminFrame>
    )
  }

  const palette: AdminSearchPaletteProps = {
    goTo: adminGoTo(modules),
    listFilter: onListPage(modules, path),
    theme: theme.preference.value,
    singleKeys: singleKeys.on.value,
    page,
    onSelect: pick,
    recent: paletteRecent,
    // A signal: a page that loads after this render redraws the palette with its record.
    opened: paletteRecent.opened.value,
  }
  return (
    <FormatContext.Provider value={own.format.value}>
      <AdminShell
        navItems={navItems}
        // The not-found page belongs to no section: `/users/x/y` marks no rail entry.
        currentPath={found ? path : undefined}
        operator={{ name: operatorName(user, email), email }}
        theme={theme}
        language={language}
        onSignOut={store.signOut}
        navigate={leave}
        search={<AdminSearchPalette {...palette} />}
        shortcuts={{
          rows: shortcutRows,
          // The palette's own registry, built only while the dialog shows it.
          commands: shortcutsOpen
            ? adminPaletteCommands(adminPaletteContext(t, palette), pick)
            : undefined,
          open: shortcutsOpen,
          onOpen: () => setShortcutsOpen(true),
          onClose: () => setShortcutsOpen(false),
          singleKeys: singleKeys.on.value,
          onSingleKeys: singleKeys.set,
          inMenu: hasFinePointer(),
        }}
      >
        <Switch>
          {routed.flatMap((module) =>
            module.routes.map(({ path: pattern, View }) => (
              <Route key={`${module.id}:${pattern}`} path={pattern}>
                {(params) => <View context={context} params={params as Record<string, string>} />}
              </Route>
            ))
          )}
          <Route>
            <NotFoundScreen audience="operator" navigate={leave} />
          </Route>
        </Switch>
        {toastr}
      </AdminShell>
    </FormatContext.Provider>
  )
}
