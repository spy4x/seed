import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconLockClosed } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { SettingGroup, SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { GUEST_DELETE_WORD, type GuestLimitedAction } from "@domain/identity"
import { Rich } from "@spy4x/preact-ui/i18n"
import { ACCOUNT_DELETE_BUTTON_ID } from "./account-delete.tsx"
import { GUEST_PATHS } from "../auth/+lib.ts"
import { type Navigate, ScreenForm, useAppText } from "../shell/+lib.ts"

/** The Profile's parts for a guest account: what it is, its missing ways in, deleting it. */

export interface GuestActionProps {
  demo?: boolean
  signUpUrl?: string | null
  navigate?: Navigate
}

/** A real signup leaves the demo. Only ordinary guests can keep their current work. */
function useGuestAction({ demo, signUpUrl, navigate }: GuestActionProps) {
  const t = useAppText()
  if (!demo) {
    return { href: GUEST_PATHS.keep, navigate, label: t.t(`GuestScreens.keep`) }
  }
  const reset = t.t(`GuestScreens.dailyWipe`)
  return {
    href: signUpUrl,
    label: t.t(`GuestScreens.createRealAccount`),
    explanation: signUpUrl ? `${reset} ${t.t(`GuestScreens.noTransfer`)}` : reset,
  }
}

/** The first row of the Account group for a guest; a full account shows none. */
export function GuestAccountRow(props: GuestActionProps): JSX.Element {
  const t = useAppText()
  const link = useGuestAction(props)
  return (
    <SettingRow
      label={t.t(`GuestProfile.accountType`)}
      dataE2E="profile-account-type"
      stack={props.demo}
      value={
        <>
          {t.t(`GuestProfile.guestAccount`)}
          {link.explanation && <p>{link.explanation}</p>}
        </>
      }
      action={link.href && (
        <Button
          href={link.href}
          navigate={link.navigate}
          variant="secondary"
          size="sm"
          class={TOUCH_TARGET}
          data-e2e={props.demo ? undefined : "profile-keep"}
        >
          {link.label}
        </Button>
      )}
    />
  )
}

/**
 * In place of the Security group and the sign-in methods for a guest, who has neither a password
 * nor a method to list: one empty state with the available next step.
 */
export function GuestSignInMethods(props: GuestActionProps): JSX.Element {
  const t = useAppText()
  const link = useGuestAction(props)
  return (
    <SettingGroup title={t.t(`GuestProfile.methods`)}>
      <Card>
        <EmptyState
          icon={<IconLockClosed class="size-6" />}
          title={t.t(`GuestProfile.noMethods`)}
          headingLevel={3}
          inset
          description={link.explanation ?? t.t(`GuestProfile.noMethodsText`)}
          action={link.href && (
            <Button
              href={link.href}
              navigate={link.navigate}
              variant="secondary"
              data-e2e={props.demo ? undefined : "methods-keep"}
            >
              {link.label}
            </Button>
          )}
        />
      </Card>
    </SettingGroup>
  )
}

/** What {@link GuestAccountDelete} takes. */
export interface GuestAccountDeleteProps {
  /** The delete is in flight. */
  pending: boolean
  /** Why the delete was refused, shown in the dialog. */
  error: string | null
  /** Deletes the account with the typed word. */
  onDelete: (confirm: string) => void
}

/**
 * "Delete my account" for a guest, who has no password to confirm with: the dialog asks for the
 * word {@link GUEST_DELETE_WORD} and deletes at once, with no grace period, because nobody could
 * sign in to restore it.
 */
export function GuestAccountDelete(
  { pending, error, onDelete }: GuestAccountDeleteProps,
): JSX.Element {
  const t = useAppText()
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState("")
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (error) field.current?.focus()
  }, [error])
  const close = () => {
    setOpen(false)
    setWord("")
  }
  const typed = word.trim().toLowerCase() === GUEST_DELETE_WORD
  return (
    <SettingGroup title={t.t(`GuestProfile.danger`)}>
      <SettingList>
        <SettingRow
          label={t.t(`AccountDelete.title`)}
          value={t.t(`GuestProfile.deleteSummary`)}
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              class={TOUCH_TARGET}
              id={ACCOUNT_DELETE_BUTTON_ID}
              data-e2e="guest-delete-open"
              onClick={() => setOpen(true)}
            >
              <Rich
                parts={t.parts(`AccountDelete.deleteHidden`)}
                tags={{ hidden: (text) => <span class="sr-only">{text}</span> }}
              />
            </Button>
          }
        />
      </SettingList>
      <Modal
        open={open}
        onClose={close}
        title={t.t(`GuestProfile.deleteTitle`)}
        cancelLabel={t.t(`EmailScreen.close`)}
        tone="danger"
        dataE2E="guest-delete-dialog"
      >
        <ScreenForm pending={pending} onSubmit={() => typed && onDelete(word.trim())}>
          <Stack>
            <p class="text-sm text-muted">{t.t(`GuestProfile.deleteText`)}</p>
            <Field
              id="guest-delete-word"
              label={t.t(`GuestProfile.typeWord`, { word: GUEST_DELETE_WORD })}
              error={error}
            >
              <Input
                ref={field}
                name="confirm"
                autocomplete="off"
                value={word}
                onInput={(e) => setWord(e.currentTarget.value)}
                data-e2e="guest-delete-word"
              />
            </Field>
            <DialogActions>
              <Button type="button" variant="ghost" onClick={close}>
                {t.t(`EmailScreen.cancel`)}
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={!typed || pending}
                data-e2e="guest-delete-confirm"
              >
                {t.t(`GuestProfile.deleteForGood`)}
              </Button>
            </DialogActions>
          </Stack>
        </ScreenForm>
      </Modal>
    </SettingGroup>
  )
}

/** The catalog keys of each refusal's title and text; `other` for the rest. */
export const GUEST_REFUSALS: Record<GuestLimitedAction | "other", { title: string; text: string }> =
  {
    invite: { title: `GuestProfile.inviteTitle`, text: `GuestProfile.inviteText` },
    push: { title: `GuestProfile.pushTitle`, text: `GuestProfile.pushText` },
    "api-token": { title: `GuestProfile.apiTokenTitle`, text: `GuestProfile.apiTokenText` },
    upload: { title: `GuestProfile.uploadTitle`, text: `GuestProfile.uploadText` },
    billing: { title: `GuestProfile.billingTitle`, text: `GuestProfile.billingText` },
    telegram: { title: `GuestProfile.telegramTitle`, text: `GuestProfile.telegramText` },
    comment: { title: `GuestProfile.commentTitle`, text: `GuestProfile.commentText` },
    picture: { title: `GuestProfile.pictureTitle`, text: `GuestProfile.pictureText` },
    other: { title: `GuestProfile.otherTitle`, text: `GuestProfile.otherText` },
  }

/**
 * The refusal of an action a guest cannot take yet, shown where the person pressed it, with
 * the available account action and Close to stay.
 */
export function GuestRefusalDialog(
  { action, onClose, ...props }: GuestActionProps & {
    action: GuestLimitedAction | "other"
    onClose: () => void
  },
): JSX.Element {
  const t = useAppText()
  const copy = GUEST_REFUSALS[action]
  const link = useGuestAction(props)
  return (
    <Modal
      open
      title={t.t(copy.title)}
      ariaDescribedBy="guest-refusal-text"
      onClose={onClose}
      cancelLabel={t.t(`EmailScreen.close`)}
      dataE2E="guest-refusal"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} data-e2e="guest-refusal-close">
            {t.t(`GuestProfile.notNow`)}
          </Button>
          {link.href && (
            <Button
              href={link.href}
              navigate={link.navigate}
              onClick={props.demo ? undefined : onClose}
              data-e2e={props.demo ? undefined : "guest-refusal-keep"}
            >
              {link.label}
            </Button>
          )}
        </>
      }
    >
      <p id="guest-refusal-text">{link.explanation ?? t.t(copy.text)}</p>
    </Modal>
  )
}
