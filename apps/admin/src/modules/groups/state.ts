import { batch, signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import { downloadResponseAsFile } from "@spy4x/platform/browser/download"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_GROUP_FILE_REQUEST_PARAM,
  type AdminGroupDetail,
  type AdminGroupFile,
  type AdminGroupFileFilter,
  adminGroupFileFilterQuery,
  adminGroupFilePath,
  type AdminGroupFiles,
  type AdminGroupFilter,
  adminGroupFilterQuery,
  type AdminGroupListResponse,
} from "@domain/groups"
import { readApiError } from "@domain/errors"
import type { AdminBillingGift } from "@domain/billing"
import type { AdminGroupAction, AdminGroupDialog } from "@ui/admin/groups-detail.tsx"
import type { AdminGroupGiftAction } from "@ui/admin/group-gift.tsx"
import type { AdminReferralDecision } from "@ui/admin/referrals.tsx"
import { billingPlanName } from "@ui/admin/billing-list.tsx"
import { adminGroupPersonName } from "@ui/admin/groups-list.tsx"
import { adminFailure, type AdminFetch, post, refusalText } from "../../state.ts"
import { adminText } from "../../i18n.ts"
import { referralActionDone, sendReferralAction } from "../referral-action.ts"
import { isolate } from "@spy4x/preact-ui/bdi"

export interface GroupsListState {
  /** The filter of the page the list shows, or is loading. */
  filter: AdminGroupFilter | null
  list: AdminGroupListResponse | null
  pending: boolean
  error: string | null
}

export interface GroupsGroupState {
  groupId: string | null
  detail: AdminGroupDetail | null
  error: string | null
}

export interface GroupsFilesState {
  groupId: string | null
  /** The search and page shown, or being read. */
  filter: AdminGroupFileFilter | null
  files: AdminGroupFiles | null
  error: string | null
  /** Whether `error` is the public demo's refusal, which a retry cannot change. */
  refused: boolean
  /** Why opening or downloading a file failed, or `null`. */
  notice: string | null
}

/**
 * What a download needs from the platform: a raw `fetch`, the file save and the id that names one
 * download. Tests pass fakes.
 */
export interface GroupsFilePorts {
  fetch: (path: string, init: RequestInit) => Promise<Response>
  save: (response: Response, filename: string) => Promise<void>
  newId: () => string
}

const browserFiles: GroupsFilePorts = {
  fetch: (path, init) => fetch(path, init),
  save: (response, filename) => downloadResponseAsFile(response, filename),
  newId: uuidV7,
}

/** The notice when the file to download is gone: the same words as the API's 404 on a removal. */
const FILE_GONE = `AdminGroup.fileGone`

const NO_FILES: GroupsFilesState = {
  groupId: null,
  filter: null,
  files: null,
  error: null,
  refused: false,
  notice: null,
}

export interface GroupsDialogState {
  dialog: AdminGroupDialog | null
  /** Why the API refused the action, or `null`. */
  error: string | null
  pending: boolean
}

const NO_DIALOG: GroupsDialogState = { dialog: null, error: null, pending: false }

export interface GroupsGiftState {
  groupId: string | null
  /**
   * The group's active gift, `null` for none, or `undefined` while it is unknown: loading, billing
   * off (the API answers 404) or a failed read. Unknown, the page offers no gift action.
   */
  gift: AdminBillingGift | null | undefined
}

/** An action on the group's own routes, as opposed to those billing's routes take. */
type GroupAction = Exclude<AdminGroupAction, AdminGroupGiftAction | AdminReferralDecision>

function isGift(action: AdminGroupAction): action is AdminGroupGiftAction {
  return action.kind === `gift` || action.kind === `endGift`
}

/** A gift action's path under `/api/admin/billing/:id/` and its body, with the dialog's key. */
function giftRequest(
  action: AdminGroupGiftAction,
  idempotencyKey: string,
): { path: string; body: unknown } {
  if (action.kind === `endGift`) {
    return {
      path: `end-gift`,
      body: { idempotencyKey, ...(action.note ? { note: action.note } : {}) },
    }
  }
  const { planId, reason, endsAt } = action
  return { path: `gift`, body: { idempotencyKey, planId, reason, ...(endsAt ? { endsAt } : {}) } }
}

/** The request of each action: its path under `/api/admin/groups/:id/` and its body. */
function actionRequest(action: GroupAction): { path: string; body?: unknown } {
  switch (action.kind) {
    case `remove`:
      return { path: `members/${action.userId}/remove` }
    case `revoke`:
      return { path: `invitations/${encodeURIComponent(action.invitationId)}/revoke` }
    case `transfer`:
      return { path: `transfer`, body: { userId: action.userId } }
    case `removeFile`:
      return { path: `files/${encodeURIComponent(action.fileId)}/remove` }
  }
}

/** What the toast says after an action went through, naming whom it touched. */
function actionDone(action: GroupAction, detail: AdminGroupDetail | null): string {
  const t = adminText()
  const group = detail?.group.name ?? t.t(`AdminGroup.theGroup`)
  const member = (userId: number) => {
    const found = detail?.members.find((row) => row.id === userId)
    return found ? adminGroupPersonName(t, found) : t.t(`AdminGroup.theMember`)
  }
  switch (action.kind) {
    case `remove`:
      return t.t(`AdminGroup.doneRemove`, {
        member: isolate(member(action.userId)),
        group: isolate(group),
      })
    case `revoke`:
      return t.t(`AdminGroup.doneRevoke`, { group: isolate(group) })
    case `transfer`:
      return t.t(`AdminGroup.doneTransfer`, {
        member: isolate(member(action.userId)),
        group: isolate(group),
      })
    case `removeFile`:
      return t.t(`AdminGroup.doneRemoveFile`, { group: isolate(group) })
  }
}

/**
 * The groups module's state: the list, the open group and the action dialog. Every JSON call goes
 * through the app's `request`, which signs the app out on a 401. A download reads bytes, not JSON,
 * so it calls `fetch` itself and calls `signedOut` on a 401 the same way.
 */
export function createGroupsState(
  request: AdminFetch,
  toasts: ToastStore,
  signedOut: () => void,
  ports: GroupsFilePorts = browserFiles,
) {
  const list = signal<GroupsListState>({ filter: null, list: null, pending: false, error: null })
  const group = signal<GroupsGroupState>({ groupId: null, detail: null, error: null })
  const files = signal<GroupsFilesState>(NO_FILES)
  const dialog = signal<GroupsDialogState>(NO_DIALOG)
  const gift = signal<GroupsGiftState>({ groupId: null, gift: undefined })
  /** The open dialog's idempotency key: every try from one dialog sends the same, so it acts once. */
  let dialogKey = ``

  /**
   * Sends a confirmed gift action to billing's routes with the dialog's key. On success the dialog
   * closes, a toast says what happened, and the page shows the gift the API answered.
   */
  async function actGift(groupId: string, action: AdminGroupGiftAction): Promise<void> {
    const open = dialog.value.dialog!
    const sent = { dialog: open, error: null, pending: true }
    dialog.value = sent
    const { path, body } = giftRequest(action, dialogKey)
    const result = await request<{ gift: AdminBillingGift | null }>(
      `/api/admin/billing/${encodeURIComponent(groupId)}/${path}`,
      post(body),
    )
    if (dialog.value !== sent || group.value.groupId !== groupId) return
    if (!result.ok) {
      dialog.value = { dialog: open, error: result.error.message, pending: false }
      return
    }
    const t = adminText()
    const name = isolate(group.value.detail?.group.name ?? t.t(`AdminGroup.theGroup`))
    batch(() => {
      dialog.value = NO_DIALOG
      if (gift.value.groupId === groupId) gift.value = { groupId, gift: result.data.gift }
    })
    toasts.success({
      body: action.kind === `gift`
        ? t.t(`AdminGroup.doneGift`, { group: name, plan: billingPlanName(t, action.planId) })
        : t.t(`AdminGroup.doneEndGift`, { group: name }),
      dataE2E: `admin-group-toast`,
    })
    // A group read during the gift includes its plan. Read the underlying plan again.
    if (action.kind === `endGift`) await loadGroup(groupId)
  }

  /**
   * Refuses or revokes a referral with the dialog's key, then shows the referrals the API answered.
   * An answer that comes after the page moved on changes neither that page nor its dialog.
   */
  async function actReferral(groupId: string, decision: AdminReferralDecision): Promise<void> {
    const sent = { ...dialog.value, error: null, pending: true }
    dialog.value = sent
    const result = await sendReferralAction(request, groupId, decision, dialogKey)
    if (!result.ok) {
      if (dialog.value === sent) {
        dialog.value = { ...sent, error: result.error.message, pending: false }
      }
      return
    }
    batch(() => {
      if (dialog.value === sent) dialog.value = NO_DIALOG
      const { detail } = group.value
      if (group.value.groupId === groupId && detail) {
        group.value = {
          ...group.value,
          detail: { ...detail, referrals: result.data.referrals },
        }
      }
    })
    toasts.success({ body: referralActionDone(decision), dataE2E: `admin-group-toast` })
  }

  /** The group's files path with the search and page: `…/files?q=receipt&page=2`. */
  function filesPath(groupId: string, filter: AdminGroupFileFilter, suffix = ``): string {
    const query = adminGroupFileFilterQuery(filter)
    return `/api/admin/groups/${encodeURIComponent(groupId)}/files${suffix}${
      query ? `?${query}` : ``
    }`
  }

  /**
   * One page of the group's files. The rows give way to the loading state until it comes; an
   * answer for a group or a search the page has left is dropped.
   */
  async function loadFiles(groupId: string, filter: AdminGroupFileFilter): Promise<void> {
    files.value = { ...NO_FILES, groupId, filter }
    const result = await request<AdminGroupFiles>(filesPath(groupId, filter))
    if (files.value.groupId !== groupId || files.value.filter !== filter) return
    files.value = result.ok ? { ...files.value, files: result.data, error: null } : {
      ...files.value,
      files: null,
      error: result.error.message,
      refused: result.error.reason === `DEMO_REFUSED`,
    }
  }

  async function loadGroup(groupId: string): Promise<void> {
    if (group.value.groupId !== groupId) {
      group.value = { groupId, detail: null, error: null }
    }
    const result = await request<AdminGroupDetail>(
      `/api/admin/groups/${encodeURIComponent(groupId)}`,
    )
    if (group.value.groupId !== groupId) return
    group.value = result.ok
      ? { groupId, detail: result.data, error: null }
      : { groupId, detail: null, error: result.error.message }
  }

  return {
    list,
    group,
    files,
    dialog,
    gift,

    /** Reads the group's gift; an answer for a group the page has left is dropped. */
    async loadGift(groupId: string): Promise<void> {
      const loading = { groupId, gift: undefined }
      gift.value = loading
      const result = await request<{ gift: AdminBillingGift | null }>(
        `/api/admin/billing/${encodeURIComponent(groupId)}/gift`,
      )
      if (gift.value !== loading) return
      gift.value = { groupId, gift: result.ok ? result.data.gift : undefined }
    },

    async loadList(filter: AdminGroupFilter): Promise<void> {
      list.value = { ...list.value, filter, pending: true, error: null }
      const query = adminGroupFilterQuery(filter)
      const result = await request<AdminGroupListResponse>(
        `/api/admin/groups${query ? `?${query}` : ``}`,
      )
      // An answer for a filter the page has left is dropped.
      if (list.value.filter !== filter) return
      list.value = result.ok
        ? { filter, list: result.data, pending: false, error: null }
        : { ...list.value, pending: false, error: result.error.message }
    },

    loadGroup,
    loadFiles,

    /**
     * Saves one file to the device: the bytes come through the admin API, which writes the audit
     * row. The address names this download with a fresh id, so the API writes one row however
     * often the browser fetches that address (Chromium fetches it twice). A file someone removed
     * shows a notice above the list and the list is read again; the admin app never navigates to
     * an error page.
     */
    async downloadFile(groupId: string, file: AdminGroupFile): Promise<void> {
      files.value = { ...files.value, notice: null }
      let notice: string
      try {
        const path = `${adminGroupFilePath(groupId, file.id, `download`)}?${new URLSearchParams({
          [ADMIN_GROUP_FILE_REQUEST_PARAM]: ports.newId(),
        })}`
        const response = await ports.fetch(path, { credentials: `same-origin` })
        if (response.ok) {
          await ports.save(response, file.name)
          return
        }
        if (response.status === 401) return signedOut()
        notice = response.status === 404
          ? adminText().t(FILE_GONE)
          : refusalText(readApiError(await response.json().catch(() => null)))
        if (response.status === 404 && files.value.groupId === groupId && files.value.filter) {
          await loadFiles(groupId, files.value.filter)
        }
      } catch {
        notice = adminFailure()
      }
      if (files.value.groupId === groupId) files.value = { ...files.value, notice }
    },

    /** Opens a dialog with a fresh idempotency key, which every try from it sends. */
    openDialog(next: AdminGroupDialog): void {
      dialogKey = ports.newId()
      dialog.value = { dialog: next, error: null, pending: false }
    },

    closeDialog(): void {
      if (dialog.value.pending) return
      dialog.value = NO_DIALOG
    },

    /**
     * Closes the dialog even while its action is on its way: the page moved to another group. The
     * late answer finds its dialog gone and writes no error there.
     */
    leaveDialog(): void {
      dialog.value = NO_DIALOG
    },

    /**
     * Sends the confirmed action. It asks for no password: the API records the operator in the
     * group's activity. On success the dialog closes, a toast says what happened, and the page
     * shows the group as the API answered it. A file's removal answers the same page of files, in
     * the same render that closes the dialog, so the list moves focus to the next row; then the
     * page reads the group again for its counts.
     */
    async act(action: AdminGroupAction): Promise<void> {
      const { dialog: open, pending } = dialog.value
      const { groupId, detail } = group.value
      if (!open || pending || groupId === null) return
      if (isGift(action)) return actGift(groupId, action)
      if (action.kind === `referral`) return actReferral(groupId, action)
      const sent = { dialog: open, error: null, pending: true }
      dialog.value = sent
      const { path, body } = actionRequest(action)
      // A file's removal answers the page of files it was made from.
      const filter = files.value.groupId === groupId ? files.value.filter : null
      const query = action.kind === `removeFile` && filter ? adminGroupFileFilterQuery(filter) : ``
      const result = await request<{ group: AdminGroupDetail } | AdminGroupFiles>(
        `/api/admin/groups/${encodeURIComponent(groupId)}/${path}${query ? `?${query}` : ``}`,
        post(body),
      )
      if (!result.ok) {
        // The dialog is gone when the page left the group: the error has no place to show.
        if (dialog.value === sent) {
          dialog.value = { dialog: open, error: result.error.message, pending: false }
        }
        return
      }
      const answer = result.data
      batch(() => {
        if (dialog.value === sent) dialog.value = NO_DIALOG
        if (
          action.kind === `removeFile` && files.value.groupId === groupId && answer &&
          `usage` in answer
        ) {
          files.value = { ...files.value, files: answer, error: null, notice: null }
        }
      })
      toasts.success({ body: actionDone(action, detail), dataE2E: `admin-group-toast` })
      if (action.kind === `removeFile`) {
        if (group.value.groupId === groupId) await loadGroup(groupId)
        return
      }
      if (group.value.groupId === groupId && result.data && `group` in result.data) {
        group.value = { groupId, detail: result.data.group, error: null }
      }
    },
  }
}

export type GroupsState = ReturnType<typeof createGroupsState>
