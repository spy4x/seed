import type { JSX } from "preact"
import { useEffect, useMemo } from "preact/hooks"
import { useSearch } from "wouter-preact"
import { IconMail } from "@spy4x/preact-icons"
import {
  type AdminSubscriberFilter,
  adminSubscriberFilterQuery,
  parseAdminSubscriberFilter,
} from "@domain/subscribers"
import { AdminNewsletterScreen, type AdminNewsletterTab } from "@ui/admin/newsletter-screen.tsx"
import { type AdminPageCommand, adminPageCommand } from "@ui/admin/palette-commands.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "@ui/shell/i18n.ts"
import { usePageCommands } from "../../page-commands.ts"
import type { AdminContext, AdminModule } from "../types.ts"
import { createNewsletterState, type NewsletterState } from "./state.ts"

const PATH = `/newsletter`

/** One newsletter state per signed-in session: a new session starts with nothing loaded. */
const states = new WeakMap<AdminContext, NewsletterState>()

function newsletterState(context: AdminContext): NewsletterState {
  let state = states.get(context)
  if (!state) {
    state = createNewsletterState(context.request, context.toasts, context.signedOut)
    states.set(context, state)
  }
  return state
}

/**
 * The page's address for a filter and a tab; each part at its default is left out, and so is the
 * search text, always: an address is kept in the browser's history and sent in `Referer`.
 */
export function newsletterHref(filter: AdminSubscriberFilter, tab: AdminNewsletterTab): string {
  const params = new URLSearchParams(adminSubscriberFilterQuery({ ...filter, query: `` }))
  if (tab !== `subscribers`) params.set(`tab`, tab)
  const query = params.toString()
  return query ? `${PATH}?${query}` : PATH
}

/**
 * The page's palette commands: Export, which runs what the Export button runs. None while an
 * export runs, as the button is disabled then.
 */
export function newsletterPageCommands(
  t: Translator<string>,
  exporting: boolean,
  exportCsv: () => void,
): AdminPageCommand[] {
  if (exporting) return []
  return [
    adminPageCommand(t, `newsletter-export`, `AdminNewsletter.export`, exportCsv, [
      `csv`,
      `download subscribers`,
      `экспорт`,
      `выгрузить подписчиков`,
    ]),
  ]
}

/**
 * The page. Its status, page number and open tab live in the address, so back and forward step
 * through them; the search text lives in the module's state only, for the session.
 */
function NewsletterView({ context }: { context: AdminContext }): JSX.Element {
  const state = newsletterState(context)
  const search = useSearch()
  const params = useMemo(() => new URLSearchParams(search), [search])
  const query = state.query.value
  const filter = useMemo(() => ({ ...parseAdminSubscriberFilter(params), query }), [params, query])
  const tab: AdminNewsletterTab = params.get(`tab`) === `sends` ? `sends` : `subscribers`
  useEffect(() => {
    state.closeDialog()
    state.loadStats()
    state.loadSends()
  }, [context])
  useEffect(() => {
    state.loadList(filter)
  }, [filter])
  const list = state.list.value
  const dialog = state.dialog.value
  const t = useAdminText()
  usePageCommands(newsletterPageCommands(t, state.exporting.value, () => state.exportCsv()))
  const go = (next: AdminSubscriberFilter, replace?: boolean) => {
    state.query.value = next.query
    // A new search alone leaves the address as it is: no history entry that only repeats it.
    const href = newsletterHref(next, tab)
    if (href !== newsletterHref(filter, tab)) context.navigate(href, { replace })
  }
  return (
    <AdminNewsletterScreen
      tab={tab}
      onTab={(next) => context.navigate(newsletterHref(filter, next), { replace: true })}
      stats={state.stats.value.data}
      statsError={state.stats.value.error}
      filter={filter}
      list={list.list}
      pending={list.pending}
      error={list.error}
      onSearch={go}
      onPage={(page) => go({ ...filter, page })}
      sends={state.sends.value.data}
      sendsError={state.sends.value.error}
      onRetry={() => {
        state.loadStats()
        state.loadSends()
        state.loadList(filter)
      }}
      dialog={dialog.dialog}
      dialogError={dialog.error}
      dialogPending={dialog.pending}
      onOpenDialog={state.openDialog}
      onCloseDialog={state.closeDialog}
      onConfirm={() => state.confirm()}
      done={state.done.value}
      exporting={state.exporting.value}
      onExport={() => state.exportCsv()}
    />
  )
}

/** The newsletter's subscribers, numbers and sent issues, with remove, resend and export. */
export const newsletterModule: AdminModule = {
  id: `newsletter`,
  nav: { name: `AdminNav.newsletter`, href: PATH, Icon: IconMail },
  routes: [{ path: PATH, View: NewsletterView }],
}
