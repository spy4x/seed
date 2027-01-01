import type { ComponentChildren, ComponentType } from "preact"
import type { ReadonlySignal } from "@preact/signals"
import type { IconProps } from "@spy4x/preact-icons"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { User } from "@domain/identity"
import type { Formatters } from "@spy4x/time/format"
import type { LeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import type { OpenedRecord } from "@platform/palette-recent.ts"
import type { AdminDraftRecovery, AdminFetch } from "../state.ts"

/**
 * What every module's page gets from the app: the API, the toasts, the operator and the router.
 * Built once per signed-in session (`app.tsx`), so a module may key its own state on it.
 */
export interface AdminContext {
  /** Calls the API on the app's own origin. A 401 signs the app out; the caller sees the failure. */
  request: AdminFetch
  /** Signs the app out, as `request` does on a 401, for a call that reads bytes with `fetch`. */
  signedOut: () => void
  drafts?: AdminDraftRecovery
  toasts: ToastStore
  /** The signed-in operator. */
  operator: User
  /** Whether this is the public demo account. Unknown until the shell can identify it. */
  demoAdmin?: ReadonlySignal<boolean | undefined>
  /**
   * The router's `navigate`, asking first while a page holds unsaved changes
   * (`@platform/leave.ts`). A page's `UnsavedGuard` takes the router's own `navigate` instead (`useLocation`).
   */
  navigate: (href: string, options?: { replace?: boolean }) => void
  /** The app's one guard: a page's `UnsavedGuard` gets it as `leaveGuard`, so `navigate` asks. */
  leaveGuard: LeaveGuard
  /** Every module's tabs for the person page, in registry order (`registry.ts`). */
  personTabs: readonly AdminPersonTab[]
  /**
   * The ids `GET /api/admin/modules` lists: the optional modules that are on, `notes` while the
   * notes are on (`NOTES`), `attachments` while any attachment kind is served, `files` while files
   * are on and `view-as` while an operator can open a read-only view of a person. `null` until
   * read, once per session.
   */
  moduleIds: ReadonlySignal<ReadonlySet<string> | null>
  /** The operator's own formatter: their region format, time zone and clock. */
  format(): Formatters
  /**
   * Keeps a user or group whose page loaded, so the palette lists it under "Recent"
   * (`paletteRecent.open`). Left out, nothing is kept.
   */
  opened?: (record: OpenedRecord) => void
}

/** One page of a module: a wouter path pattern and the view that fills the frame there. */
export interface AdminRoute {
  path: string
  /** The page's name in the browser tab, as a catalog key; left out, the rail entry's name. */
  title?: string
  View: ComponentType<{ context: AdminContext; params: Record<string, string> }>
}

/** A tab a module adds to the person page (`/users/:id`), after the page's own tabs. */
export interface AdminPersonTab {
  id: string
  /** The tab's name, as a catalog key. */
  label: string
  /**
   * The tab's content. Its elements mount only while the tab is open, so a component it returns
   * may load its own data when it mounts.
   */
  render: (props: { context: AdminContext; userId: number }) => ComponentChildren
}

/**
 * One section of the operator area (`docs/admin-modules.md`): its sidebar entry, its pages and,
 * optionally, tabs on the person page. Its API lives in `apps/api/routes/admin/<id>.ts`.
 */
export interface AdminModule {
  /** The same id as the API module. */
  id: string
  /**
   * A module a product turns on with a setting, such as the catalog (`CATALOG=true`). The app shows
   * it only once `GET /api/admin/modules` lists it, and it adds no person tabs.
   */
  optional?: true
  /**
   * The rail entry; its `href` is the module's first page. `name` is a catalog key, translated
   * where the rail and shortcuts show it.
   */
  nav: { name: string; href: string; Icon: ComponentType<IconProps> }
  routes: readonly AdminRoute[]
  personTabs?: readonly AdminPersonTab[]
}
