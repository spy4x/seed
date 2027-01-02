import { useEffect, useRef, useState } from "preact/hooks"
import { downloadResponseAsFile } from "@spy4x/platform/browser/download"
import { Redirect, useLocation, useSearch } from "wouter-preact"
import {
  PROFILE_FAILURES,
  type ProfileFieldErrors,
  ProfileScreen,
  type ProfileValues,
  type TotpEnrolment,
} from "@ui/profile/profile-screen.tsx"
import {
  isProfileSection,
  profilePath,
  type ProfileSectionId,
  SCREEN_PATHS,
} from "@ui/shell/progressive.tsx"
import { TwoFactorProof } from "@ui/auth/two-factor.ts"
import { useAppText } from "@ui/shell/i18n.ts"
import {
  changePassword,
  endOtherSessions,
  endSession,
  listSessions,
  setPassword,
  totpConnectFinish,
  totpConnectStart,
  totpDisconnect,
} from "../state/auth.ts"
import { currentSignIn, sessionState } from "../state/session.ts"
import { emailStore } from "../state/email.ts"
import { signInReviewStore } from "../state/sign-in-review.ts"
import { profileStore } from "../state/profile.ts"
import { toasts } from "../state/toasts.ts"
import {
  authOTPSchema,
  authPasswordChangeSchema,
  authPasswordSchema,
  authPasswordSetSchema,
  DataExportStatus,
  hasPasswordAddress,
  NAME_MAX_LENGTH,
  PictureState,
  pictureUrl,
  shownPictureId,
  UserMFAStatus,
  userProfileBaseSchema,
} from "@domain/identity"
import { leaveGuard } from "../state/leave.ts"
import { messageText } from "@ui/shell/message.ts"
import { rowName, tokenMessage } from "@ui/tokens/api-tokens.tsx"
import { credentialsName } from "@ui/tokens/app-credentials.tsx"
import { SESSIONS_FAILURE } from "@ui/profile/signed-in-devices.tsx"
import { SIGN_IN_METHODS_FAILURE, signInMethodName } from "@ui/auth/sign-in-methods.tsx"
import { apiTokensHttp, createApiTokensStore } from "../state/api-tokens.ts"
import { appCredentialsHttp, createAppCredentialsStore } from "../state/app-credentials.ts"
import { demoMode, demoSignUpUrl, siteOrigin } from "../state/demo.ts"
import { apiDocsHref } from "./api-docs-href.ts"
import { createDataExportStore, DATA_EXPORT_DOWNLOAD_PATH } from "../state/data-export.ts"
import { notificationsStore } from "../state/notifications.ts"
import { createPictureStore, pictureCalls } from "../state/profile-picture.ts"
import { createTelegramStore, telegramHttp } from "../state/telegram.ts"
import { weeklyDigestStore } from "../state/weekly-digest.ts"
import { passwordChangedMessage } from "./password-changed-message.ts"
import { isProviderProofFresh, withPasskeyProof } from "./provider-proof-fresh.ts"
import { supportsPasskeys } from "@spy4x/platform/browser/passkey"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { providerProofOf } from "@ui/auth/provider-proof.tsx"
import { createDevicesStore } from "../state/devices.ts"
import { createSignInMethodsStore } from "../state/sign-in-methods.ts"
import { filesOn, localReads, notesOn } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { usePreferencesProps } from "./preferences-props.ts"
import { useProfileAnchors, useProfileNotices } from "./profile-anchors.ts"
import { useProfileDeletion } from "./profile-deletion.ts"
import { useProfileEmail } from "./profile-email.ts"
import { useProfilePush } from "./profile-push.ts"
import { PROFILE_CODE_MISSING, refusedFields } from "./profile-validation.ts"

/** Shown under a refused first or last name: empty, too long or holding a hidden character. */
const NAME_INVALID = `ProfileView.nameInvalid`

/** Adding a passkey needs the server: the card says so while the device is offline. */
const network = createOnlineStatus()

/**
 * Wires `ProfileScreen` to this app's session store, the auth calls, the e-mail store and the push
 * endpoints, for `/profile` and `/profile/<section>`. Holds what the user types, what is in flight
 * and what failed; the screen only draws it. An address with no such section goes back to
 * `/profile`.
 */
export function ProfileView({ section }: { section?: string }) {
  if (section !== undefined && !isProfileSection(section)) {
    return <Redirect to={SCREEN_PATHS.profile} replace />
  }
  return <ProfileSections key={sessionState.value.user?.id} section={section} />
}

function ProfileSections({ section }: { section?: ProfileSectionId }) {
  const [path, navigate] = useLocation()
  const search = useSearch()
  const mounted = useRef(true)
  const onApiTokens = useRef(section === `api-tokens`)
  onApiTokens.current = section === `api-tokens`
  useEffect(() => () => {
    mounted.current = false
    onApiTokens.current = false
  }, [])
  const session = sessionState.value
  const preferences = usePreferencesProps()
  const t = useAppText()
  const [values, setValues] = useState<ProfileValues>({
    firstName: session.user?.firstName || ``,
    lastName: session.user?.lastName || ``,
    currentPassword: ``,
    newPassword: ``,
    passwordOtp: ``,
    otp: ``,
    totpPassword: ``,
    twoFactorProof: ``,
  })
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({})
  const [profileError, setProfileError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [totpError, setTotpError] = useState<string | null>(null)
  const [busyProfile, setBusyProfile] = useState(false)
  const [busyPassword, setBusyPassword] = useState(false)
  const [totpBusy, setTotpBusy] = useState(false)
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null)
  const [signOutOthers, setSignOutOthers] = useState(true)
  // Both lists are kept on the device and shown, with their time, when the server is unreachable.
  const [devices] = useState(() => createDevicesStore(listSessions, localReads))
  const [devicesBusy, setDevicesBusy] = useState(false)
  const [methods] = useState(() => createSignInMethodsStore())
  useEffect(() => methods.dispose, [])
  const [passkeysSupported] = useState(() => supportsPasskeys())
  const online = network.online.value
  const [tokens] = useState(() => createApiTokensStore(apiTokensHttp, localReads))
  const [credentials] = useState(() => createAppCredentialsStore(appCredentialsHttp, localReads))
  const [dataExport] = useState(() => createDataExportStore())
  const [picture] = useState(() => createPictureStore(pictureCalls))
  const [telegram] = useState(() =>
    createTelegramStore(telegramHttp, {
      onLinked: () => {
        // A review of the ways in that still waits lists the chat too.
        void signInReviewStore.refresh()
        toasts.success({
          title: t.t(`ProfileView.telegramLinked`),
          body: t.t(`ProfileView.telegramLinkedBody`),
          dataE2E: `telegram-linked`,
        })
      },
    })
  )
  const weeklyDigest = weeklyDigestStore
  // The wait for the bot stops with the page.
  useEffect(() => () => telegram.closeCode(), [])
  const groups = groupsStore.groups.value
  const exportPreparing = dataExport.current.value?.status === DataExportStatus.Preparing

  const providerProofFresh = isProviderProofFresh(methods.providerProofUntil.value)
  /** Set when the account has no password: what confirms its deletion in place of one. */
  const providerProof = withPasskeyProof(
    providerProofOf(methods.methods.value, providerProofFresh, methods.emailLink.value),
    methods,
  )

  const push = useProfilePush(session.user?.id, session.isMfaRequired)
  const emailChange = useProfileEmail({ hasProviderProof: Boolean(providerProof), navigate })
  const deletion = useProfileDeletion({
    user: session.user,
    hasProviderProof: Boolean(providerProof),
    onProviderProofStale: () => void methods.load(),
    navigate,
  })

  // An account with no password and no proven address: a first password would be refused, so its
  // dialog says the address comes first. Unknown status shows the form; the API decides.
  const emailStatus = emailStore.status.value
  const passwordNeedsEmail = providerProof && emailStatus && !hasPasswordAddress(emailStatus)
    ? { pending: emailStatus.pending }
    : null

  /** Reads the signed-in devices again; a failure shows above the list and keeps the old one. */
  const loadDevices = () => devices.load()

  const setValue = (field: keyof ProfileValues, value: string) =>
    setValues((current) => ({ ...current, [field]: value }))

  useEffect(() => {
    setValues((current) => ({
      ...current,
      firstName: session.user?.firstName || ``,
      lastName: session.user?.lastName || ``,
    }))
  }, [session.user?.firstName, session.user?.lastName])

  useEffect(() => {
    if (!session.user || session.isMfaRequired) return
    // A change made in another tab reaches this page as a hint that runs the same read.
    void profileStore.refresh().catch(() => {})
    void emailStore.refresh()
    void loadDevices()
    void methods.load()
    void tokens.load()
    void credentials.load()
    // With files off the export answers `FILES_OFF`: its row is not drawn, so nothing to read.
    if (filesOn()) void dataExport.load()
    void telegram.load()
    void weeklyDigest.open()
    return () => weeklyDigest.close()
    // Answering the review above the page may remove methods and sign devices out.
  }, [session.user?.id, session.isMfaRequired, signInReviewStore.review.value === null])

  // While the file is prepared: the inbox notice the worker writes moves the bell's count, which
  // reads the export again; a slow read every half minute covers a page without its socket.
  const unread = notificationsStore.unreadCount.value
  useEffect(() => {
    if (exportPreparing) void dataExport.load()
  }, [unread])
  useEffect(() => {
    if (!exportPreparing) return
    const timer = setInterval(() => void dataExport.load(), 30_000)
    return () => clearInterval(timer)
  }, [exportPreparing])

  const devicesRead = devices.sessions.value !== null || devices.error.value !== null
  const anchorsReady = section === `account`
    ? dataExport.current.value !== undefined
    : section === `security`
    ? devicesRead
    : section === `danger-zone`
  useProfileAnchors(anchorsReady)
  useProfileNotices(path, search, navigate)

  /** Unlinks one method. When this device signed in with it, the page reloads signed out. */
  const unlinkMethod = async (methodId: number, password?: string) => {
    // Named before the list is read again without it.
    const method = methods.methods.value?.find((candidate) => candidate.id === methodId)
    const result = await methods.unlink(methodId, password)
    if (result === `signed-out`) {
      location.href = SCREEN_PATHS.signIn
      return
    }
    if (result === `failed`) return
    // The devices that signed in with it were signed out.
    void loadDevices()
    void signInReviewStore.refresh()
    toasts.success({
      title: method
        ? t.t(`ProfileView.unlinked`, { method: signInMethodName(t, method.kind) })
        : t.t(`ProfileView.methodUnlinked`),
      body: t.t(`ProfileView.unlinkedBody`),
      dataE2E: `sign-in-method-unlinked`,
    })
  }

  /** Runs one sign-out of other devices, then reads the list again. */
  const endDevices = async (
    end: () => Promise<{ ok: boolean; error?: string }>,
    body: string,
  ) => {
    devices.error.value = null
    setDevicesBusy(true)
    let result
    try {
      result = await end()
    } finally {
      setDevicesBusy(false)
    }
    await loadDevices()
    if (!result.ok) {
      devices.error.value = result.error || t.t(SESSIONS_FAILURE)
      return
    }
    toasts.success({ title: t.t(`ProfileView.signedOut`), body, dataE2E: `sessions-ended` })
  }

  /**
   * Checks the values with the schema the API checks them with. Each refused field gets its message
   * under it, and the call is not made; `false` means the form has something to fix.
   */
  const fieldsPass = (problems: ProfileFieldErrors | null): boolean => {
    setFieldErrors(problems ?? {})
    return problems === null
  }

  const submitProfile = async () => {
    setProfileError(null)
    const { firstName, lastName } = values
    const refused = refusedFields(t, userProfileBaseSchema, { firstName, lastName })
    // The schema's message is English; each refused name gets the translated one instead.
    const nameInvalid = t.t(NAME_INVALID, { max: NAME_MAX_LENGTH })
    if (refused) { for (const field of Object.keys(refused)) refused[field] = nameInvalid }
    if (!fieldsPass(refused)) return
    setBusyProfile(true)
    const result = await profileStore.saveProfile(values.firstName, values.lastName)
    setBusyProfile(false)
    if (!result.ok) {
      setProfileError(result.error || t.t(PROFILE_FAILURES.profile))
      return
    }
    toasts.success({
      title: t.t(`ProfileView.profileSaved`),
      body: t.t(`ProfileView.profileSavedBody`),
      dataE2E: `profile-saved`,
    })
  }

  const submitPassword = async () => {
    setPasswordError(null)
    const problems = refusedFields(t, authPasswordChangeSchema, {
      password: values.currentPassword,
      newPassword: values.newPassword,
    })
    // The API calls the current password `password`; the form's field is `currentPassword`.
    const { password: currentPassword, ...rest } = problems ?? {}
    if (!fieldsPass(problems && { currentPassword, ...rest })) return
    setBusyPassword(true)
    let result
    try {
      result = await changePassword(values.currentPassword, values.newPassword, signOutOthers)
    } finally {
      setBusyPassword(false)
    }
    if (!result.ok) {
      setPasswordError(result.error || t.t(PROFILE_FAILURES.password))
      return
    }
    setValues((current) => ({ ...current, currentPassword: ``, newPassword: `` }))
    setSignOutOthers(true)
    // The change ends this device's session too and opens a new one: the list changes either way.
    void loadDevices()
    // The change revoked every API token of the person: the list is read again.
    if (result.revokedTokens) void tokens.load()
    toasts.success({
      title: t.t(`ProfileView.passwordChanged`),
      body: passwordChangedMessage(t, signOutOthers, result.revokedTokens ?? 0),
      dataE2E: `password-saved`,
    })
  }

  /** The first password of an account that has none. The list of sign-in methods gains it. */
  const submitFirstPassword = async () => {
    setPasswordError(null)
    // With two-factor on the server asks for the code too; the dialog shows its field then.
    const twoFactor = session.user?.mfa === UserMFAStatus.CONFIGURED
    const problems: ProfileFieldErrors = {
      ...refusedFields(t, authPasswordSetSchema, { newPassword: values.newPassword }),
    }
    if (twoFactor && !/^[0-9]{6}$/.test(values.passwordOtp)) {
      problems.passwordOtp = t.t(PROFILE_CODE_MISSING)
    }
    if (!fieldsPass(Object.keys(problems).length > 0 ? problems : null)) return
    setBusyPassword(true)
    let result
    try {
      result = await setPassword(
        values.newPassword,
        twoFactor ? values.passwordOtp : undefined,
      )
      // The refusal is set in the same render that ends the wait: the dialog closes on a wait that
      // ends without an error, so an error set after the read below came too late.
      if (!result.ok) setPasswordError(result.error || t.t(PROFILE_FAILURES.passwordSet))
    } finally {
      setBusyPassword(false)
    }
    // Read again either way: a refusal may mean the provider sign-in is no longer recent.
    await methods.load()
    if (!result.ok) return
    setValues((current) => ({ ...current, newPassword: ``, passwordOtp: `` }))
    toasts.success({
      title: t.t(`ProfileView.passwordSet`),
      body: t.t(`ProfileView.passwordSetBody`),
      dataE2E: `password-set`,
    })
  }

  /**
   * Starts the set-up after the "Turn on" dialog: with the password, or for an account with none
   * after its provider sign-in a moment ago, as the deletion asks.
   */
  const startTotp = async () => {
    setTotpError(null)
    const password = providerProof ? undefined : values.totpPassword
    if (password !== undefined) {
      const problem = refusedFields(t, authPasswordSchema, { password })?.password
      if (!fieldsPass(problem ? { totpPassword: problem } : null)) return
    }
    setTotpBusy(true)
    let result
    try {
      result = await totpConnectStart(password)
    } finally {
      setTotpBusy(false)
    }
    if (!result.ok) {
      setTotpError(result.error)
      // A refusal may mean the provider sign-in is no longer recent: the dialog then says so.
      if (providerProof) void methods.load()
      return
    }
    setValue(`totpPassword`, ``)
    setEnrolment({ qrcode: result.qrcode, secret: result.secret })
  }

  const finishTotp = async () => {
    setTotpError(null)
    if (!fieldsPass(refusedFields(t, authOTPSchema, { otp: values.otp }))) return
    setTotpBusy(true)
    let result
    try {
      result = await totpConnectFinish(values.otp)
    } finally {
      setTotpBusy(false)
    }
    if (!result.ok) {
      setTotpError(result.error || t.t(PROFILE_FAILURES.totpFinish))
      return
    }
    setEnrolment(null)
    setValue(`otp`, ``)
    return result.recoveryCodes
  }

  const disableTotp = async (proof: TwoFactorProof) => {
    setTotpError(null)
    const typed = values.twoFactorProof
    let body: Parameters<typeof totpDisconnect>[0]
    let problems: string | undefined
    switch (proof) {
      case TwoFactorProof.Code:
        body = { otp: typed }
        problems = refusedFields(t, authOTPSchema, body)?.otp
        break
      case TwoFactorProof.Password:
        body = { password: typed }
        problems = refusedFields(t, authPasswordSchema, body)?.password
        break
      case TwoFactorProof.Passkey:
        // The server checks the recent sign-in on this session.
        body = {}
        break
    }
    if (!fieldsPass(problems ? { twoFactorProof: problems } : null)) return
    setTotpBusy(true)
    let result
    try {
      result = await totpDisconnect(body)
    } finally {
      setTotpBusy(false)
    }
    if (!result.ok) {
      setTotpError(result.error || t.t(PROFILE_FAILURES.totpDisable))
      return
    }
    setValue(`twoFactorProof`, ``)
  }

  return (
    <ProfileScreen
      demo={demoMode.value}
      signUpUrl={demoSignUpUrl.value}
      section={section ?? null}
      user={session.user}
      guest={deletion.guest}
      emailChange={emailChange}
      openEmailCode={new URLSearchParams(search).has(`verify`)}
      openEmailAddress={new URLSearchParams(search).has(`email`)}
      // The ask has done its job once the dialog is open: a reload must not open it again.
      onEmailOpened={() => navigate(path, { replace: true })}
      onSetPassword={submitFirstPassword}
      passwordNeedsEmail={passwordNeedsEmail}
      onAddEmail={() => navigate(`${profilePath(`account`)}?email`)}
      onEnterEmailCode={() => navigate(`${profilePath(`account`)}?verify`)}
      providerProofFresh={providerProofFresh}
      providerProof={providerProof}
      isMfaRequired={session.isMfaRequired}
      email={emailStore.status.value}
      onRetryEmail={emailStore.loadFailed.value ? () => void emailStore.refresh() : undefined}
      values={values}
      onValueChange={setValue}
      errors={{
        fields: fieldErrors,
        profile: profileError,
        password: passwordError,
        totp: totpError,
        push: push.error,
      }}
      pending={{ profile: busyProfile, password: busyPassword, totp: totpBusy, push: push.busy }}
      enrolment={enrolment}
      pushDevices={profileStore.pushDevices.value}
      currentPushDevice={push.device}
      pushSubscribed={push.subscribed}
      onSaveProfile={submitProfile}
      onCancelProfile={() => {
        setProfileError(null)
        setFieldErrors(({ firstName: _first, lastName: _last, ...rest }) => rest)
        setValues((current) => ({
          ...current,
          firstName: session.user?.firstName || ``,
          lastName: session.user?.lastName || ``,
        }))
      }}
      onChangePassword={submitPassword}
      onCancelPassword={() => {
        setPasswordError(null)
        setFieldErrors(({ currentPassword: _current, newPassword: _new, ...rest }) => rest)
        setValues((current) => ({ ...current, currentPassword: ``, newPassword: `` }))
        setSignOutOthers(true)
      }}
      signOutOthers={signOutOthers}
      onSignOutOthersChange={setSignOutOthers}
      preferences={preferences}
      methods={{
        methods: methods.methods.value,
        emailLink: methods.emailLink.value,
        available: methods.available.value,
        pending: methods.pending.value,
        error: methods.error.value === `` ? { key: SIGN_IN_METHODS_FAILURE } : methods.error.value,
        loadError: methods.loadError.value,
        loading: methods.loading.value,
        onRetry: () => void methods.load(),
        onLink: (provider, password) => void methods.link(provider, password),
        onUnlink: (id, password) => void unlinkMethod(id, password),
        passkeysSupported,
        online,
        passkeyStatus: methods.passkeyStatus.value,
        onAddPasskey: (password) => void methods.addPasskey(password),
        onRenamePasskey: (id, name) => methods.renamePasskey(id, name),
      }}
      devices={{
        sessions: devices.sessions.value,
        pending: devicesBusy,
        error: devices.error.value === `` ? t.t(SESSIONS_FAILURE) : devices.error.value,
        savedAt: devices.savedAt.value,
        onEnd: (id) => void endDevices(() => endSession(id), t.t(`ProfileView.deviceSignedOut`)),
        onEndOthers: () => void endDevices(endOtherSessions, t.t(`ProfileView.othersSignedOut`)),
      }}
      apiTokens={{
        tokens: tokens.tokens.value,
        savedAt: tokens.savedAt.value,
        credentials: {
          credentials: credentials.credentials.value,
          error: credentials.errors.value.list,
          savedAt: credentials.savedAt.value,
          deletingIds: credentials.deletingIds.value,
          deleteFailures: credentials.deleteFailures.value,
          onDelete: (one) => {
            if (credentials.deletingIds.value.has(one.id)) return
            const signIn = currentSignIn()
            const name = credentialsName(one, credentials.credentials.value ?? [])
            void credentials.remove(one).then((deleted) => {
              if (currentSignIn() !== signIn) return
              // The app's access ended with its credentials, so its row must go too, also when they
              // turn out to be deleted already.
              if (mounted.current) void tokens.load()
              if (deleted) {
                toasts.success({
                  title: t.t(`ProfileView.credentialsDeleted`),
                  body: t.t(`ProfileView.credentialsDeletedBody`, { name }),
                  dataE2E: `app-credentials-deleted`,
                })
              } else if (!onApiTokens.current) {
                const failure = credentials.deleteFailures.value.find((f) => f.id === one.id)
                if (failure && failure.message !== null) {
                  toasts.error({
                    title: ``,
                    body: t.t(`AppCredentials.deleteFailed`, {
                      name: failure.name,
                      reason: messageText(t, failure.message) ?? ``,
                    }),
                    duration: 0,
                    action: {
                      label: t.t(`ApprovalPage.openTokens`),
                      onAction: () =>
                        leaveGuard.navigate(() => navigate(profilePath(`api-tokens`))),
                    },
                    dataE2E: `app-credentials-delete-failed`,
                  })
                }
              }
            })
          },
        },
        // While the groups are read the opener shows: the create page says when there is none.
        canCreate: groups.length > 0 || groupsStore.loading.value,
        error: tokens.errors.value.list,
        revokingIds: tokens.revokingIds.value,
        revokeFailures: tokens.revokeFailures.value,
        navigate,
        docsHref: apiDocsHref(siteOrigin.value, notesOn()),
        onRevoke: (token) => {
          if (tokens.revokingIds.value.has(token.id)) return
          const signIn = currentSignIn()
          const name = rowName(token, tokens.tokens.value ?? [])
          void tokens.revoke(token).then((revoked) => {
            if (currentSignIn() !== signIn) return
            if (revoked) {
              toasts.success({
                title: t.t(token.app ? `ProfileView.appRevoked` : `ProfileView.tokenRevoked`),
                body: token.app
                  ? t.t(`ProfileView.appRevokedBody`, { app: name })
                  : t.t(`ProfileView.tokenRevokedBody`, { name }),
                dataE2E: `api-token-revoked`,
              })
            } else if (!onApiTokens.current) {
              const failure = tokens.revokeFailures.value.find((f) => f.id === token.id)
              if (failure && failure.message !== null) {
                toasts.error({
                  title: ``,
                  body: t.t(`ApiTokens.revokeFailed`, {
                    name: failure.name,
                    reason: tokenMessage(t, failure.message) ?? ``,
                  }),
                  duration: 0,
                  action: {
                    label: t.t(`ApprovalPage.openTokens`),
                    onAction: () => leaveGuard.navigate(() => navigate(profilePath(`api-tokens`))),
                  },
                  dataE2E: `api-token-revoke-failed`,
                })
              }
            }
          })
        },
      }}
      onStartTotp={startTotp}
      onCancelStartTotp={() => {
        setTotpError(null)
        setFieldErrors(({ totpPassword: _password, ...rest }) => rest)
        setValue(`totpPassword`, ``)
      }}
      onFinishTotp={finishTotp}
      onDownloadCodes={async (codes) => {
        try {
          await downloadResponseAsFile(new Response(codes.join(`\n`)), `recovery-codes.txt`)
        } catch {
          toasts.error({ body: t.t(`ProfileExport.failed`) })
        }
      }}
      onCancelTotp={() => {
        setEnrolment(null)
        setTotpError(null)
        setValue(`otp`, ``)
      }}
      onDisableTotp={disableTotp}
      onCancelDisableTotp={() => {
        setTotpError(null)
        setFieldErrors(({ twoFactorProof: _proof, ...rest }) => rest)
        setValue(`twoFactorProof`, ``)
      }}
      onRegisterPush={push.register}
      onRemovePush={push.remove}
      // With files off neither row is drawn: a picture or an export could only fail.
      picture={filesOn()
        ? {
          name: [session.user?.firstName, session.user?.lastName].filter(Boolean).join(` `) ||
            emailStore.status.value?.email || ``,
          src: picture.preview.value ?? pictureUrl(shownPictureId(session.user)),
          hasPicture: Boolean(session.user?.pictureId),
          state: session.user?.pictureState === PictureState.Preparing
            ? `preparing`
            : session.user?.pictureState === PictureState.Refused
            ? `refused`
            : null,
          status: picture.status.value,
          error: picture.error.value,
          announcement: picture.announcement.value,
          onChoose: (file) => void picture.choose(file),
          onReject: picture.reject,
          onRemove: () => void picture.remove(),
        }
        : undefined}
      dataExport={filesOn()
        ? {
          exportState: dataExport.current.value,
          pending: dataExport.pending.value,
          error: dataExport.error.value,
          onRequest: () => void dataExport.request(),
          notes: notesOn(),
          downloadHref: DATA_EXPORT_DOWNLOAD_PATH,
        }
        : undefined}
      weeklyDigest={{
        value: weeklyDigest.state.value,
        error: weeklyDigest.error.value,
        pending: weeklyDigest.pending.value,
        onSave: (setting) => void weeklyDigest.save(setting),
      }}
      telegram={{
        status: telegram.status.value,
        code: telegram.code.value,
        error: telegram.error.value,
        pending: telegram.pending.value,
        onLink: () => void telegram.link(),
        onCloseCode: telegram.closeCode,
        onUnlink: () => void telegram.unlink().then(() => signInReviewStore.refresh()),
      }}
      accountDeletion={deletion.accountDeletion}
      navigate={navigate}
    />
  )
}
