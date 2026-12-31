import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Cluster } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { SettingGroup } from "@spy4x/preact-ui/setting-row"
import { useFocusAfterRemoval } from "@spy4x/preact-ui/use-focus-after-removal"
import type { PlanRefusal } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import { roleName } from "./groups-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import { type Navigate, SCREEN_PATHS } from "../shell/progressive.tsx"

/** An invitation as the person invited sees it. */
export interface InvitationPreviewRow {
  id: string
  groupId: string
  groupName: string
  /** Empty when the inviter set no name. */
  inviterName: string
  role: GroupRole
  /** Tied to one e-mail address. */
  addressed: boolean
  /** The person looking may accept it. */
  forYou: boolean
  /** When it stops working, as an ISO string. */
  expiresAt: string
}

export interface InvitationScreenProps {
  /** The invitation, or `null` while it is read or when it no longer works. */
  invitation: InvitationPreviewRow | null
  loading: boolean
  /** Why the invitation cannot be used (expired, revoked, used up, missing), or `null`. */
  error?: Message | null
  /** An accept or decline is in flight. */
  answering?: boolean
  /** Why the accept or decline was refused, or `null`. */
  answerError?: Message | null
  /** The group's plan refused the accept: shown as a notice in place of `answerError`. */
  answerRefusal?: PlanRefusal | null
  onAccept?: () => void
  onDecline?: () => void
  navigate?: Navigate
}

/**
 * The page an invitation's link opens: one centred card with the group's name, who invited and the
 * role, Accept as the primary button and Decline as a quiet one.
 */
export function InvitationScreen(
  {
    invitation,
    loading,
    error = null,
    answering = false,
    answerError = null,
    answerRefusal = null,
    onAccept,
    onDecline,
    navigate,
  }: InvitationScreenProps,
): JSX.Element {
  const t = useAppText()
  if (!invitation) {
    return (
      <Card>
        <EmptyState
          headingLevel={1}
          inset
          title={loading ? t.t(`GroupInvitations.opening`) : t.t(`GroupInvitations.unusable`)}
          description={loading ? undefined : messageText(t, error) ?? undefined}
          action={!loading && (
            <Button
              href={SCREEN_PATHS.groups}
              navigate={navigate}
              variant="outline"
              class="min-h-11 sm:min-h-9"
            >
              {t.t(`GroupInvitations.toGroups`)}
            </Button>
          )}
        />
      </Card>
    )
  }
  const inviter = invitation.inviterName.trim()
  return (
    <Card>
      <CardBody>
        <div
          class="flex flex-col items-center gap-6 text-center"
          data-e2e="invitation-card"
          data-invitation-id={invitation.id}
        >
          <Avatar name={invitation.groupName} alt="" size="lg" />
          <div class="flex w-full min-w-0 flex-col gap-2">
            <p class="text-sm text-muted">
              <Rich
                parts={t.parts(
                  inviter ? `GroupInvitations.invitedYou` : `GroupInvitations.invitedYouSomeone`,
                  { name: inviter },
                )}
                tags={{
                  name: (name) => (
                    <bdi translate={inviter ? false : undefined} data-e2e="invitation-inviter">
                      {name}
                    </bdi>
                  ),
                }}
              />
            </p>
            <h1
              class="break-words text-xl font-semibold"
              translate={false}
              data-e2e="invitation-group"
            >
              {invitation.groupName}
            </h1>
            <p class="text-sm text-muted">
              <Rich
                parts={t.parts(`GroupInvitations.asRole`, {
                  role: roleName(t, invitation.role),
                  date: invitation.expiresAt.slice(0, 10),
                })}
                tags={{
                  role: (role) => <span class="font-medium text-foreground">{role}</span>,
                  value: (date) => <time dateTime={invitation.expiresAt}>{date}</time>,
                }}
              />
            </p>
          </div>
          {invitation.forYou
            ? (
              <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
                <Button
                  type="button"
                  class="min-h-11 w-full justify-center sm:min-h-9 sm:w-auto"
                  data-e2e="invitation-accept"
                  busy={answering}
                  busyLabel={t.t(`GroupInvitations.joining`)}
                  onClick={() => !answering && onAccept?.()}
                >
                  {t.t(`GroupInvitations.accept`)}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  class="min-h-11 w-full justify-center sm:min-h-9 sm:w-auto"
                  data-e2e="invitation-decline"
                  disabled={answering}
                  onClick={onDecline}
                >
                  {t.t(`GroupInvitations.decline`)}
                </Button>
              </div>
            )
            : <NotForYou navigate={navigate} />}
          <AnswerError
            groupId={invitation.groupId}
            error={answerError}
            refusal={answerRefusal}
            navigate={navigate}
          />
        </div>
      </CardBody>
    </Card>
  )
}

export interface MyInvitationsSectionProps {
  /** Pending invitations sent to an address the person proved. */
  invitations: readonly InvitationPreviewRow[]
  loadError?: Message | null
  loading?: boolean
  onRetry?: () => void
  /** The invitation whose accept or decline is in flight, or `null`. */
  answeringId?: string | null
  /** The last refused answer, shown under that invitation, or `null`. */
  answerError?: { invitationId: string; message: Message; plan?: PlanRefusal | null } | null
  onAccept?: (invitationId: string) => void
  onDecline?: (invitationId: string) => void
  navigate?: Navigate
}

/**
 * The invitations sent to the person's e-mail address, on their groups page: one row each. An
 * answered invitation's row leaves with its buttons: focus moves to the next invitation, else to
 * the first link or button of the page around the section ("New group" on the groups page).
 */
export function MyInvitationsSection(
  props: MyInvitationsSectionProps,
): JSX.Element | null {
  const { invitations, answeringId = null, answerError, onAccept, onDecline, navigate } = props
  const t = useAppText()
  const error = messageText(t, props.loadError)
  const list = useRef<HTMLUListElement>(null)
  // The section goes with its last row, so what holds it is remembered while it is drawn.
  const around = useRef<Element | null>(null)
  useEffect(() => {
    const section = list.current?.closest("section")
    if (section) around.current = section.parentElement
  })
  useFocusAfterRemoval(list, invitations.map((invitation) => invitation.id), answeringId, {
    fallback: () => around.current?.querySelector<HTMLElement>("a[href], button"),
  })
  const retry = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!retry.current || props.loading) return
    const doc = retry.current.ownerDocument
    if (!error && doc.activeElement === doc.body) {
      const target = list.current ?? around.current
      target?.querySelector<HTMLElement>("a[href], button")?.focus()
    }
    retry.current = null
  }, [error, props.loading])
  if (!error && invitations.length === 0) return null
  return (
    <SettingGroup title={t.t(`GroupInvitations.forYou`)} dataE2E="my-invitations">
      <Card>
        {error && (
          <div class="flex flex-col items-center gap-3 p-4">
            <ErrorState message={error} />
            <Button
              type="button"
              variant="secondary"
              class="min-h-11 sm:min-h-9"
              busy={props.loading}
              onClick={(event) => {
                retry.current = event.currentTarget
                props.onRetry?.()
              }}
              data-e2e="my-invitations-retry"
            >
              {t.t(`Groups.retry`)}
            </Button>
          </div>
        )}
        <ul ref={list} class="divide-y divide-subtle">
          {invitations.map((invitation) => {
            const failed = answerError?.invitationId === invitation.id ? answerError : null
            const answering = answeringId === invitation.id
            const inviter = invitation.inviterName.trim()
            return (
              <li
                key={invitation.id}
                class="flex min-h-14 flex-col justify-center gap-3 px-4 py-3 sm:px-6"
                data-e2e="invitation-card"
                data-invitation-id={invitation.id}
              >
                <div class="flex flex-wrap items-center gap-3">
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <h3
                      class="line-clamp-2 break-words text-sm font-medium"
                      title={invitation.groupName}
                      translate={false}
                      data-e2e="invitation-group"
                    >
                      {invitation.groupName}
                    </h3>
                    <p class="text-sm text-muted">
                      <Rich
                        parts={t.parts(
                          inviter
                            ? `GroupInvitations.invitedYouAs`
                            : `GroupInvitations.invitedYouAsSomeone`,
                          { name: inviter, role: roleName(t, invitation.role) },
                        )}
                        tags={{
                          name: (name) => (
                            <bdi
                              translate={inviter ? false : undefined}
                              data-e2e="invitation-inviter"
                            >
                              {name}
                            </bdi>
                          ),
                        }}
                      />
                    </p>
                  </div>
                  {invitation.forYou && (
                    <Cluster gap="sm">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        class="min-h-11 sm:min-h-9"
                        data-e2e="invitation-decline"
                        aria-label={t.t(`GroupInvitations.declineNamed`, {
                          name: invitation.groupName,
                        })}
                        disabled={answering}
                        onClick={() => onDecline?.(invitation.id)}
                      >
                        {t.t(`GroupInvitations.decline`)}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        class="min-h-11 sm:min-h-9"
                        data-e2e="invitation-accept"
                        aria-label={t.t(`GroupInvitations.acceptNamed`, {
                          name: invitation.groupName,
                        })}
                        busy={answering}
                        busyLabel={t.t(`GroupInvitations.joining`)}
                        onClick={() => !answering && onAccept?.(invitation.id)}
                      >
                        {t.t(`GroupInvitations.acceptShort`)}
                      </Button>
                    </Cluster>
                  )}
                </div>
                {!invitation.forYou && <NotForYou navigate={navigate} />}
                <AnswerError
                  groupId={invitation.groupId}
                  error={failed?.message ?? null}
                  refusal={failed?.plan ?? null}
                  navigate={navigate}
                />
              </li>
            )
          })}
        </ul>
      </Card>
    </SettingGroup>
  )
}

/** Why the person cannot answer an invitation sent to another address. */
function NotForYou({ navigate }: { navigate?: Navigate }): JSX.Element {
  const t = useAppText()
  return (
    <p class="text-sm text-muted" data-e2e="invitation-not-for-you">
      <Rich
        parts={t.parts(`GroupInvitations.notForYou`)}
        tags={{
          link: (text) => (
            <Link href={SCREEN_PATHS.email} navigate={navigate} class="pc-link">{text}</Link>
          ),
        }}
      />
    </p>
  )
}

/** A refused answer: the plan's notice, or the message, which takes focus. */
function AnswerError(
  { groupId, error, refusal, navigate }: {
    groupId: string
    error: Message | null
    refusal: PlanRefusal | null
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAppText()
  return refusal
    ? <PlanRefusalNotice groupId={groupId} refusal={refusal} navigate={navigate} />
    : <ErrorState focusOnAppear message={messageText(t, error)} dataE2E="invitation-answer-error" />
}
