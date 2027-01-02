import { useEffect, useLayoutEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { useAppText } from "@ui/shell/i18n.ts"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { entitlementsOf, type Plan, PLANS } from "@domain/billing"
import { canManageInvitations, type InvitationErrorCode } from "@domain/groups"
import { SeatPriceConfirm, SeatPriceNotInApp } from "@ui/billing/billing-screen.tsx"
import { EMPTY_INVITATION_DRAFT } from "@ui/groups/group-invitations.tsx"
import { InvitationNewScreen } from "@ui/groups/invitation-new-screen.tsx"
import { GuestRefusalDialog } from "@ui/profile/guest-profile.tsx"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
import { billingStore } from "../state/billing.ts"
import { demoMode, demoSignUpUrl } from "../state/demo.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { invitationsStore } from "../state/invitations.ts"
import { isGuestSession } from "../state/guest.ts"
import { isSpaPath } from "./spa-paths.ts"
import { sellingOn } from "../native-app.ts"

const network = createOnlineStatus()

/**
 * Wires `/groups/:groupId/invitations/new` to the invitations store. The group's plan is read when
 * the page opens, so the role choice and the per-member price confirmation show before the submit;
 * until it is read, the server alone judges the role. The new link lives in the store only while
 * this page is open: Done and leaving both forget it, so it is shown once. Leaving earlier asks
 * first: with the form changed, "Discard your changes?"; with the link on screen, "Leave without
 * copying?".
 */
export function InvitationNewView(
  { groupId, plans = PLANS }: { groupId: string; plans?: readonly Plan[] },
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const invites = invitationsStore
  useEffect(() => network.watch(), [])
  const groups = groupsStore.groups.value
  const group = groups.find((candidate) => candidate.id === groupId) ?? null
  const allowed = group !== null && canManageInvitations(group.role)
  // The page starts from an empty form and no link, whatever an earlier page left in the store.
  useLayoutEffect(() => {
    invites.closeGroup()
    return () => invites.closeGroup()
  }, [groupId])
  useLayoutEffect(() => {
    if (!allowed) return
    void invites.open(groupId)
    // The group's page has read the plan already. A second read drops it until the server answers,
    // and the form would offer every role in that moment.
    if (billingStore.current.value?.groupId !== groupId) void billingStore.load(groupId)
  }, [groupId, allowed])

  const offline = !network.online.value
  const [refusedOffline, setRefusedOffline] = useState(false)
  const createFailure = invites.createError.value
  const current = billingStore.current.value
  const billing = current?.groupId === groupId ? current.billing : null
  const entitlements = billing &&
    entitlementsOf(billing.planId, billing.enabled, plans, billing.ownerPlanId)
  const limit = entitlements?.limits.maxMembers ?? null
  const selling = sellingOn()
  const seatPrice = billing?.seatPrice ?? null
  const seatCode = createFailure?.code === ("SEAT_PRICE_NOT_ACCEPTED" satisfies InvitationErrorCode)
  // The native apps sell nothing, so they show no per-member price: a per-seat group says up front that
  // it takes no invitation in the app, and a refusal for the price shows that notice too.
  const notInApp = !selling && (!!seatPrice || seatCode)
  // A create refused for want of the price confirmation shows its message at the confirmation, or at
  // the app's notice; with neither on screen, it shows under the form.
  const seatRefused = seatCode && (notInApp || !!seatPrice)
  // The creator's own address is not verified: no field of the form can fix that, so the message
  // stands above the buttons, with the way to the profile, rather than at the invitee's address.
  const unproven = createFailure?.code === ("ADDRESS_NOT_PROVEN" satisfies InvitationErrorCode)
  // Only a refusal the API ties to the address goes to the address; any other stands under the form.
  const shown = createFailure?.plan || seatRefused || unproven ? null : createFailure?.message
  const created = invites.created.value
  const draft = invites.draft.value
  // The role is left out: the form itself moves it to the first one the plan allows.
  const changed = draft.email !== EMPTY_INVITATION_DRAFT.email ||
    draft.expiresInDays !== EMPTY_INVITATION_DRAFT.expiresInDays ||
    draft.maxUses !== EMPTY_INVITATION_DRAFT.maxUses ||
    invites.acceptSeatPrice.value

  // A guest cannot invite yet: the refusal shows at once, before any form is filled in.
  if (isGuestSession()) {
    return (
      <GuestRefusalDialog
        demo={demoMode.value}
        signUpUrl={demoSignUpUrl.value}
        action="invite"
        navigate={navigate}
        onClose={() => navigate(GROUP_PATHS.members(groupId), { replace: true })}
      />
    )
  }

  return (
    <>
      <InvitationNewScreen
        groupId={groupId}
        group={group && { name: group.name, role: group.role }}
        // A person always has a group, so an empty list means the first read has not answered yet.
        loading={groupsStore.loading.value || groups.length === 0}
        error={groupsStore.loadError.value}
        offline={offline}
        refusedOffline={refusedOffline}
        memberRoles={entitlements?.features.memberRoles}
        memberLimit={billing && limit !== null && billing.membersUsed !== null &&
            billing.membersUsed >= limit
          ? {
            code: "PLAN_LIMIT_REACHED",
            entitlement: "maxMembers",
            limit,
            canUpgrade: billing.canManage,
          }
          : null}
        draft={draft}
        onDraftChange={(next) => (invites.draft.value = next)}
        creating={invites.creating.value}
        createError={createFailure?.atEmail ? shown : null}
        formError={createFailure?.atEmail ? null : shown}
        addressRefusal={unproven ? createFailure.message : null}
        createRefusal={createFailure?.plan ?? null}
        onCreate={() => {
          setRefusedOffline(offline)
          if (offline) return
          void invites.create()
        }}
        seatPrice={notInApp
          ? <SeatPriceNotInApp refused={seatRefused} />
          : seatPrice && (
            <SeatPriceConfirm
              seatPrice={seatPrice}
              checked={invites.acceptSeatPrice.value}
              onChange={(checked) => (invites.acceptSeatPrice.value = checked)}
              error={seatRefused ? createFailure!.message : null}
            />
          )}
        created={created}
        onDone={() => {
          invites.closeGroup()
          navigate(GROUP_PATHS.members(groupId))
        }}
        navigate={navigate}
      />
      <UnsavedGuard
        when={created !== null || (allowed && changed)}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={created
          ? {
            title: t.t(`InvitationNew.leaveTitle`),
            message: t.t(`InvitationNew.leaveMessage`),
            leave: t.t(`InvitationNew.leave`),
            stay: t.t(`InvitationNew.stay`),
          }
          : {
            title: t.t(`InvitationNew.discardTitle`),
            message: t.t(`InvitationNew.discardMessage`),
            leave: t.t(`InvitationNew.discardLeave`),
            stay: t.t(`InvitationNew.discardStay`),
          }}
        onDiscard={() => invites.closeGroup()}
      />
    </>
  )
}
