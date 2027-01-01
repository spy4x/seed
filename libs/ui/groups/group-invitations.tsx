import type { ComponentChildren, JSX, RefObject } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconLink, IconMail } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { CopyBlock } from "@spy4x/preact-ui/copy-block"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input, Select } from "@spy4x/preact-ui/input"
import { Notice } from "@spy4x/preact-ui/notice"
import { Stack } from "@spy4x/preact-ui/layout"
import type { PlanRefusal } from "@domain/billing"
import {
  canManageInvitations,
  GroupRole,
  invitableRoles,
  invitableRolesOnPlan,
  INVITATION_DEFAULT_DAYS,
  INVITATION_MAX_DAYS,
  INVITATION_MAX_USES,
} from "@domain/groups"
import { roleName } from "./groups-screen.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { useSelling } from "../billing/selling.ts"
import { useSucceeded } from "@spy4x/preact-ui/use-succeeded"
import { useFreshError } from "@spy4x/preact-ui/use-fresh-error"
import { MoreMenu } from "@spy4x/preact-ui/page-header"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import { GROUP_PATHS, type Navigate, SCREEN_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { useNextRowFocus } from "../shell/row-removals.tsx"

export {
  type InvitationPreviewRow,
  InvitationScreen,
  type InvitationScreenProps,
  MyInvitationsSection,
  type MyInvitationsSectionProps,
} from "./invitation-answer.tsx"

/** A pending invitation as the group's Invitations section lists it. */
export interface InvitationRow {
  id: string
  role: GroupRole
  /** The address it is tied to, or `null` for a link anyone may use. */
  email: string | null
  maxUses: number
  uses: number
  /** When it stops working, as an ISO string. */
  expiresAt: string
  createdBy: { name: string }
}

/** What the creator has chosen in the create form. Field names match the API's create body. */
export interface InvitationDraft {
  role: GroupRole
  /** `null` while the person has cleared the field, so it shows empty rather than `0`. */
  expiresInDays: number | null
  /** `null` while the person has cleared the field, so it shows empty rather than `0`. */
  maxUses: number | null
  email: string
  sendEmail: boolean
}

/** A number field's value: `null` when it is empty, since `Number("")` is `0`. */
function numberOrNull(value: string): number | null {
  return value === `` ? null : Number(value)
}

/** The create form's starting values: an editor, seven days, one use, no address, no mail. */
export const EMPTY_INVITATION_DRAFT: InvitationDraft = {
  role: GroupRole.EDITOR,
  expiresInDays: INVITATION_DEFAULT_DAYS,
  maxUses: 1,
  email: "",
  sendEmail: false,
}

/** The invitation just created: its link, shown this once, and whether it was mailed. */
export interface CreatedInvitation {
  link: string
  /** The creator asked for a mail. */
  mailAsked: boolean
  mailSent: boolean
}

export interface InviteFormProps {
  groupId: string
  /** The role of the person inviting; it caps the roles offered. */
  actorRole: GroupRole
  /**
   * The group's plan includes `memberRoles`. Without it an invitation adds a viewer only, and the
   * role picker says why. Defaults to `true`: the server refuses what the plan does not allow.
   */
  memberRoles?: boolean
  draft: InvitationDraft
  onDraftChange?: (draft: InvitationDraft) => void
  creating?: boolean
  /** Why the create was refused, shown under the address field, or `null`. */
  createError?: Message | null
  /** The group's plan refused the create: shown as a notice in place of `createError`. */
  createRefusal?: PlanRefusal | null
  /** The group's last member count reached its cap. The server still decides on submit. */
  memberLimit?: PlanRefusal | null
  /** A refusal no field owns (offline, a role, a rate limit, a server error), above the buttons. */
  formError?: Message | null
  /**
   * The create was refused because the creator's own address is not verified: the message, shown
   * above the buttons as a notice with a way to the profile's Account section.
   */
  addressRefusal?: Message | null
  /** Creates an invitation from the draft. */
  onCreate?: () => void
  /**
   * Drawn inside the form, above its buttons: the price confirmation (`SeatPriceConfirm`) of a
   * group billed per member.
   */
  seatPrice?: ComponentChildren
  /** The invitation just created, or `null`. Given, the form gives way to its link, shown once. */
  created?: CreatedInvitation | null
  /** Done, after the link: the app forgets it and goes back to the group's page. */
  onDone?: () => void
  navigate?: Navigate
}

/**
 * The form of the invitation page: a role up to the person's own limit, an optional address, how
 * long the link works and how many people it lets in, with Cancel (back to the group's page) and
 * "Create invitation". Once created, it shows the link once to copy, with a Done button. Only its
 * hash is stored, so it is never shown again.
 */
export function InviteForm(
  {
    groupId,
    actorRole,
    memberRoles = true,
    draft,
    onDraftChange,
    creating = false,
    createError = null,
    createRefusal = null,
    memberLimit = null,
    formError = null,
    addressRefusal = null,
    onCreate,
    seatPrice,
    created = null,
    onDone,
    navigate,
  }: InviteFormProps,
): JSX.Element {
  const t = useAppText()
  const createErrorText = messageText(t, createError)
  const formErrorText = messageText(t, formError)
  const addressRefusalText = messageText(t, addressRefusal)
  const selling = useSelling()
  const emailInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (createErrorText && !createRefusal) emailInput.current?.focus()
  }, [createErrorText, createRefusal])
  const createdBox = useRef<HTMLDivElement>(null)
  // The new link is the next thing to act on, so focus moves to its copy button.
  useEffect(() => {
    if (created) createdBox.current?.querySelector<HTMLElement>("button")?.focus()
  }, [created])

  const roles = invitableRolesOnPlan(actorRole, memberRoles)
  // A draft role the plan does not allow (the default editor on a free plan) becomes the first one
  // it does, so the picker and the app's draft agree. It checks after every render, not only when
  // the role changes: an app that resets its draft in the same moment as the move would otherwise
  // keep the default, and send a role the plan refuses.
  const role = roles.includes(draft.role) ? draft.role : roles[0]
  useEffect(() => {
    if (role !== undefined && role !== draft.role) onDraftChange?.({ ...draft, role })
  })
  const change = (patch: Partial<InvitationDraft>) => onDraftChange?.({ ...draft, ...patch })

  if (created) {
    return (
      <div ref={createdBox} class="flex flex-col gap-4" data-e2e="invitation-created">
        <p class="text-sm">
          {!created.mailAsked
            ? t.t(`GroupInvitations.copyNow`)
            : created.mailSent
            ? t.t(`GroupInvitations.copyNowMailed`)
            : t.t(`GroupInvitations.copyNowMailFailed`)}
        </p>
        <CopyBlock
          text={created.link}
          copyLabel={t.t(`GroupInvitations.copyLink`)}
          copiedLabel={t.t(`GroupInvitations.linkCopied`)}
        />
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            class="min-h-11 w-full sm:min-h-9 sm:w-auto"
            onClick={onDone}
            data-e2e="invitation-done"
          >
            {t.t(`GroupInvitations.done`)}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <ScreenForm pending={creating} onSubmit={onCreate}>
      <Stack data-e2e="invitation-form">
        <div role="status" class="empty:absolute">
          {memberLimit && !createRefusal && (
            <PlanRefusalNotice
              groupId={groupId}
              refusal={memberLimit}
              advance
              navigate={navigate}
            />
          )}
        </div>
        <p class="text-sm text-muted">
          {t.t(`GroupInvitations.formHint`)}
        </p>
        <Field
          id="invitation-role"
          label={t.t(`GroupInvitations.role`)}
          // The hint asks for a paid plan, so it is left out where the screens may not sell.
          hint={memberRoles || !selling ? undefined : t.t(`GroupInvitations.viewersOnly`)}
        >
          <Select
            name="role"
            data-e2e="invitation-role"
            value={String(role)}
            options={roles.map((value) => ({ value, label: roleName(t, value) }))}
            onChange={(e) => change({ role: Number(e.currentTarget.value) as GroupRole })}
          />
        </Field>
        <Field
          id="invitation-email"
          label={t.t(`GroupInvitations.email`)}
          hint={t.t(`GroupInvitations.emailHint`)}
          error={createRefusal ? null : createErrorText}
        >
          <Input
            ref={emailInput}
            type="email"
            name="email"
            data-e2e="invitation-email"
            autocomplete="off"
            maxLength={254}
            value={draft.email}
            onInput={(e) => {
              const email = e.currentTarget.value
              // A cleared address hides the "send the link" box, so its tick goes with it.
              change(email.trim() === "" ? { email, sendEmail: false } : { email })
            }}
          />
        </Field>
        {draft.email.trim() !== "" && (
          <Checkbox
            name="sendEmail"
            value="true"
            data-e2e="invitation-send-email"
            checked={draft.sendEmail}
            onChange={(e) => change({ sendEmail: e.currentTarget.checked })}
          >
            {t.t(`GroupInvitations.sendEmail`)}
          </Checkbox>
        )}
        <div class="grid grid-cols-2 gap-4">
          <Field id="invitation-days" label={t.t(`GroupInvitations.days`)}>
            <Input
              type="number"
              name="expiresInDays"
              data-e2e="invitation-days"
              min={1}
              max={INVITATION_MAX_DAYS}
              value={draft.expiresInDays === null ? `` : String(draft.expiresInDays)}
              onInput={(e) => change({ expiresInDays: numberOrNull(e.currentTarget.value) })}
              required
            />
          </Field>
          <Field id="invitation-uses" label={t.t(`GroupInvitations.uses`)}>
            <Input
              type="number"
              name="maxUses"
              data-e2e="invitation-uses"
              min={1}
              max={INVITATION_MAX_USES}
              value={draft.maxUses === null ? `` : String(draft.maxUses)}
              onInput={(e) => change({ maxUses: numberOrNull(e.currentTarget.value) })}
              required
            />
          </Field>
        </div>
        {seatPrice}
        {createRefusal && (
          <PlanRefusalNotice groupId={groupId} refusal={createRefusal} navigate={navigate} />
        )}
        {addressRefusalText && (
          <AddressRefusalNotice message={addressRefusalText} navigate={navigate} />
        )}
        <ErrorState focusOnAppear message={formErrorText} dataE2E="invitation-error" />
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            href={GROUP_PATHS.members(groupId)}
            navigate={navigate}
            variant="ghost"
            class="min-h-11 w-full sm:min-h-9 sm:w-auto"
            data-e2e="invitation-cancel"
          >
            {t.t(`GroupInvitations.cancel`)}
          </Button>
          <Button
            type="submit"
            class="min-h-11 w-full sm:min-h-9 sm:w-auto"
            data-e2e="invitation-create"
            busy={creating}
            busyLabel={t.t(`GroupInvitations.creating`)}
          >
            {t.t(`GroupInvitations.create`)}
          </Button>
        </div>
      </Stack>
    </ScreenForm>
  )
}

export interface PendingInvitationsProps {
  /** The role of the person looking. Only the owner and an admin see the list. */
  actorRole: GroupRole
  /** The pending invitations, newest first; `null` while they are read. */
  invitations: readonly InvitationRow[] | null
  /** Why the invitations could not be read, or `null`. */
  error?: Message | null
  /** The invitations being revoked. */
  revokingIds?: ReadonlySet<string>
  /** Why each refused revoke failed, by its invitation: shown in its dialog, else in its row. */
  revokeErrors?: ReadonlyMap<string, Message>
  /** More pending invitations exist after the ones shown. */
  hasMore?: boolean
  /** The next page of pending invitations is being loaded. */
  loadingMore?: boolean
  /** Why loading the next page failed. */
  loadMoreError?: Message | null
  /** Loads the next page of pending invitations. */
  onLoadMore?: () => void
  /** Revokes an invitation, once the person confirmed it. */
  onRevoke?: (invitationId: string) => void
}

/**
 * The pending invitations of a group, under its members, for the owner and admins. Each row has a
 * menu with Revoke, behind a confirmation. Nothing is drawn while there are none and no more pages
 * remain.
 */
export function PendingInvitations(
  {
    actorRole,
    invitations,
    error = null,
    revokingIds = new Set(),
    revokeErrors = new Map(),
    hasMore = false,
    loadingMore = false,
    loadMoreError = null,
    onLoadMore,
    onRevoke,
  }: PendingInvitationsProps,
): JSX.Element | null {
  const t = useAppText()
  const wrapper = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  // A revoked invitation's menu goes with its row: focus moves to the next row's menu, else to the
  // main button of the section around this one ("Invite" of the members).
  useNextRowFocus(
    list,
    () =>
      wrapper.current?.parentElement?.closest("section")?.querySelector<HTMLElement>(
        "a[href], button",
      ),
    { earlier: false },
  )
  if (!canManageInvitations(actorRole)) return null
  const errorText = messageText(t, error)
  const loadMoreErrorText = messageText(t, loadMoreError)
  // The wrapper draws no box of its own, and stays when the last row goes, for the focus above.
  return (
    <div ref={wrapper} class="contents">
      {errorText
        ? <ErrorState message={errorText} />
        : ((invitations && invitations.length > 0) || hasMore) && (
          <InvitationList
            list={list}
            actorRole={actorRole}
            invitations={invitations ?? []}
            revokingIds={revokingIds}
            revokeErrors={revokeErrors}
            hasMore={hasMore}
            loadingMore={loadingMore}
            loadMoreError={loadMoreErrorText}
            onLoadMore={onLoadMore}
            onRevoke={onRevoke}
          />
        )}
    </div>
  )
}

function InvitationList(
  {
    list,
    actorRole,
    invitations,
    revokingIds,
    revokeErrors,
    hasMore,
    loadingMore,
    loadMoreError,
    onLoadMore,
    onRevoke,
  }:
    & Required<
      Pick<PendingInvitationsProps, "revokingIds" | "revokeErrors" | "hasMore" | "loadingMore">
    >
    & Pick<PendingInvitationsProps, "actorRole" | "onLoadMore" | "onRevoke">
    & {
      list: RefObject<HTMLUListElement>
      invitations: readonly InvitationRow[]
      loadMoreError: string | null
    },
): JSX.Element {
  const t = useAppText()
  return (
    <section
      aria-labelledby="group-invitations"
      class="mt-3 flex flex-col gap-3"
      data-e2e="group-section-invitations"
    >
      <h3 id="group-invitations" class="text-sm font-semibold text-foreground">
        {t.t(`GroupInvitations.pending`)}
      </h3>
      {invitations.length > 0 && (
        <Card>
          <ul ref={list} class="divide-y divide-subtle">
            {invitations.map((invitation) => (
              <InvitationItem
                key={invitation.id}
                invitation={invitation}
                // Revoking is not a plan feature: whoever could give the role may withdraw it.
                canRevoke={invitableRoles(actorRole).includes(invitation.role)}
                pending={revokingIds.has(invitation.id)}
                error={messageText(t, revokeErrors.get(invitation.id) ?? null)}
                onRevoke={onRevoke}
              />
            ))}
          </ul>
        </Card>
      )}
      <ErrorState message={loadMoreError} />
      {hasMore && onLoadMore && (
        <div class="flex justify-center">
          <Button
            variant="outline"
            class="min-h-11 sm:min-h-9"
            busy={loadingMore}
            busyLabel={t.t(`GroupInvitations.loadingMore`)}
            onClick={onLoadMore}
            data-e2e="invitations-more"
          >
            {t.t(`GroupInvitations.loadMore`)}
          </Button>
        </div>
      )}
    </section>
  )
}

function InvitationItem(
  { invitation, canRevoke, pending, error, onRevoke }: {
    invitation: InvitationRow
    canRevoke: boolean
    pending: boolean
    error: string | null
    onRevoke?: (invitationId: string) => void
  },
): JSX.Element {
  const [revoking, setRevoking] = useState(false)
  useSucceeded(pending, error !== null, () => setRevoking(false))
  const [revokeError, opened] = useFreshError(error, pending)
  const t = useAppText()
  const who = invitation.email ?? t.t(`GroupInvitations.anyone`)
  return (
    <li
      class="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-6"
      data-e2e="invitation"
      data-invitation-id={invitation.id}
    >
      <span
        class="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-subtle text-muted"
        aria-hidden="true"
      >
        {invitation.email ? <IconMail class="size-4" /> : <IconLink class="size-4" />}
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <span
          class="line-clamp-2 break-words text-sm font-medium"
          title={who}
          translate={invitation.email ? false : undefined}
          data-e2e="invitation-who"
        >
          {who}
        </span>
        <span class="text-sm text-muted">
          <Rich
            parts={t.parts(
              invitation.createdBy.name.trim()
                ? `GroupInvitations.usageBy`
                : `GroupInvitations.usage`,
              {
                uses: invitation.uses,
                count: invitation.maxUses,
                date: invitation.expiresAt.slice(0, 10),
                name: invitation.createdBy.name,
              },
            )}
            tags={{
              value: (date) => <time dateTime={invitation.expiresAt}>{date}</time>,
              name: (name) => <bdi translate={false}>{name}</bdi>,
            }}
          />
        </span>
        {/* The person may close the dialog before the answer comes. */}
        <ErrorState
          message={revoking ? null : revokeError}
          class="mx-0 text-start"
          dataE2E="invitation-row-error"
        />
      </div>
      <span class="shrink-0 text-sm text-muted" data-e2e="invitation-role-text">
        {roleName(t, invitation.role)}
      </span>
      {canRevoke
        ? (
          <MoreMenu
            label={t.t(`GroupInvitations.actions`, { who })}
            dataE2E="invitation-menu"
          >
            <DropdownItem
              danger
              disabled={pending}
              dataE2E="invitation-revoke-open"
              onClick={() => {
                opened()
                setRevoking(true)
              }}
            >
              {t.t(`GroupInvitations.revoke`)}
            </DropdownItem>
          </MoreMenu>
        )
        : <span class="w-11 shrink-0 sm:w-9" aria-hidden="true" />}
      {revoking && (
        <ConfirmDialog
          title={t.t(`GroupInvitations.revokeTitle`)}
          confirmLabel={t.t(`GroupInvitations.revoke`)}
          cancelLabel={t.t(`GroupInvitations.cancel`)}
          tone="danger"
          dataE2E="invitation-revoke-dialog"
          onConfirm={() => {
            if (!pending) onRevoke?.(invitation.id)
          }}
          onCancel={() => setRevoking(false)}
        >
          <div class="flex flex-col gap-4">
            <p class="text-sm text-muted wrap-anywhere">
              <Rich
                parts={t.parts(
                  invitation.email
                    ? `GroupInvitations.revokeConfirmation`
                    : `GroupInvitations.revokeConfirmationLink`,
                  { email: invitation.email ?? `` },
                )}
                tags={{ value: (email) => <bdi translate={false}>{email}</bdi> }}
              />
            </p>
            <ErrorState focusOnAppear message={revokeError} dataE2E="invitation-error" />
          </div>
        </ConfirmDialog>
      )}
    </li>
  )
}

/**
 * A create refused because the creator's own address is not verified: the API's sentence and the
 * way to the profile's Account section. It takes focus when it appears, as `PlanRefusalNotice` does.
 */
function AddressRefusalNotice(
  { message, navigate }: { message: string; navigate?: Navigate },
): JSX.Element {
  const t = useAppText()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [message])
  return (
    <div
      ref={box}
      tabIndex={-1}
      class="rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
      data-e2e="invitation-error"
    >
      <Notice
        tone="danger"
        urgent
        action={
          <Button
            href={SCREEN_PATHS.email}
            navigate={navigate}
            size="sm"
            class="min-h-11 sm:min-h-9"
            data-e2e="invitation-verify-email"
          >
            {t.t(`GroupInvitations.verifyEmail`)}
          </Button>
        }
      >
        {message}
      </Notice>
    </div>
  )
}
