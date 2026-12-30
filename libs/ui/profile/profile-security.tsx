import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { encodeBase64 } from "@std/encoding"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { SettingGroup, SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { useSucceeded } from "@spy4x/preact-ui/use-succeeded"
import { UserMFAStatus } from "@domain/identity"
import { profilePath, ScreenForm } from "../shell/progressive.tsx"
import type {
  ProfileErrors,
  ProfilePending,
  ProfileScreenProps,
  ProfileValues,
  TotpEnrolment,
} from "./profile-screen.tsx"
import { type ProviderProof, ProviderProofNotice } from "../auth/provider-proof.tsx"
import { SignedInDevices, type SignedInDevicesProps } from "./signed-in-devices.tsx"
import { SignInMethods, type SignInMethodsProps } from "../auth/sign-in-methods.tsx"
import { TwoFactorProof, twoFactorProof, TwoFactorStep, twoFactorStep } from "../auth/two-factor.ts"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAppText } from "../shell/i18n.ts"

/** The fields of this section in the order it shows them: focus goes to the first with an error. */
const FIELD_ORDER = [
  "currentPassword",
  "newPassword",
  "passwordOtp",
  "totpPassword",
  "otp",
  "twoFactorProof",
] as const satisfies readonly (keyof ProfileValues)[]

/** The id of "Turn off" two-factor, which the palette's "Turn off two-factor sign-in" presses. */
export const TOTP_DISABLE_BUTTON_ID = "totp-disable"

/** Where a provider sign-in started from this section returns to. */
const HERE = profilePath("security")

/** What {@link SecuritySection} takes. */
export interface SecuritySectionProps {
  mfa: UserMFAStatus
  values: ProfileValues
  onValueChange: (field: keyof ProfileValues, value: string) => void
  errors: ProfileErrors
  pending: ProfilePending
  enrolment: TotpEnrolment | null
  /**
   * The ways in of an account with no password ("Google", "a passkey"), or `null` for an account
   * with one, or while the sign-in methods are not known.
   */
  providerOnly: string | null
  /** What an account with no password confirms a first password and two-factor with. */
  providerProof: ProviderProof | null
  /**
   * Set while an account with no password has no proven address, so a first password would be
   * refused: the "Set a password" dialog says an address comes first instead of its form.
   * `pending` is the address that waits for its code, or `null` when there is none.
   */
  passwordNeedsEmail?: { pending: string | null } | null
  /** "Add email" in that dialog: the app opens the address step of the Account section. */
  onAddEmail?: () => void
  /** "Verify email" in that dialog: the app opens the code step of the Account section. */
  onEnterEmailCode?: () => void
  onChangePassword?: () => void
  onSetPassword?: () => void
  onCancelPassword?: () => void
  signOutOthers: boolean
  onSignOutOthersChange?: (signOutOthers: boolean) => void
  /** "Ways to sign in", the password's row included. Without it the password has a row alone. */
  methods?: SignInMethodsProps
  /** "Signed-in devices", last. Without it the section has none. */
  devices?: SignedInDevicesProps
  onStartTotp?: () => void
  onCancelStartTotp?: () => void
  onFinishTotp?: ProfileScreenProps["onFinishTotp"]
  onDownloadCodes?: ProfileScreenProps["onDownloadCodes"]
  onCancelTotp?: () => void
  onDisableTotp?: (proof: TwoFactorProof) => void
  onCancelDisableTotp?: () => void
}

/**
 * The profile's "Sign-in and security" section: the ways to sign in, the password among them with
 * "Change" (or "Set" for an account with none), two-factor sign-in, and the signed-in devices. Each
 * change opens a dialog that asks for the password first, or for an account with no password a
 * sign-in with its provider a moment ago; turning two-factor off asks for the password or, without
 * one, a code from the authenticator app.
 */
export function SecuritySection(props: SecuritySectionProps): JSX.Element {
  const {
    mfa,
    values,
    onValueChange,
    errors,
    pending,
    enrolment,
    providerOnly,
    providerProof,
    passwordNeedsEmail,
    signOutOthers,
    onSignOutOthersChange,
    methods,
    devices,
  } = props
  const step = twoFactorStep(mfa, enrolment !== null)
  const t = useAppText()
  const hidden = (text: string) => <span class="sr-only">{text}</span>
  const cancel = t.t(`EmailScreen.cancel`)
  const close = t.t(`EmailScreen.close`)
  const [confirmingDisable, setConfirmingDisable] = useState<"typed" | "passkey" | null>(null)
  const canUsePasskey = providerOnly !== null &&
    methods?.methods?.some((method) => method.kind === "passkey")
  const proof = twoFactorProof(
    providerOnly !== null,
    canUsePasskey && confirmingDisable === "passkey",
  )
  const fieldRefs = {
    currentPassword: useRef<HTMLInputElement>(null),
    newPassword: useRef<HTMLInputElement>(null),
    passwordOtp: useRef<HTMLInputElement>(null),
    totpPassword: useRef<HTMLInputElement>(null),
    otp: useRef<HTMLInputElement>(null),
    twoFactorProof: useRef<HTMLInputElement>(null),
  }
  const enableButton = useRef<HTMLButtonElement>(null)
  const disableButton = useRef<HTMLButtonElement>(null)
  // This section unmounts on navigation or a change of account. Never keep codes in a store.
  const [codes, setCodes] = useState<string[]>()
  const codesHeading = useRef<HTMLHeadingElement>(null)
  const [changingPassword, setChangingPassword] = useState(false)
  const addEmailButton = useRef<HTMLButtonElement>(null)
  const [confirmingEnable, setConfirmingEnable] = useState(false)
  const cancelPassword = () => {
    setChangingPassword(false)
    props.onCancelPassword?.()
  }
  const cancelEnable = () => {
    setConfirmingEnable(false)
    props.onCancelStartTotp?.()
  }
  const cancelDisable = () => {
    setConfirmingDisable(null)
    props.onCancelDisableTotp?.()
  }

  useSucceeded(
    pending.password,
    Boolean(errors.password || errors.fields.currentPassword || errors.fields.newPassword),
    () => setChangingPassword(false),
  )
  useSucceeded(
    pending.totp,
    Boolean(errors.totp || errors.fields.twoFactorProof || errors.fields.totpPassword),
    () => {
      setConfirmingEnable(false)
      setConfirmingDisable(null)
    },
  )

  // A failed submit lands the person on the field to fix.
  useEffect(() => {
    const first = FIELD_ORDER.find((field) => errors.fields[field])
    if (first) fieldRefs[first].current?.focus()
  }, [errors.fields])

  // Two-factor shows one control per step; when the step changes, focus moves to the new control
  // instead of being lost with the old one. The first render moves nothing.
  const savingCodes = step === TwoFactorStep.Disable && codes
  const shownStep = useRef(step)
  useEffect(() => {
    if (savingCodes) {
      const heading = codesHeading.current
      heading?.focus()
      // A page in the back-forward cache stays mounted.
      const page = heading?.ownerDocument.defaultView
      const forget = () => setCodes(undefined)
      page?.addEventListener("pagehide", forget)
      return () => page?.removeEventListener("pagehide", forget)
    }
    if (step === TwoFactorStep.Enable) setCodes(undefined)
    if (shownStep.current === step) return
    shownStep.current = step
    if (step === TwoFactorStep.Enable) enableButton.current?.focus()
    if (step === TwoFactorStep.Confirm) fieldRefs.otp.current?.focus()
    if (step === TwoFactorStep.Disable) disableButton.current?.focus()
  }, [step, savingCodes])

  // Only for an account with no password: one with a password changes it and needs no address.
  const needsEmail = providerProof ? passwordNeedsEmail : null
  // The way to the address is the dialog's one next step: it takes focus. The effect waits a
  // microtask, as the New note dialog's does: it runs before `Modal` shows the dialog.
  const needsEmailShown = changingPassword && needsEmail ? needsEmail.pending ?? `` : null
  useEffect(() => {
    if (needsEmailShown === null) return
    let live = true
    queueMicrotask(() => live && addEmailButton.current?.focus())
    return () => {
      live = false
    }
  }, [needsEmailShown])
  const qrSrc = enrolment?.qrcode ? svgToDataUrl(enrolment.qrcode) : null
  const passwordAction = (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      class={TOUCH_TARGET}
      data-e2e="password-open"
      onClick={() => setChangingPassword(true)}
    >
      <Rich
        parts={t.parts(
          providerProof
            ? `ProfileSecurity.setPasswordHidden`
            : `ProfileSecurity.changePasswordHidden`,
        )}
        tags={{ hidden }}
      />
    </Button>
  )
  const noPassword = (
    <span data-e2e="password-none">
      {t.t(`ProfileSecurity.noPassword`, { names: providerOnly ?? `` })}
    </span>
  )

  return (
    <>
      {methods
        ? (
          <SignInMethods
            {...methods}
            providerProof={providerProof}
            password={{ action: passwordAction, none: noPassword }}
          />
        )
        : (
          <SettingList>
            <SettingRow
              label={t.t(`SignInMethods.password`)}
              dataE2E="sign-in-method-password"
              value={providerOnly === null ? t.t(`ProfileSecurity.passwordAsked`) : noPassword}
              action={passwordAction}
            />
          </SettingList>
        )}

      <SettingGroup
        title={t.t(`ProfileSecurity.twoFactor`)}
        description={t.t(`ProfileSecurity.twoFactorText`)}
        dataE2E="two-factor"
      >
        <SettingList>
          <SettingRow
            label={t.t(`ProfileSecurity.app`)}
            dataE2E="totp-row"
            value={step === TwoFactorStep.Disable
              ? (
                <span class="flex flex-wrap items-center gap-2">
                  <Badge text={t.t(`ProfileSecurity.on`)} tone="success" variant="outline" />
                  {t.t(`ProfileSecurity.onText`)}
                </span>
              )
              : t.t(`ProfileSecurity.off`)}
            action={step === TwoFactorStep.Disable
              ? (
                <Button
                  ref={disableButton}
                  type="button"
                  variant="ghost"
                  size="sm"
                  class={TOUCH_TARGET}
                  id={TOTP_DISABLE_BUTTON_ID}
                  data-e2e="totp-disable"
                  disabled={pending.totp}
                  onClick={() => setConfirmingDisable("typed")}
                >
                  <Rich parts={t.parts(`ProfileSecurity.turnOffHidden`)} tags={{ hidden }} />
                </Button>
              )
              : (
                <Button
                  ref={enableButton}
                  type="button"
                  variant="secondary"
                  size="sm"
                  class={TOUCH_TARGET}
                  data-e2e="totp-start"
                  disabled={pending.totp}
                  onClick={() => setConfirmingEnable(true)}
                >
                  <Rich parts={t.parts(`ProfileSecurity.turnOnHidden`)} tags={{ hidden }} />
                </Button>
              )}
          />
        </SettingList>
        {savingCodes && (
          <Stack data-e2e="recovery-codes">
            <h3 ref={codesHeading} tabIndex={-1} data-e2e="recovery-heading" class="font-semibold">
              {t.t(`ProfileSecurity.saveCodes`)}
            </h3>
            <p class="text-sm text-muted">{t.t(`ProfileSecurity.codesHint`)}</p>
            <ul dir="ltr" translate={false} class="grid select-text gap-2 sm:grid-cols-2">
              {savingCodes.map((code) => (
                <li key={code}>
                  <code class="font-mono wrap-anywhere">{code}</code>
                </li>
              ))}
            </ul>
            <div class="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                class="min-h-11 whitespace-normal"
                data-e2e="download-codes"
                onClick={() => props.onDownloadCodes?.(savingCodes)}
              >
                {t.t(`ProfileSecurity.downloadCodes`)}
              </Button>
              <Button
                type="button"
                class="min-h-11 whitespace-normal"
                data-e2e="saved-codes"
                onClick={() => {
                  setCodes(undefined)
                  disableButton.current?.focus()
                }}
              >
                {t.t(`ProfileSecurity.savedCodes`)}
              </Button>
            </div>
          </Stack>
        )}
        {step !== TwoFactorStep.Confirm && !confirmingEnable && !confirmingDisable && (
          <ErrorState message={errors.totp} />
        )}
      </SettingGroup>

      {devices && <SignedInDevices {...devices} />}

      <Modal
        open={changingPassword}
        onClose={cancelPassword}
        title={t.t(providerProof ? `ProfileSecurity.setTitle` : `ProfileSecurity.changeTitle`)}
        cancelLabel={close}
        dataE2E="password-dialog"
        ariaDescribedBy={needsEmail ? `password-needs-email` : undefined}
      >
        {needsEmail
          ? (
            // Before the provider proof: nobody is sent to sign in again for a password that
            // would be refused.
            <Stack>
              <p id="password-needs-email" class="text-sm text-muted">
                {needsEmail.pending === null ? t.t(`ProfileSecurity.setNeedsEmail`) : (
                  <Rich
                    parts={t.parts(`ProfileSecurity.setNeedsCode`, { email: needsEmail.pending })}
                    tags={{
                      // An address reads left to right, also inside Arabic text.
                      email: (text) => (
                        <bdi dir="ltr" class="wrap-anywhere" translate={false}>{text}</bdi>
                      ),
                    }}
                  />
                )}
              </p>
              <DialogActions>
                <Button type="button" variant="ghost" onClick={cancelPassword}>{close}</Button>
                <Button
                  type="button"
                  ref={addEmailButton}
                  data-e2e="password-add-email"
                  autofocus
                  onClick={() => {
                    // Closed first: the app moves to the Account section, whose dialog takes over.
                    setChangingPassword(false)
                    if (needsEmail.pending === null) props.onAddEmail?.()
                    else props.onEnterEmailCode?.()
                  }}
                >
                  {t.t(
                    needsEmail.pending === null ? `ProfileSecurity.addEmail` : `EmailScreen.verify`,
                  )}
                </Button>
              </DialogActions>
            </Stack>
          )
          : providerProof && !providerProof.fresh
          ? (
            <Stack>
              <ProviderProofNotice proof={providerProof} next={HERE} />
              <DialogActions>
                <Button type="button" variant="ghost" onClick={cancelPassword}>{close}</Button>
              </DialogActions>
            </Stack>
          )
          : (
            <ScreenForm
              pending={pending.password}
              onSubmit={providerProof ? props.onSetPassword : props.onChangePassword}
            >
              <Stack>
                {providerProof
                  ? (
                    <>
                      <p class="text-sm text-muted">
                        {t.t(`ProfileSecurity.setText`)}
                      </p>
                      <ProviderProofNotice proof={providerProof} next={HERE} />
                    </>
                  )
                  : (
                    <Field
                      id="password-current"
                      label={t.t(`EmailScreen.currentPassword`)}
                      error={errors.fields.currentPassword}
                      required
                    >
                      <Input
                        ref={fieldRefs.currentPassword}
                        data-e2e="password-current"
                        name="password"
                        type="password"
                        autocomplete="current-password"
                        value={values.currentPassword}
                        onInput={(e) => onValueChange("currentPassword", e.currentTarget.value)}
                        required
                      />
                    </Field>
                  )}
                <Field
                  id="password-new"
                  label={t.t(`PasswordResetScreen.newPassword`)}
                  error={errors.fields.newPassword}
                  required
                >
                  <Input
                    ref={fieldRefs.newPassword}
                    data-e2e="password-new"
                    name="newPassword"
                    type="password"
                    autocomplete="new-password"
                    value={values.newPassword}
                    onInput={(e) => onValueChange("newPassword", e.currentTarget.value)}
                    required
                  />
                </Field>
                {providerProof && mfa === UserMFAStatus.CONFIGURED && (
                  // The password could turn two-factor off, so it costs the code too.
                  <Field
                    id="password-otp"
                    label={t.t(`ProfileSecurity.codeFromAuthenticator`)}
                    error={errors.fields.passwordOtp}
                    required
                  >
                    <Input
                      ref={fieldRefs.passwordOtp}
                      data-e2e="password-otp"
                      name="otp"
                      inputMode="numeric"
                      autocomplete="one-time-code"
                      value={values.passwordOtp}
                      onInput={(e) => onValueChange("passwordOtp", e.currentTarget.value)}
                      required
                    />
                  </Field>
                )}
                {onSignOutOthersChange && !providerProof && (
                  // The row is the 44 px target: the whole label ticks the box.
                  <div class="flex min-h-11 items-center">
                    <Checkbox
                      name="signOutOthers"
                      value="true"
                      data-e2e="password-sign-out-others"
                      checked={signOutOthers}
                      onChange={(e) => onSignOutOthersChange(e.currentTarget.checked)}
                    >
                      {t.t(`SignedInDevices.signOutOthers`)}
                    </Checkbox>
                  </div>
                )}
                <ErrorState message={errors.password} />
                <DialogActions>
                  <Button type="button" variant="ghost" onClick={cancelPassword}>
                    {cancel}
                  </Button>
                  <Button
                    type="submit"
                    data-e2e="password-save"
                    busy={pending.password}
                    busyLabel={t.t(`ProfileSecurity.updating`)}
                  >
                    {t.t(
                      providerProof ? `ProfileSecurity.setButton` : `ProfileSecurity.changeTitle`,
                    )}
                  </Button>
                </DialogActions>
              </Stack>
            </ScreenForm>
          )}
      </Modal>

      <Modal
        open={confirmingEnable && step === TwoFactorStep.Enable}
        onClose={cancelEnable}
        title={t.t(`ProfileSecurity.turnOnTitle`)}
        cancelLabel={close}
        dataE2E="totp-start-confirm"
      >
        {providerProof && !providerProof.fresh
          ? (
            <Stack>
              <ProviderProofNotice proof={providerProof} next={HERE} />
              <DialogActions>
                <Button type="button" variant="ghost" onClick={cancelEnable}>{close}</Button>
              </DialogActions>
            </Stack>
          )
          : (
            <ScreenForm pending={pending.totp} onSubmit={props.onStartTotp}>
              <Stack>
                <p class="text-sm text-muted">
                  {t.t(
                    providerProof ? `ProfileSecurity.turnOnText` : `ProfileSecurity.turnOnPassword`,
                  )}
                </p>
                {providerProof ? <ProviderProofNotice proof={providerProof} next={HERE} /> : (
                  <Field
                    id="totp-start-password"
                    label={t.t(`SignInMethods.password`)}
                    error={errors.fields.totpPassword}
                    required
                  >
                    <Input
                      ref={fieldRefs.totpPassword}
                      data-e2e="totp-start-password"
                      name="password"
                      type="password"
                      autocomplete="current-password"
                      value={values.totpPassword}
                      onInput={(e) => onValueChange("totpPassword", e.currentTarget.value)}
                      required
                    />
                  </Field>
                )}
                <ErrorState message={errors.totp} />
                <DialogActions>
                  <Button type="button" variant="ghost" onClick={cancelEnable}>
                    {cancel}
                  </Button>
                  <Button
                    type="submit"
                    data-e2e="totp-start-submit"
                    busy={pending.totp}
                    busyLabel={t.t(`ProfileSecurity.preparing`)}
                  >
                    {t.t(`AuthScreen.continue`)}
                  </Button>
                </DialogActions>
              </Stack>
            </ScreenForm>
          )}
      </Modal>

      {step === TwoFactorStep.Confirm && (
        <Modal
          open
          onClose={() => props.onCancelTotp?.()}
          title={t.t(`ProfileSecurity.turnOnTitle`)}
          cancelLabel={close}
          dataE2E="totp-dialog"
        >
          <ScreenForm
            pending={pending.totp}
            onSubmit={async () => setCodes(await props.onFinishTotp?.())}
          >
            <Stack>
              <p class="text-sm text-muted">
                {t.t(`ProfileSecurity.scan`)}
              </p>
              {qrSrc && (
                <div class="self-center rounded-lg border border-subtle bg-white p-3">
                  <img src={qrSrc} alt={t.t(`ProfileSecurity.qr`)} class="size-40" />
                </div>
              )}
              <p class="text-xs text-muted break-all">
                <Rich
                  parts={t.parts(`ProfileSecurity.key`, { key: enrolment?.secret ?? `` })}
                  tags={{
                    key: (text) => (
                      <code class="font-mono" translate={false} data-e2e="totp-secret">
                        <bdi>{text}</bdi>
                      </code>
                    ),
                  }}
                />
              </p>
              <Field
                id="totp-connect-otp"
                label={t.t(`ProfileSecurity.codeFromApp`)}
                error={errors.fields.otp}
                required
              >
                <Input
                  ref={fieldRefs.otp}
                  data-e2e="totp-connect-otp"
                  name="otp"
                  inputMode="numeric"
                  autocomplete="one-time-code"
                  value={values.otp}
                  onInput={(e) => onValueChange("otp", e.currentTarget.value)}
                  required
                />
              </Field>
              <ErrorState message={errors.totp} />
              <DialogActions>
                <Button type="button" variant="ghost" onClick={() => props.onCancelTotp?.()}>
                  {cancel}
                </Button>
                <Button
                  type="submit"
                  data-e2e="totp-connect-finish"
                  busy={pending.totp}
                  busyLabel={t.t(`ProfileSecurity.turningOn`)}
                >
                  {t.t(`ProfileSecurity.turnOn`)}
                </Button>
              </DialogActions>
            </Stack>
          </ScreenForm>
        </Modal>
      )}

      <Modal
        open={confirmingDisable !== null && step === TwoFactorStep.Disable}
        onClose={cancelDisable}
        title={t.t(`ProfileSecurity.turnOffTitle`)}
        cancelLabel={close}
        tone="danger"
        dataE2E="totp-disable-confirm"
      >
        <ScreenForm pending={pending.totp} onSubmit={() => props.onDisableTotp?.(proof)}>
          <Stack>
            <p class="text-sm text-muted">
              {t.t(
                proof === TwoFactorProof.Passkey
                  ? `ProfileSecurity.turnOffWarning`
                  : proof === TwoFactorProof.Code
                  ? `ProfileSecurity.turnOffCode`
                  : `ProfileSecurity.turnOffPassword`,
              )}
            </p>
            {canUsePasskey && (
              <div class="flex min-h-11 items-center">
                <Checkbox
                  name="usePasskey"
                  value="true"
                  data-e2e="totp-disable-passkey"
                  checked={proof === TwoFactorProof.Passkey}
                  onChange={(event) => {
                    setConfirmingDisable(event.currentTarget.checked ? "passkey" : "typed")
                    props.onCancelDisableTotp?.()
                  }}
                >
                  {t.t(`ProfileSecurity.usePasskey`)}
                </Checkbox>
              </div>
            )}
            {proof === TwoFactorProof.Passkey
              ? <p class="text-sm text-muted">{t.t(`ProfileSecurity.passkeyRetry`)}</p>
              : (
                <Field
                  id="totp-disable-proof"
                  label={t.t(
                    proof === TwoFactorProof.Code
                      ? `ProfileSecurity.codeFromApp`
                      : `SignInMethods.password`,
                  )}
                  error={errors.fields.twoFactorProof}
                  required
                >
                  {proof === TwoFactorProof.Code
                    ? (
                      <Input
                        ref={fieldRefs.twoFactorProof}
                        data-e2e="totp-disable-proof"
                        name="otp"
                        inputMode="numeric"
                        autocomplete="one-time-code"
                        value={values.twoFactorProof}
                        onInput={(e) => onValueChange("twoFactorProof", e.currentTarget.value)}
                        required
                      />
                    )
                    : (
                      <Input
                        ref={fieldRefs.twoFactorProof}
                        data-e2e="totp-disable-proof"
                        name="password"
                        type="password"
                        autocomplete="current-password"
                        value={values.twoFactorProof}
                        onInput={(e) => onValueChange("twoFactorProof", e.currentTarget.value)}
                        required
                      />
                    )}
                </Field>
              )}
            <ErrorState message={errors.totp} />
            <DialogActions>
              <Button type="button" variant="ghost" onClick={cancelDisable}>
                {cancel}
              </Button>
              <Button
                type="submit"
                variant="danger"
                data-e2e="totp-disable-submit"
                busy={pending.totp}
                busyLabel={t.t(`ProfileSecurity.turningOff`)}
              >
                {t.t(`ProfileSecurity.turnOff`)}
              </Button>
            </DialogActions>
          </Stack>
        </ScreenForm>
      </Modal>
    </>
  )
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${encodeBase64(new TextEncoder().encode(svg))}`
}
