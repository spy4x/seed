import type { JSX } from "preact"
import { useEffect, useMemo } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import { IconKey } from "@spy4x/preact-icons"
import { Stack } from "@spy4x/preact-ui/layout"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import {
  type AdminApiTokenFilter,
  adminApiTokenFilterQuery,
  parseAdminApiTokenFilter,
  parseAdminPage,
} from "@domain/api-tokens"
import {
  ADMIN_API_TOKENS_PATH,
  ADMIN_APP_CREDENTIALS_PATH,
  ADMIN_BLOG_UPLOAD_TOKENS_PATH,
  ADMIN_OPERATOR_TOKENS_PATH,
  AdminApiTokensScreen,
} from "@ui/admin/api-tokens-screen.tsx"
import { AdminAppCredentialsScreen } from "@ui/admin/app-credentials.tsx"
import {
  ADMIN_OPERATOR_TOKEN_NEW_PATH,
  AdminOperatorTokenNewScreen,
  AdminOperatorTokensScreen,
  operatorTokenRoles,
} from "@ui/admin/operator-tokens.tsx"
import {
  ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH,
  AdminBlogUploadTokenNewScreen,
  AdminBlogUploadTokensScreen,
} from "@ui/admin/blog-upload-tokens.tsx"
import type {
  AdminTokenConfirmState,
  AdminTokenListScreenProps,
  AdminTokenRow,
} from "@ui/admin/token-screen.tsx"
import { AdminPersonWeeklyDigest } from "@ui/admin/person-weekly-digest.tsx"
import { useAdminText } from "@ui/shell/i18n.ts"
import {
  AdminPersonDevicesPanel,
  AdminPersonNotificationsPanel,
  AdminPersonTokensPanel,
} from "@ui/admin/api-tokens-tabs.tsx"
import type { AdminContext, AdminModule } from "../types.ts"
import { type ApiTokensState, createApiTokensState } from "./state.ts"
import { createUploadTokensState, type UploadTokensState } from "./upload-tokens-state.ts"
import {
  type AdminAppCredentialsState,
  createAdminAppCredentialsState,
} from "./app-credentials-state.ts"
import { createOperatorTokensState, type OperatorTokensState } from "./operator-tokens-state.ts"

/** One state per signed-in session: a new session starts with nothing read. */
const states = new WeakMap<AdminContext, ApiTokensState>()

function apiTokensState(context: AdminContext): ApiTokensState {
  let state = states.get(context)
  if (!state) {
    state = createApiTokensState(context.request, context.toasts)
    states.set(context, state)
  }
  return state
}

/** The confirm dialog's props, wired to the state; the same for the page and every tab. */
function confirmProps(context: AdminContext, state: ApiTokensState) {
  return {
    operatorId: context.operator.id,
    confirm: state.confirm.value,
    onAsk: state.ask,
    onCloseConfirm: state.closeConfirm,
    onConfirm: () => state.confirmAction(),
  }
}

/** The page. Its state filter and page live in the address, so back and forward step through. */
function ApiTokensView({ context }: { context: AdminContext }): JSX.Element {
  const state = apiTokensState(context)
  const search = useSearch()
  const filter = useMemo(() => parseAdminApiTokenFilter(new URLSearchParams(search)), [search])
  useEffect(() => {
    state.loadList(filter)
  }, [filter])
  useEffect(() => () => state.closeConfirm(), [])
  const list = state.list.value
  const go = (next: AdminApiTokenFilter) => {
    const query = adminApiTokenFilterQuery(next)
    context.navigate(query ? `${ADMIN_API_TOKENS_PATH}?${query}` : ADMIN_API_TOKENS_PATH)
  }
  return (
    <AdminApiTokensScreen
      filter={filter}
      list={list.list}
      pending={list.pending}
      error={list.error}
      onFilter={go}
      onPage={(page) => go({ ...filter, page })}
      navigate={context.navigate}
      {...confirmProps(context, state)}
    />
  )
}

function TokensTab({ context, userId }: { context: AdminContext; userId: number }): JSX.Element {
  const state = apiTokensState(context)
  useEffect(() => {
    state.loadTokens(userId)
    return () => state.closeConfirm()
  }, [userId])
  const panel = state.tokens.value
  const current = panel.userId === userId
  return (
    <AdminPersonTokensPanel
      data={current ? panel.data : null}
      error={current ? panel.error : null}
      userId={userId}
      {...confirmProps(context, state)}
    />
  )
}

function DevicesTab({ context, userId }: { context: AdminContext; userId: number }): JSX.Element {
  const state = apiTokensState(context)
  useEffect(() => {
    state.loadDevices(userId)
    return () => state.closeConfirm()
  }, [userId])
  const panel = state.devices.value
  const current = panel.userId === userId
  return (
    <AdminPersonDevicesPanel
      data={current ? panel.data : null}
      error={current ? panel.error : null}
      userId={userId}
      {...confirmProps(context, state)}
    />
  )
}

function NotificationsTab(
  { context, userId }: { context: AdminContext; userId: number },
): JSX.Element {
  const state = apiTokensState(context)
  useEffect(() => {
    state.loadNotifications(userId)
    state.loadWeeklyDigest(userId)
  }, [userId])
  const panel = state.notifications.value
  const current = panel.userId === userId
  const digest = state.digest.value
  const digestCurrent = digest.userId === userId
  return (
    <Stack>
      <AdminPersonWeeklyDigest
        data={digestCurrent ? digest.data : null}
        error={digestCurrent ? digest.error : null}
        pending={state.digestAction.value.pending}
        actionError={state.digestAction.value.error}
        onTurnOff={() => state.turnOffWeeklyDigest(userId)}
      />
      <AdminPersonNotificationsPanel
        data={current ? panel.data : null}
        error={current ? panel.error : null}
      />
    </Stack>
  )
}

function contextState<T extends object>(
  cache: WeakMap<AdminContext, T>,
  create: (context: AdminContext) => T,
  context: AdminContext,
): T {
  let state = cache.get(context)
  if (!state) {
    state = create(context)
    cache.set(context, state)
  }
  return state
}

interface TokenListState<T extends AdminTokenRow> {
  list: { value: { tokens: T[] | null; pending: boolean; error: string | null } }
  demo: { value: boolean | null }
  confirm: { value: AdminTokenConfirmState<T> }
  load: () => Promise<void>
  readDemo: () => Promise<void>
  ask: (target: T) => void
  closeConfirm: () => void
  confirmRevoke: () => Promise<void>
}

interface TokenNewState {
  values: { value: { name: string; password: string } }
  created: { value: { secret: string } | null }
  startCreate: () => void
  dismissSecret: () => void
}

/** Shared loader for the blog upload and operator token lists; manage actions hide in demo. */
function TokenListView<T extends AdminTokenRow>(
  { context, state, Screen }: {
    context: AdminContext
    state: TokenListState<T>
    Screen: (props: AdminTokenListScreenProps<T>) => JSX.Element
  },
): JSX.Element {
  useEffect(() => {
    void state.load()
    void state.readDemo()
    return () => state.closeConfirm()
  }, [])
  const list = state.list.value
  return (
    <Screen
      tokens={list.tokens}
      pending={list.pending}
      error={list.error}
      operatorId={context.operator.id}
      canManage={state.demo.value === false}
      confirm={state.confirm.value}
      onAsk={state.ask}
      onCloseConfirm={state.closeConfirm}
      onConfirm={() => void state.confirmRevoke()}
      onRetry={() => void state.load()}
      navigate={context.navigate}
    />
  )
}

/**
 * Shared create-page wrapper for the blog upload and operator tokens: the secret lives in state
 * only until Done or unmount, and leaving with filled fields or a visible secret asks first.
 */
function TokenNewView(
  { context, state, listPath, renderScreen }: {
    context: AdminContext
    state: TokenNewState
    listPath: string
    renderScreen: (shared: { secret: string | null; onDone: () => void }) => JSX.Element
  },
): JSX.Element {
  const t = useAdminText()
  const [, go] = useLocation()
  useEffect(() => {
    state.startCreate()
    return () => state.dismissSecret()
  }, [])
  const values = state.values.value
  const created = state.created.value
  const filledIn = values.name.trim() !== `` || values.password !== ``
  return (
    <>
      {renderScreen({
        secret: created?.secret ?? null,
        onDone: () => {
          state.dismissSecret()
          go(listPath)
        },
      })}
      <UnsavedGuard
        when={created !== null || filledIn}
        owns={(url) => url.origin === globalThis.location?.origin}
        navigate={go}
        leaveGuard={context.leaveGuard}
        labels={created
          ? {
            title: t.t(`AdminBlogUploadTokens.leaveTitle`),
            message: t.t(`AdminBlogUploadTokens.leaveMessage`),
            leave: t.t(`AdminApp.leave`),
            stay: t.t(`AdminBlogUploadTokens.stay`),
          }
          : {
            title: t.t(`AdminApp.leaveTitle`),
            message: t.t(`AdminBlogUploadTokens.discardMessage`),
            leave: t.t(`AdminApp.leave`),
            stay: t.t(`AdminApp.keepEditing`),
          }}
        onDiscard={() => state.dismissSecret()}
      />
    </>
  )
}

/** One upload-token state per signed-in session, like the API tokens' own. */
const uploadStates = new WeakMap<AdminContext, UploadTokensState>()
const uploadTokensState = (context: AdminContext) =>
  contextState(
    uploadStates,
    (ctx) => createUploadTokensState(ctx.request, ctx.toasts),
    context,
  )

/** The blog upload tokens list; New token and Revoke show once the app knows it is no demo. */
function UploadTokensView({ context }: { context: AdminContext }): JSX.Element {
  return (
    <TokenListView
      context={context}
      state={uploadTokensState(context)}
      Screen={AdminBlogUploadTokensScreen}
    />
  )
}

/** The blog upload token create page, guarded until Done or unmount. */
function UploadTokenNewView({ context }: { context: AdminContext }): JSX.Element {
  const state = uploadTokensState(context)
  return (
    <TokenNewView
      context={context}
      state={state}
      listPath={ADMIN_BLOG_UPLOAD_TOKENS_PATH}
      renderScreen={({ secret, onDone }) => (
        <AdminBlogUploadTokenNewScreen
          values={state.values.value}
          onValueChange={state.setValue}
          errors={state.errors.value}
          pending={state.creating.value}
          secret={secret}
          onCreate={() => void state.create()}
          onDone={onDone}
          navigate={context.navigate}
        />
      )}
    />
  )
}

/** One operator-token state per signed-in session, like the upload tokens' own. */
const operatorStates = new WeakMap<AdminContext, OperatorTokensState>()
const operatorTokensState = (context: AdminContext) =>
  contextState(
    operatorStates,
    (ctx) => createOperatorTokensState(ctx.request, ctx.toasts),
    context,
  )

/** The operator tokens list; New token and Revoke show once the app knows it is no demo. */
function OperatorTokensView({ context }: { context: AdminContext }): JSX.Element {
  return (
    <TokenListView
      context={context}
      state={operatorTokensState(context)}
      Screen={AdminOperatorTokensScreen}
    />
  )
}

/** The operator token create page; role choices stop at the operator's own role. */
function OperatorTokenNewView({ context }: { context: AdminContext }): JSX.Element {
  const state = operatorTokensState(context)
  return (
    <TokenNewView
      context={context}
      state={state}
      listPath={ADMIN_OPERATOR_TOKENS_PATH}
      renderScreen={({ secret, onDone }) => (
        <AdminOperatorTokenNewScreen
          values={state.values.value}
          roles={operatorTokenRoles(context.operator.role)}
          onValueChange={state.setValue}
          errors={state.errors.value}
          pending={state.creating.value}
          secret={secret}
          onCreate={() => void state.create()}
          onDone={onDone}
          navigate={context.navigate}
        />
      )}
    />
  )
}

/** One app-credentials state per signed-in session, like the API tokens' own. */
const appStates = new WeakMap<AdminContext, AdminAppCredentialsState>()

function appCredentialsState(context: AdminContext): AdminAppCredentialsState {
  let state = appStates.get(context)
  if (!state) {
    state = createAdminAppCredentialsState(context.request, context.toasts)
    appStates.set(context, state)
  }
  return state
}

/** The app credentials page. Its page number lives in the address, as the tokens page's does. */
function AppCredentialsView({ context }: { context: AdminContext }): JSX.Element {
  const state = appCredentialsState(context)
  const page = parseAdminPage(new URLSearchParams(useSearch()))
  const { list, lastPage, pending, error } = state.list.value
  const address = (page: number) =>
    page > 1 ? `${ADMIN_APP_CREDENTIALS_PATH}?page=${page}` : ADMIN_APP_CREDENTIALS_PATH
  useEffect(() => {
    void state.load(page)
  }, [page])
  useEffect(() => () => state.closeConfirm(), [])
  useEffect(() => {
    if (lastPage !== null) context.navigate(address(lastPage), { replace: true })
  }, [lastPage])
  return (
    <AdminAppCredentialsScreen
      list={list}
      pending={pending}
      error={error}
      operatorId={context.operator.id}
      onPage={(page) => context.navigate(address(page))}
      confirm={state.confirm.value}
      onAsk={state.ask}
      onCloseConfirm={state.closeConfirm}
      onConfirm={() => void state.confirmDelete()}
      navigate={context.navigate}
    />
  )
}

/** API tokens across people, and a person's tokens, push devices and notifications. */
export const apiTokensModule: AdminModule = {
  id: `api-tokens`,
  nav: { name: `AdminNav.apiTokens`, href: ADMIN_API_TOKENS_PATH, Icon: IconKey },
  routes: [
    { path: ADMIN_API_TOKENS_PATH, View: ApiTokensView },
    {
      path: ADMIN_APP_CREDENTIALS_PATH,
      title: `AdminAppCredentials.title`,
      View: AppCredentialsView,
    },
    {
      path: ADMIN_BLOG_UPLOAD_TOKENS_PATH,
      title: `AdminBlogUploadTokens.title`,
      View: UploadTokensView,
    },
    {
      path: ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH,
      title: `AdminBlogUploadTokens.newTitle`,
      View: UploadTokenNewView,
    },
    {
      path: ADMIN_OPERATOR_TOKENS_PATH,
      title: `AdminOperatorTokens.title`,
      View: OperatorTokensView,
    },
    {
      path: ADMIN_OPERATOR_TOKEN_NEW_PATH,
      title: `AdminOperatorTokens.newTitle`,
      View: OperatorTokenNewView,
    },
  ],
  personTabs: [
    {
      id: `api-tokens`,
      label: `AdminPersonTab.apiTokens`,
      render: ({ context, userId }) => <TokensTab context={context} userId={userId} />,
    },
    {
      id: `devices`,
      label: `AdminPersonTab.devices`,
      render: ({ context, userId }) => <DevicesTab context={context} userId={userId} />,
    },
    {
      id: `notifications`,
      label: `AdminPersonTab.notifications`,
      render: ({ context, userId }) => <NotificationsTab context={context} userId={userId} />,
    },
  ],
}
