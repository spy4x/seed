import { signal, useSignal } from "@preact/signals"
import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import {
  type GroupDialog,
  GroupEditorScreen,
  groupMenuActions,
  GroupTab,
  groupTabOf,
} from "@ui/groups/group-editor-screen.tsx"
import { memberLabel } from "@ui/groups/group-members.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { PendingInvitations } from "@ui/groups/group-invitations.tsx"
import { GroupTransferForm } from "@ui/groups/group-transfer.tsx"
import { providerProofOf } from "@ui/auth/provider-proof.tsx"
import { canManageInvitations, type GroupExportFormat, GroupRole } from "@domain/groups"
import { entitlementsOf, type Plan, PLANS } from "@domain/billing"
import type { GroupRow } from "@ui/groups/groups-screen.tsx"
import { moveTargetsOf } from "@ui/notes/notes-screen.tsx"
import { GROUP_PATHS, SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { membersStore } from "../state/members.ts"
import { selectionStore } from "../state/selection.ts"
import { billingStore } from "../state/billing.ts"
import { invitationsStore } from "../state/invitations.ts"
import { createSignInMethodsStore } from "../state/sign-in-methods.ts"
import { isProviderProofFresh, withPasskeyProof } from "./provider-proof-fresh.ts"
import { groupExportStore } from "../state/group-files.ts"
import { GroupBillingView } from "./BillingViews.tsx"
import { GroupActivityView } from "./GroupActivityView.tsx"
import { toasts } from "../state/toasts.ts"
import { isSpaPath } from "./spa-paths.ts"
import { sellingOn } from "../native-app.ts"
import { currentLayer } from "../modules.ts"
import { languages } from "../i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import { afterPalette } from "./palette-attach.ts"
import { type GroupPageActions, readyActions } from "./shortcuts.ts"

const network = createOnlineStatus()

/**
 * What the open group page lets the command palette do: the menu's Export, Transfer ownership,
 * Leave and Delete that the person can pick now; `null` while no group's page is open.
 */
export const groupEditorPageActions = signal<GroupPageActions | null>(null)

/** Whether the app has no network while a device copy is on: the editor says writing waits. */
function offlineNow(): boolean {
  return !network.online.value && currentLayer() !== null
}

/**
 * Hands the open group over. When it worked, the groups are read again: this person is an admin
 * now, and the groups list holds their role. Resolves to whether the transfer worked.
 */
export async function transferAndRefresh(
  team: Pick<typeof membersStore, "transfer">,
  groups: Pick<typeof groupsStore, "refreshFromUser">,
): Promise<boolean> {
  const moved = await team.transfer()
  if (moved) await groups.refreshFromUser()
  return moved
}

/**
 * Creates the group from the new group's form. When it worked, the address turns into the group's
 * page in place of `/groups/new`, so Back does not reopen an emptied form; the group becomes the
 * current one; and a toast says so. Resolves to whether the group was created.
 */
export async function createAndOpen(
  groups: Pick<typeof groupsStore, "create">,
  selection: Pick<typeof selectionStore, "select">,
  navigate: (to: string, options: { replace: boolean }) => void,
  notices: Pick<typeof toasts, "success">,
  t: Translator<string>,
): Promise<boolean> {
  const group = await groups.create()
  if (!group) return false
  // The group is in the list before the address changes, so its page draws at once.
  navigate(GROUP_PATHS.settings(group.id), { replace: true })
  void selection.select(group.id)
  notices.success({
    title: t.t(`GroupEditor.created`),
    body: t.t(`GroupEditor.createdBody`, { name: isolate(group.name) }),
    dataE2E: "group-created",
  })
  return true
}

/**
 * Saves what the person changed in a group's editor and, when it worked, says so in a toast: the
 * toasts are a polite live region, so a screen reader hears it. Resolves to whether it saved.
 */
export async function saveAndAnnounce(
  groups: Pick<typeof groupsStore, "save" | "groups">,
  groupId: string,
  notices: Pick<typeof toasts, "success">,
  t: Translator<string>,
): Promise<boolean> {
  if (!await groups.save(groupId)) return false
  const saved = groups.groups.value.find((candidate) => candidate.id === groupId)
  notices.success({
    title: t.t(`GroupEditor.saved`),
    body: saved
      ? t.t(`GroupEditor.savedBody`, { name: isolate(saved.name) })
      : t.t(`GroupEditor.savedBodyUnnamed`),
    dataE2E: "group-saved",
  })
  return true
}

/** The open group's plan, or `null` while billing is missing or belongs to another group. */
function billingOf(groupId: string) {
  const current = billingStore.current.value
  return current?.groupId === groupId ? current.billing : null
}

/**
 * The transfer dialog reads members and billing for this group. An account with no password
 * confirms with a sign-in a moment ago, read from its sign-in methods; until they are read the
 * password field shows, and the API decides.
 */
export function GroupTransfer(
  { groupId, group, onClose }: { groupId: string; group: GroupRow; onClose: () => void },
) {
  const team = membersStore
  const ours = team.groupId.value === groupId
  const [methods] = useState(() => createSignInMethodsStore())
  useEffect(() => void methods.load(), [])
  useEffect(() => void billingStore.load(groupId), [groupId])
  const providerProof = withPasskeyProof(
    providerProofOf(
      methods.methods.value,
      isProviderProofFresh(methods.providerProofUntil.value),
      methods.emailLink.value,
    ),
    methods,
  )
  const transfer = async () => {
    // A refusal may mean the sign-in is no longer recent: the notice then says so.
    if (!await transferAndRefresh(team, groupsStore) && providerProof) void methods.load()
  }
  return (
    <GroupTransferForm
      groupName={group.name}
      hasSubscription={billingOf(groupId)?.subscribed}
      role={group.role}
      members={ours ? team.members.value : null}
      draft={team.transferDraft.value}
      onDraftChange={(next) => (team.transferDraft.value = next)}
      transferring={team.transferring.value}
      error={ours ? team.transferError.value : null}
      onTransfer={() => void transfer()}
      onCancel={onClose}
      providerProof={providerProof}
      proofNext={GROUP_PATHS.settings(groupId)}
    />
  )
}

/**
 * `/groups/:groupId/:tab?`: the group's page on the tab its address names. The old plans page
 * (`/pricing`) opens the Billing tab, and an address with any other last part opens the
 * General tab, both in place of the address they came with. Inside the iOS and Android apps, which sell
 * nothing, the Billing tab and `/pricing` open the General tab too.
 */
export function GroupPage({ groupId, tab }: { groupId: string; tab?: string }) {
  const [, navigate] = useLocation()
  const selling = sellingOn()
  const known = groupTabOf(tab)
  const open = known === GroupTab.BILLING && !selling ? null : known
  useEffect(() => {
    if (open !== null) return
    navigate(
      tab === "pricing" && selling ? GROUP_PATHS.billing(groupId) : GROUP_PATHS.settings(groupId),
      { replace: true },
    )
  }, [open, tab, groupId])
  return open === null ? null : <GroupEditorView key={groupId} groupId={groupId} tab={open} />
}

/**
 * Wires the group editor to the groups store: `/groups/new` (no `groupId`) creates a group,
 * `/groups/:groupId` edits one, and `/groups/:groupId/<tab>` opens another of its tabs. A created group becomes the current one, and the address turns into
 * its page; the route announcer then moves focus to its name. Leaving with unsaved changes asks
 * first. An existing group's page also reads its members and, for the owner and admins, its
 * invitations.
 */
export function GroupEditorView(
  { groupId = null, tab = GroupTab.GENERAL, plans = PLANS }: {
    groupId?: string | null
    tab?: GroupTab
    plans?: readonly Plan[]
  },
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = groupsStore
  useEffect(() => store.openEditor(groupId), [groupId])
  useEffect(() => network.watch(), [])
  return (
    <>
      {groupId === null
        ? <NewGroup />
        : <ExistingGroup groupId={groupId} tab={tab} plans={plans} />}
      <UnsavedGuard
        when={store.unsaved(groupId)}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={{
          title: t.t(`GroupEditor.discardTitle`),
          message: discardMessage(t, groupId),
          leave: t.t(`GroupEditor.discardLeave`),
          stay: t.t(`GroupEditor.discardStay`),
        }}
        onDiscard={() => store.discard()}
      />
    </>
  )
}

/** What the unsaved-changes guard says about the group being left. */
function discardMessage(t: Translator<string>, groupId: string | null): string {
  if (groupId === null) return t.t(`GroupEditor.discardNew`)
  const name = groupsStore.groups.value.find((group) => group.id === groupId)?.name
  return name
    ? t.t(`GroupEditor.discardExisting`, { name: isolate(name) })
    : t.t(`GroupEditor.discardExistingUnnamed`)
}

/** `/groups/new`: the editor with empty fields and "Create group". */
function NewGroup() {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = groupsStore
  useEffect(() => void billingStore.loadTrial(), [])
  return (
    <GroupEditorScreen
      creating
      group={null}
      current={false}
      loading={false}
      value={store.draft(null)}
      onChange={(value) => store.edit(null, value)}
      errors={store.editorErrors.value}
      saving={store.creating.value}
      offline={offlineNow()}
      onSave={() => void createAndOpen(store, selectionStore, navigate, toasts, t)}
      navigate={navigate}
      trial={billingStore.trial.value}
    />
  )
}

/** `/groups/:groupId` and its tabs: the group's details, members, invitations, plan and log. */
function ExistingGroup(
  { groupId, tab, plans = PLANS }: { groupId: string; tab: GroupTab; plans?: readonly Plan[] },
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = groupsStore
  const team = membersStore
  const invites = invitationsStore
  // Closing the page forgets the members, so a later pull does not read them for nobody. It
  // forgets a new invitation's link too: the link is shown once.
  useEffect(() => {
    void team.open(groupId)
    return () => {
      team.reset()
      invites.closeGroup()
    }
  }, [groupId])
  const role = store.groups.value.find((candidate) => candidate.id === groupId)?.role
  // Only the owner and admins may read the invitations; the API refuses everyone else.
  useEffect(() => {
    if (role !== undefined && canManageInvitations(role)) void invites.open(groupId)
  }, [groupId, role])
  const invitesOurs = invites.groupId.value === groupId
  const billingOurs = billingOf(groupId)
  // The header counts members against the plan's cap on every tab; the Billing tab reads its own.
  const sequence = store.groups.value.find((candidate) => candidate.id === groupId)?.changeSequence
  useEffect(() => {
    if (tab !== GroupTab.BILLING) void billingStore.load(groupId)
  }, [groupId, sequence])
  // Until the store has switched to this group, it holds another group's members.
  const ours = team.groupId.value === groupId
  const group = store.groups.value.find((candidate) => candidate.id === groupId) ?? null
  const working = store.working.value
  // An error of another group's page is not this page's.
  const failure = store.actionError.value?.groupId === groupId ? store.actionError.value : null
  const movedAll = store.moved.value?.groupId === groupId ? store.moved.value : null
  const movedTo = movedAll && store.groups.value.find((other) => other.id === movedAll.toGroupId)
  const memberRows = ours ? team.members.value : null
  const owner = memberRows?.find((member) => member.role === GroupRole.OWNER)
  const isLastGroup = store.groups.value.length <= 1
  const hasSubscription = billingOurs?.subscribed ?? false
  const offline = offlineNow()
  const exportJob = groupExportStore.exporting.value
  const exporting = exportJob?.groupId === groupId ? exportJob.format : null
  const failedExport = groupExportStore.failed.value
  // The language is read at the click: the palette keeps this function across a language switch.
  const exportGroup = (format: GroupExportFormat) =>
    void groupExportStore.download(groupId, format, languages.translator.peek().language)
  // The palette offers what the menu lets the person pick now. Both exports run at once, as the
  // menu's do; the others open the menu's dialog through the screen, once the palette has closed.
  const requestDialog = useSignal<GroupDialog | null>(null)
  const ready = group
    ? readyActions(groupMenuActions({
      role: group.role,
      members: memberRows,
      hasTransfer: true,
      hasExport: true,
      isLastGroup,
      hasSubscription,
      offline,
      exporting: exporting !== null,
    }))
    : []
  useEffect(() => {
    groupEditorPageActions.value = Object.fromEntries(ready.map((action) => [
      action,
      action === `export`
        ? () => exportGroup(`json`)
        : action === `exportSpreadsheets`
        ? () => exportGroup(`csv`)
        : () => afterPalette(document, () => requestDialog.value = action),
    ]))
    return () => groupEditorPageActions.value = null
  }, [groupId, ready.join()])
  return (
    <GroupEditorScreen
      tab={tab}
      group={group}
      current={selectionStore.groupId.value === groupId}
      // A person always has a group, so an empty list means the first read has not answered yet.
      loading={store.loading.value || store.groups.value.length === 0}
      error={store.loadError.value}
      navigate={navigate}
      onSwitch={() => void selectionStore.select(groupId)}
      value={store.draft(groupId)}
      onChange={(value) => store.edit(groupId, value)}
      zoneChangedElsewhere={store.zoneChangedElsewhere(groupId)}
      errors={store.editorErrors.value}
      dirty={store.unsaved(groupId)}
      saving={working?.groupId === groupId && working.action === "save"}
      offline={offline}
      onSave={() => void saveAndAnnounce(store, groupId, toasts, t)}
      onExport={exportGroup}
      exporting={exporting}
      exportFailed={failedExport?.groupId === groupId ? failedExport.format : null}
      onDiscard={() => store.discard()}
      isLastGroup={isLastGroup}
      hasSubscription={hasSubscription}
      members={ours ? team.members.value : null}
      memberCount={ours ? team.memberCount.value ?? undefined : undefined}
      memberLimit={billingOurs &&
        entitlementsOf(billingOurs.planId, billingOurs.enabled, plans, billingOurs.ownerPlanId)
          .limits.maxMembers}
      membersError={ours ? team.loadError.value : null}
      memberPendingId={ours ? team.pendingUserId.value : null}
      memberError={ours ? team.memberError.value : null}
      onRoleChange={(userId, role) => void team.changeRole(userId, role)}
      // The invitation page reuses this plan, so its member count must follow a removal. Not once
      // another group's page is open: a late read would replace that group's plan.
      onRemoveMember={(userId) =>
        void team.remove(userId).then((removed) => {
          if (removed && (team.groupId.value ?? groupId) === groupId) {
            void billingStore.load(groupId)
          }
        })}
      leaving={ours && team.leaving.value}
      leaveError={ours ? team.leaveError.value : null}
      onLeave={() =>
        void team.leave().then(async (left) => {
          if (!left) return
          // The server may have moved this person's selection; read the list and where it went.
          // A failed list read shows its error on the Groups page. A failed selection read is left
          // alone: the leave is done, and the next pull reads the selection again.
          await Promise.all([store.refreshFromUser(), selectionStore.refresh().catch(() => {})])
          if (team.groupId.value === groupId) navigate(SCREEN_PATHS.groups)
        })}
      deleting={working?.groupId === groupId && working.action === "delete"}
      deleteError={failure?.action === "delete" ? failure.message : null}
      onDelete={() =>
        void store.remove(groupId).then(async (deleted) => {
          if (!deleted) return
          // The server moved everyone who had this group selected; read where this tab goes now.
          await selectionStore.refresh().catch(() => {})
          navigate(SCREEN_PATHS.groups)
        })}
      moveTargets={moveTargetsOf(store.groups.value, groupId)}
      onMoveAll={(toGroupId) => void store.moveAll(groupId, toGroupId)}
      movingAll={working?.groupId === groupId && working.action === "moveAll"}
      moveAllError={failure?.action === "moveAll" ? failure.message : null}
      moveAllResult={movedAll &&
        {
          count: movedAll.count,
          tags: movedAll.tags,
          toName: movedTo?.name ?? null,
        }}
      moveAllRefusal={failure?.action === "moveAll" ? failure.plan ?? null : null}
      onMoveAllTargetChange={() => store.forgetMoveAll()}
      onMoveAllClose={() => store.forgetMoveAll()}
      billing={group && (
        <GroupBillingView
          key={groupId}
          groupId={groupId}
          groupName={group.name}
          memberCount={ours ? team.memberCount.value ?? memberRows?.length ?? null : null}
          ownerName={owner ? memberLabel(t, owner) : null}
        />
      )}
      activity={<GroupActivityView groupId={groupId} />}
      pendingInvitations={group && (
        <PendingInvitations
          actorRole={group.role}
          invitations={invitesOurs ? invites.invitations.value : null}
          error={invitesOurs ? invites.loadError.value : null}
          hasMore={invitesOurs ? invites.nextCursor.value !== null : false}
          loadingMore={invitesOurs ? invites.loadingMore.value : false}
          loadMoreError={invitesOurs ? invites.loadMoreError.value : null}
          onLoadMore={() => void invites.loadMore()}
          revokingIds={invites.revokingIds.value}
          revokeErrors={invites.revokeErrors.value}
          onRevoke={(invitationId) => void invites.revoke(invitationId)}
        />
      )}
      transfer={group
        ? (close) => <GroupTransfer groupId={groupId} group={group} onClose={close} />
        : undefined}
      requestDialog={requestDialog.value}
      onDialogRequested={() => requestDialog.value = null}
    />
  )
}
