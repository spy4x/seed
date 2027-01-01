import type { JSX } from "preact"
import { useEffect, useMemo, useState } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import { IconFolder } from "@spy4x/preact-icons"
import {
  type AdminGroupFileFilter,
  adminGroupFileFilterQuery,
  type AdminGroupFilter,
  adminGroupFilterQuery,
  groupTimeZone,
  parseAdminGroupFileFilter,
  parseAdminGroupFilter,
} from "@domain/groups"
import { ADMIN_GROUP_PATHS, AdminGroupsListScreen } from "@ui/admin/groups-list.tsx"
import { adminGroupPageCommands, AdminGroupScreen } from "@ui/admin/groups-detail.tsx"
import { ADMIN_OVERVIEW_VIEWS, AdminGroupOverview } from "@ui/admin/group-overview.tsx"
import { OVERVIEW_DEFAULT_PRESET } from "@ui/overview/overview-screen.tsx"
import type { DateRangeChoice } from "@spy4x/preact-ui/date-range-search"
import { rangeForPreset } from "@spy4x/preact-ui/date-range"
import { useFormat } from "@spy4x/preact-ui/format"
import { adminWidgets, createAdminOverviewState } from "./overview.ts"
import { operatorOf } from "../../state.ts"
import { usePageCommands } from "../../page-commands.ts"
import { useAdminText } from "@ui/shell/i18n.ts"
import type { AdminContext, AdminModule } from "../types.ts"
import { createGroupsState, type GroupsState } from "./state.ts"

/** One groups state per signed-in session: a new session starts with an empty list. */
const states = new WeakMap<AdminContext, GroupsState>()
const overviews = new WeakMap<AdminContext, ReturnType<typeof createAdminOverviewState>>()

function overviewState(context: AdminContext) {
  let state = overviews.get(context)
  if (!state) {
    state = createAdminOverviewState(context.request)
    overviews.set(context, state)
  }
  return state
}

function groupsState(context: AdminContext): GroupsState {
  let state = states.get(context)
  if (!state) {
    state = createGroupsState(context.request, context.toasts, context.signedOut)
    states.set(context, state)
  }
  return state
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The list. Its search, filter and sort live in the address, so back and forward step through. */
function GroupsView({ context }: { context: AdminContext }): JSX.Element {
  const state = groupsState(context)
  const search = useSearch()
  const filter = useMemo(() => parseAdminGroupFilter(new URLSearchParams(search)), [search])
  useEffect(() => {
    state.loadList(filter)
  }, [filter])
  const list = state.list.value
  // `null` until `GET /api/admin/modules` is read: drawn as with the notes on, like the group page.
  const moduleIds = context.moduleIds.value
  const notes = moduleIds === null || moduleIds.has(`notes`)
  const go = (next: AdminGroupFilter, replace?: boolean) => {
    const query = adminGroupFilterQuery(next)
    context.navigate(query ? `${ADMIN_GROUP_PATHS.list}?${query}` : ADMIN_GROUP_PATHS.list, {
      replace,
    })
  }
  return (
    <AdminGroupsListScreen
      filter={filter}
      list={list.list}
      pending={list.pending}
      error={list.error}
      onSearch={go}
      onPage={(page) => go({ ...filter, page })}
      notes={notes}
      navigate={context.navigate}
    />
  )
}

/** One group, its tabs and the action dialog. The open tab lives in the address as `?tab=`. */
function GroupView(
  { context, params }: { context: AdminContext; params: Record<string, string> },
): JSX.Element {
  const t = useAdminText()
  const state = groupsState(context)
  const [path] = useLocation()
  const search = useSearch()
  const id = params.id ?? ``
  const groupId = UUID.test(id) ? id.toLowerCase() : null
  useEffect(() => {
    state.leaveDialog()
    if (groupId !== null) state.loadGroup(groupId)
  }, [groupId])
  const query = new URLSearchParams(search)
  const tab = query.get(`tab`) ?? `members`
  // The Files tab's search and page live in the address too, so Back steps through searches.
  const fileQuery = tab === `files`
    ? adminGroupFileFilterQuery(parseAdminGroupFileFilter(query))
    : ``
  const fileFilter = useMemo(
    () => parseAdminGroupFileFilter(new URLSearchParams(fileQuery)),
    [fileQuery],
  )
  // Whether the notes are on (`GET /api/admin/modules` lists `notes`), `null` until that list is
  // read. Off, the page asks for no note widgets. Until it is read the page
  // draws as with the notes on but asks for nothing, so neither setting sees a failed request and
  // the notes-on page does not change shape when the list arrives.
  // Attachments (a kind is served) and files (a store) the same way: off, there is no file route
  // or no store, so no Files tab.
  const moduleIds = context.moduleIds.value
  const notes = moduleIds === null ? null : moduleIds.has(`notes`)
  const attachments = moduleIds === null ? null : moduleIds.has(`attachments`)
  const filesOn = moduleIds === null ? null : moduleIds.has(`files`)
  const demoAdmin = context.demoAdmin?.value
  const widgets = adminWidgets(notes !== false)
  useEffect(() => {
    if (groupId !== null && attachments === true && filesOn === true && demoAdmin !== true) {
      state.loadFiles(groupId, fileFilter)
    }
  }, [groupId, fileFilter, attachments, filesOn])
  // The gift lives in billing's routes: asked for once the module list names billing. Billing off,
  // the read answers 404 and the page shows no gift and no gift action.
  const billingOn = moduleIds?.has(`billing`) === true
  useEffect(() => {
    if (groupId !== null && billingOn) state.loadGift(groupId)
  }, [groupId, billingOn])
  const gift = state.gift.value
  const group = state.group.value
  const dialog = state.dialog.value
  const files = state.files.value
  const current = group.groupId === groupId
  const shownFiles = files.groupId === groupId && files.filter === fileFilter ? files : null
  const goFiles = (next: AdminGroupFileFilter, replace = false) => {
    const query = adminGroupFileFilterQuery(next)
    context.navigate(`${path}?tab=files${query ? `&${query}` : ``}`, { replace })
  }
  // A page past the last one, such as after the last file of a page was removed, shows the last.
  const page = shownFiles?.files
  useEffect(() => {
    if (!page || page.files.length > 0 || page.page <= 1 || page.total === 0) return
    goFiles({ query: page.query, page: Math.ceil(page.total / page.pageSize) }, true)
  }, [page])
  const overview = overviewState(context)
  // The group's zone sets the range. The API always counts token calls in UTC.
  const viewerTimeZone = useFormat().timeZone
  const shownGroup = current ? group.detail?.group : undefined
  const timeZone = shownGroup ? groupTimeZone(shownGroup, viewerTimeZone) : viewerTimeZone
  // Once the group's name is known, the palette lists it under Recent.
  useEffect(() => {
    if (shownGroup) context.opened?.({ kind: `group`, id: shownGroup.id, name: shownGroup.name })
  }, [shownGroup?.id])
  const now = useMemo(() => new Date(), [groupId])
  const [range, setRange] = useState<DateRangeChoice>(() => ({
    preset: OVERVIEW_DEFAULT_PRESET,
    range: rangeForPreset(OVERVIEW_DEFAULT_PRESET, { now, timeZone }),
  }))
  // A preset is counted again once the group's zone is known; a custom range keeps its days.
  useEffect(() => {
    setRange((shown) =>
      shown.preset === `custom` ? shown : {
        preset: shown.preset,
        range: rangeForPreset(shown.preset, { now, timeZone }),
      }
    )
  }, [timeZone])
  useEffect(() => {
    if (groupId !== null && notes !== null) {
      overview.open({ groupId, range: range.range, timeZone }, widgets)
    }
  }, [groupId, range.range.from, range.range.to, timeZone, notes])
  const loads = overview.loads.value
  const onTab = (next: string) =>
    context.navigate(next === `members` ? path : `${path}?tab=${encodeURIComponent(next)}`, {
      replace: true,
    })
  // The palette's "This page": one command per tab the page shows.
  usePageCommands(
    adminGroupPageCommands(
      t,
      {
        shown: current && group.detail !== null,
        attachments: attachments !== false,
        files: filesOn !== false,
      },
      onTab,
    ),
  )
  return (
    <AdminGroupScreen
      detail={current ? group.detail : null}
      error={groupId === null ? t.t(`AdminGroup.notFound`) : current ? group.error : null}
      operator={operatorOf(context.operator)}
      files={shownFiles?.files ?? null}
      filesError={shownFiles?.error ?? null}
      filesRefused={demoAdmin === true || (shownFiles?.refused ?? false)}
      fileFilter={fileFilter}
      onFileFilter={(next) => goFiles(next)}
      onRetryFiles={() => {
        if (groupId !== null) state.loadFiles(groupId, fileFilter)
      }}
      onDownloadFile={(file) => {
        if (groupId !== null) state.downloadFile(groupId, file)
      }}
      fileNotice={shownFiles?.notice ?? null}
      tab={tab}
      onTab={onTab}
      dialog={dialog.dialog}
      onOpenDialog={state.openDialog}
      onCloseDialog={state.closeDialog}
      actionError={dialog.error}
      pending={dialog.pending}
      onAction={(action) => state.act(action)}
      overview={current && group.detail && (
        <AdminGroupOverview
          groupName={group.detail.group.name}
          range={range}
          timeZone={timeZone}
          viewerTimeZone={viewerTimeZone}
          now={now}
          onRangeChange={setRange}
          widgets={widgets.map((widget) => ({
            id: widget.id,
            titleKey: widget.titleKey,
            size: widget.size,
            operatorView: widget.operatorView,
            load: loads[widget.id] ?? { status: `loading` },
          }))}
          views={ADMIN_OVERVIEW_VIEWS}
          onRetry={overview.retry}
        />
      )}
      notes={notes !== false}
      attachments={attachments !== false}
      filesOn={filesOn !== false}
      gift={billingOn && gift.groupId === groupId ? gift.gift : undefined}
      billingOn={billingOn}
      demoAdmin={demoAdmin}
      navigate={context.navigate}
    />
  )
}

/** Every group, and one group's page with its members, invitations, files and activity. */
export const groupsModule: AdminModule = {
  id: `groups`,
  nav: { name: `AdminNav.groups`, href: ADMIN_GROUP_PATHS.list, Icon: IconFolder },
  routes: [
    { path: ADMIN_GROUP_PATHS.list, View: GroupsView },
    { path: `/groups/:id`, View: GroupView },
  ],
}
