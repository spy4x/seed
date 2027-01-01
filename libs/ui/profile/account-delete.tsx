import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type AccountDeletionBlocker,
  AccountDeletionBlockReason,
} from "@domain/identity"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAppText } from "../shell/i18n.ts"
import { useSelling } from "../billing/selling.ts"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { GROUP_PATHS, type Navigate, profilePath, ScreenForm } from "../shell/progressive.tsx"
import { DATA_EXPORT_ANCHOR } from "./profile-export.tsx"
import { type ProviderProof, ProviderProofNotice } from "../auth/provider-proof.tsx"
import { SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { useFormat } from "@spy4x/preact-ui/format"
import type { Formatters } from "@spy4x/time/format"

/**
 * The id of "Delete my account", which the palette's "Delete my account" focuses and presses: the
 * same id on a guest's button, since a page draws only one of the two.
 */
export const ACCOUNT_DELETE_BUTTON_ID = "account-delete-open"

/** What the person has typed into the deletion dialog. */
export interface AccountDeleteValues {
  password: string
  otp: string
}

/** The deletion dialog's errors: one per field, tied to it, and one that names no field. */
export interface AccountDeleteErrors {
  password?: string | null
  otp?: string | null
  form: string | null
}

/**
 * What a blocker asks the person to do. Plan dates use the same UTC day as billing,
 * written in the person's format.
 */
export function blockerHint(
  t: Translator<string>,
  blocker: AccountDeletionBlocker,
  format: Pick<Formatters, `utc`>,
): string {
  const personal = blocker.groupId === null
  switch (blocker.reason) {
    case AccountDeletionBlockReason.Members:
      return t.t(`AccountDelete.members`)
    case AccountDeletionBlockReason.Subscription:
      return t.t(personal ? `AccountDelete.personalSubscription` : `AccountDelete.subscription`)
    case AccountDeletionBlockReason.PlanEnding:
      return blocker.endsAt
        ? t.t(personal ? `AccountDelete.personalEnding` : `AccountDelete.planEnding`, {
          day: format.utc().date(blocker.endsAt, `long`),
        })
        : t.t(personal ? `AccountDelete.personalEndingPeriod` : `AccountDelete.planEndingPeriod`)
  }
}

export interface AccountDeleteProps {
  /** Two-factor sign-in is on: the dialog asks for a code as well as the password. */
  twoFactor: boolean
  /**
   * What stops deletion, in API order, or `null` while the check is in progress.
   * The dialog shows either this list or the form, never both.
   */
  blockers: readonly AccountDeletionBlocker[] | null
  values: AccountDeleteValues
  onValueChange: (field: keyof AccountDeleteValues, value: string) => void
  /** Focus moves to the first field with a message each time the app passes a new object. */
  errors: AccountDeleteErrors
  pending: boolean
  /** The dialog opened: the app reads the blockers again. */
  onOpen?: () => void
  /** The person closed the dialog: the app drops what was typed and its errors. */
  onCancel?: () => void
  onDelete?: () => void
  /**
   * Set for an account with no password: the dialog asks for no password, and confirms with a
   * provider sign-in a moment ago instead. Until there is one it shows the way to it and no form.
   */
  providerProof?: ProviderProof | null
  /**
   * Whether the card says to download a copy of the data first, with a link to the export; left
   * out, it does. `false` while files are off, since there is no export to download.
   */
  exportLink?: boolean
  navigate?: Navigate
}

/**
 * The profile's "Delete account" section: a settings list with one row, "Delete my
 * account". Its dialog lists what stops the deletion or asks for
 * the password (and the one-time code when two-factor is on) and says what happens next. An
 * account with no password signs in with its provider again in place of the password.
 */
export function AccountDelete(
  {
    twoFactor,
    blockers,
    values,
    onValueChange,
    errors,
    pending,
    onOpen,
    onCancel,
    onDelete,
    providerProof,
    exportLink = true,
    navigate,
  }: AccountDeleteProps,
): JSX.Element {
  const [open, setOpen] = useState(false)
  const t = useAppText()
  const password = useRef<HTMLInputElement>(null)
  const otp = useRef<HTMLInputElement>(null)
  const close = () => {
    setOpen(false)
    onCancel?.()
  }

  // A refused submit lands the person on the field to fix.
  useEffect(() => {
    if (errors.password) password.current?.focus()
    else if (errors.otp) otp.current?.focus()
  }, [errors])

  return (
    // The profile's last section, on a page of its own: a settings list like any other section's.
    // The nav item and the button's danger text say it is dangerous.
    <div data-e2e="danger-zone">
      <SettingList>
        <SettingRow
          label={t.t(`AccountDelete.title`)}
          value={
            <span class="flex flex-col gap-1">
              <span>{t.t(`AccountDelete.summary`, { count: ACCOUNT_DELETION_GRACE_DAYS })}</span>
              {exportLink && (
                <span>
                  <Rich
                    parts={t.parts(`AccountDelete.copyFirst`)}
                    tags={{
                      link: (text) => (
                        <Link
                          href={`${profilePath("account")}#${DATA_EXPORT_ANCHOR}`}
                          navigate={navigate}
                          class="pc-link"
                          data-e2e="account-delete-export-link"
                        >
                          {text}
                        </Link>
                      ),
                    }}
                  />
                </span>
              )}
            </span>
          }
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              class={`${TOUCH_TARGET} text-danger`}
              id={ACCOUNT_DELETE_BUTTON_ID}
              data-e2e="account-delete-open"
              onClick={() => {
                setOpen(true)
                onOpen?.()
              }}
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
        title={t.t(`AccountDelete.title`)}
        cancelLabel={t.t(`EmailScreen.close`)}
        tone="danger"
        dataE2E="account-delete-dialog"
      >
        {blockers === null
          ? <p class="text-sm text-muted" role="status">{t.t(`AccountDelete.checking`)}</p>
          : blockers.length > 0
          ? <BlockerList blockers={blockers} navigate={navigate} onClose={close} />
          : providerProof && !providerProof.fresh
          ? (
            <Stack>
              <ProviderProofNotice proof={providerProof} next={profilePath("danger-zone")} />
              <DialogActions>
                <Button type="button" variant="ghost" onClick={close}>
                  {t.t(`EmailScreen.close`)}
                </Button>
              </DialogActions>
            </Stack>
          )
          : (
            <ScreenForm pending={pending} onSubmit={onDelete}>
              <Stack>
                <p class="text-sm text-muted">
                  {t.t(`AccountDelete.explain`, { count: ACCOUNT_DELETION_GRACE_DAYS })}
                </p>
                {providerProof
                  ? <ProviderProofNotice proof={providerProof} next={profilePath("danger-zone")} />
                  : (
                    <Field
                      id="account-delete-password"
                      label={t.t(`SignInMethods.password`)}
                      error={errors.password}
                      required
                    >
                      <Input
                        ref={password}
                        data-e2e="account-delete-password"
                        name="password"
                        type="password"
                        autocomplete="current-password"
                        value={values.password}
                        onInput={(e) => onValueChange("password", e.currentTarget.value)}
                        required
                      />
                    </Field>
                  )}
                {twoFactor && (
                  <Field
                    id="account-delete-otp"
                    label={t.t(`ProfileSecurity.codeFromAuthenticator`)}
                    error={errors.otp}
                    required
                  >
                    <Input
                      ref={otp}
                      data-e2e="account-delete-otp"
                      name="otp"
                      inputMode="numeric"
                      autocomplete="one-time-code"
                      value={values.otp}
                      onInput={(e) => onValueChange("otp", e.currentTarget.value)}
                      required
                    />
                  </Field>
                )}
                <ErrorState message={errors.form} />
                <DialogActions>
                  <Button type="button" variant="ghost" onClick={close}>
                    {t.t(`EmailScreen.cancel`)}
                  </Button>
                  <Button
                    type="submit"
                    variant="danger"
                    data-e2e="account-delete-submit"
                    busy={pending}
                    busyLabel={t.t(`AccountDelete.deleting`)}
                  >
                    {t.t(`AccountDelete.title`)}
                  </Button>
                </DialogActions>
              </Stack>
            </ScreenForm>
          )}
      </Modal>
    </div>
  )
}

/**
 * Only groups link to Members or Billing. Where the screens may not sell, omit Billing links.
 */
function BlockerList(
  { blockers, navigate, onClose }: {
    blockers: readonly AccountDeletionBlocker[]
    navigate?: Navigate
    onClose: () => void
  },
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  const selling = useSelling()
  return (
    <Stack>
      <p class="text-sm text-muted">{t.t(`AccountDelete.blocked`)}</p>
      <ul class="flex flex-col gap-3" data-e2e="account-delete-blockers">
        {blockers.map((blocker) => {
          const members = blocker.reason === AccountDeletionBlockReason.Members
          const id = blocker.groupId ?? "personal"
          const name = blocker.groupId === null
            ? t.t(`AccountDelete.personalPlan`)
            : <bdi translate={false}>{blocker.name}</bdi>
          return (
            <li key={id} class="flex flex-col gap-1">
              {blocker.groupId !== null && (members || selling)
                ? (
                  <Link
                    href={members
                      ? GROUP_PATHS.members(blocker.groupId)
                      : GROUP_PATHS.billing(blocker.groupId)}
                    navigate={navigate}
                    class="pc-link inline-flex min-h-11 items-center self-start font-medium wrap-anywhere sm:min-h-9"
                    data-e2e={`account-delete-blocker-${id}`}
                  >
                    {name}
                  </Link>
                )
                : (
                  <span
                    class="font-medium wrap-anywhere"
                    data-e2e={`account-delete-blocker-${id}`}
                  >
                    {name}
                  </span>
                )}
              <span class="text-sm text-muted">{blockerHint(t, blocker, format)}</span>
            </li>
          )
        })}
      </ul>
      <DialogActions>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t.t(`EmailScreen.close`)}
        </Button>
      </DialogActions>
    </Stack>
  )
}
