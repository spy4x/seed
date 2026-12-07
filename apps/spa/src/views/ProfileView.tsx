import { useEffect, useState } from "preact/hooks"
import { Redirect, useLocation, useSearch } from "wouter-preact"
import { decodeBase64Url } from "@std/encoding"
import {
  PROFILE_FAILURES,
  type ProfileFieldErrors,
  ProfileScreen,
  type ProfileValues,
  type TotpEnrolment,
} from "@ui/profile-screen.tsx"
import type { AccountDeleteErrors, AccountDeleteValues } from "@ui/account-delete.tsx"
import { EMAIL_FAILURES, type EmailMessages, type EmailValues } from "@ui/email-screen.tsx"
import {
  isProfileSection,
  profilePath,
  type ProfileSectionId,
  SCREEN_PATHS,
} from "@ui/progressive.tsx"
import { TwoFactorProof } from "@ui/two-factor.ts"
import { OAUTH_NOTICE_KEYS, say } from "@ui/message.ts"
import { useAppText } from "@ui/i18n.ts"
import {
  changePassword,
  deleteAccount,
  endOtherSessions,
  endSession,
  listSessions,
  readAccountDeletionBlockers,
  setPassword,
  totpConnectFinish,
  totpConnectStart,
  totpDisconnect,
} from "../state/auth.ts"
import { deleteGuestAccount, isGuestSession } from "../state/guest.ts"
import { guestRefusal } from "../state/guest-refusal.ts"
import { sessionState } from "../state/session.ts"
import { emailStore } from "../state/email.ts"
import { apiFetch } from "../state/api.ts"
import { profileStore } from "../state/profile.ts"
import { toasts } from "../state/toasts.ts"
import type { PushSubscribeRequest } from "@spy4x/platform/model"
import { validate } from "@spy4x/validation"
import {
  accountDeleteSchema,
  type AccountDeletionBlocker,
  authOTPSchema,
  authPasswordChangeSchema,
  authPasswordSchema,
  authPasswordSetSchema,
  emailToVerify,
  hasPasswordAddress,
  NAME_MAX_LENGTH,
  OAUTH_NOTICE_PARAM,
  oauthNotice,
  UserMFAStatus,
  userProfileBaseSchema,
} from "@domain/identity"
import type { PushPublicKeyResponse } from "@domain/identity"
import { SESSIONS_FAILURE } from "@ui/signed-in-devices.tsx"
import { SIGN_IN_METHODS_FAILURE, signInMethodName } from "@ui/sign-in-methods.tsx"
import { apiTokensHttp, createApiTokensStore } from "../state/api-tokens.ts"
import { siteOrigin } from "../state/demo.ts"
import { apiDocsHref } from "./api-docs-href.ts"
import { createDataExportStore, DATA_EXPORT_DOWNLOAD_PATH } from "../state/data-export.ts"
import { notificationsStore } from "../state/notifications.ts"
import { DataExportStatus, PictureState, pictureUrl, shownPictureId } from "@domain/identity"
import { DATA_EXPORT_ANCHOR } from "@ui/profile-export.tsx"
import { PICTURE_BUTTON_ID } from "@ui/profile-picture.tsx"
import { ACCOUNT_DELETE_BUTTON_ID } from "@ui/account-delete.tsx"
import { TOTP_DISABLE_BUTTON_ID } from "@ui/profile-security.tsx"
import { END_OTHERS_BUTTON_ID } from "@ui/signed-in-devices.tsx"
import { createPictureStore, pictureCalls } from "../state/profile-picture.ts"
import { createTelegramStore, telegramHttp } from "../state/telegram.ts"
import { passwordChangedMessage } from "./password-changed-message.ts"
import { isProviderProofFresh, withPasskeyProof } from "./provider-proof-fresh.ts"
import { supportsPasskeys } from "@spy4x/platform/browser/passkey"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { providerProofOf } from "@ui/provider-proof.tsx"
import { createDevicesStore } from "../state/devices.ts"
import { createSignInMethodsStore } from "../state/sign-in-methods.ts"
import { filesOn, localReads, notesOn } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { currentPushDevice, hasPushSubscription, pushDeviceId } from "../state/push-device.ts"
import { preferencesState } from "../state/preferences.ts"
import { usePreferencesProps } from "./preferences-props.ts"

const NO_DELETE_VALUES: AccountDeleteValues = { password: "", otp: "" }
const NO_EMAIL_VALUES: EmailValues = { code: "", email: "", password: "" }
const NO_EMAIL_MESSAGES: EmailMessages = { verify: null, send: null, change: null }
const NO_DELETE_ERRORS: AccountDeleteErrors = { form: null }
const CODE_MISSING = `ProfileView.codeMissing`
/** Shown under a refused first or last name: empty, too long or holding a hidden character. */
const NAME_INVALID = `ProfileView.nameInvalid`

/** Adding a passkey needs the server: the card says so while the device is offline. */
const network = createOnlineStatus()

/**
 * The controls a `#<id>` on a profile address lands on, by id, and whether each is pressed too.
 * Pressing only ever opens a confirmation or the file chooser; none acts by itself. Any other hash
 * is ignored, and so is an id the open section does not draw.
 */
const PROFILE_ANCHORS: ReadonlyMap<string, boolean> = new Map([
  [DATA_EXPORT_ANCHOR, false],
  [PICTURE_BUTTON_ID, true],
  [ACCOUNT_DELETE_BUTTON_ID, true],
  [TOTP_DISABLE_BUTTON_ID, true],
  [END_OTHERS_BUTTON_ID, true],
])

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
  return <ProfileSections section={section} />
}

function ProfileSections({ section }: { section?: ProfileSectionId }) {
  const [path, navigate] = useLocation()
  const search = useSearch()
  const session = sessionState.value
  const preferences = usePreferencesProps()
  const t = useAppText()
  const [emailValues, setEmailValues] = useState(NO_EMAIL_VALUES)
  const [emailErrors, setEmailErrors] = useState(NO_EMAIL_MESSAGES)
  const [emailSendNotice, setEmailSendNotice] = useState<string | null>(null)
  const [emailPending, setEmailPending] = useState({ verify: false, send: false, change: false })
  const [values, setValues] = useState<ProfileValues>({
    firstName: session.user?.firstName || "",
    lastName: session.user?.lastName || "",
    currentPassword: "",
    newPassword: "",
    passwordOtp: "",
    otp: "",
    totpPassword: "",
    twoFactorProof: "",
  })
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({})
  const [profileError, setProfileError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [totpError, setTotpError] = useState<string | null>(null)
  const [busyProfile, setBusyProfile] = useState(false)
  const [busyPassword, setBusyPassword] = useState(false)
  const [totpBusy, setTotpBusy] = useState(false)
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null)
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null)
  const [pushError, setPushError] = useState<string | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushDevice, setPushDevice] = useState(currentPushDevice)
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [deleteValues, setDeleteValues] = useState(NO_DELETE_VALUES)
  const [deleteErrors, setDeleteErrors] = useState(NO_DELETE_ERRORS)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [blockers, setBlockers] = useState<AccountDeletionBlocker[] | null>(null)
  const [signOutOthers, setSignOutOthers] = useState(true)
  const [guestDeleteError, setGuestDeleteError] = useState<string | null>(null)
  // Both lists are kept on the device and shown, with their time, when the server is unreachable.
  const [devices] = useState(() => createDevicesStore(listSessions, localReads))
  const [devicesBusy, setDevicesBusy] = useState(false)
  const [methods] = useState(() => createSignInMethodsStore())
  const [passkeysSupported] = useState(() => supportsPasskeys())
  const online = network.online.value
  const [tokens] = useState(() => createApiTokensStore(apiTokensHttp, localReads))
  const [dataExport] = useState(() => createDataExportStore())
  const [picture] = useState(() => createPictureStore(pictureCalls))
  const [telegram] = useState(() =>
    createTelegramStore(telegramHttp, {
      onLinked: () =>
        toasts.success({
          title: t.t(`ProfileView.telegramLinked`),
          body: t.t(`ProfileView.telegramLinkedBody`),
          dataE2E: "telegram-linked",
        }),
    })
  )
  // The wait for the bot stops with the page.
  useEffect(() => () => telegram.closeCode(), [])
  // Whether this browser still holds its subscription, asked again whenever the list changes.
  useEffect(() => void hasPushSubscription().then(setPushSubscribed), [
    profileStore.pushDevices.value,
  ])
  const groups = groupsStore.groups.value
  const exportPreparing = dataExport.current.value?.status === DataExportStatus.Preparing

  const providerProofFresh = isProviderProofFresh(methods.providerProofUntil.value)
  /** Set when the account has no password: what confirms its deletion in place of one. */
  const providerProof = withPasskeyProof(
    providerProofOf(methods.methods.value, providerProofFresh, methods.emailLink.value),
    methods,
  )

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
      firstName: session.user?.firstName || "",
      lastName: session.user?.lastName || "",
    }))
  }, [session.user?.firstName, session.user?.lastName])

  useEffect(() => {
    if (!session.user || session.isMfaRequired) return
    // A change made in another tab reaches this page as a hint that runs the same read.
    void profileStore.refresh().catch(() => {})
    void emailStore.refresh()
    // Without the key no device can be added: the push section says so rather than offering a
    // button that does nothing.
    const pushUnavailable = () => setPushError(t.t(PROFILE_FAILURES.pushUnavailable))
    apiFetch<PushPublicKeyResponse>("/api/push/public-key").then((res) => {
      if (res.ok) setPushPublicKey(res.data.publicKey)
      else pushUnavailable()
    }, pushUnavailable)
    void loadDevices()
    void methods.load()
    void tokens.load()
    // With files off the export answers `FILES_OFF`: its row is not drawn, so nothing to read.
    if (filesOn()) void dataExport.load()
    void telegram.load()
  }, [session.user?.id, session.isMfaRequired])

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

  // `/profile/<section>#<id>` (the delete section's link, the palette) lands on that control, once
  // the section has drawn it; a button `PROFILE_ANCHORS` marks is pressed too, so its dialog opens.
  // The router's own navigations fire `pushState`, so the palette's command lands here even when
  // the section is already open. A section that has not drawn the control (no other device to
  // sign out) keeps the focus on its heading. Each navigation is a new object, so the same command
  // picked twice lands twice. Once acted on, it is dropped, from the address too, so neither a
  // later render nor a return to this history entry acts again.
  const [anchor, setAnchor] = useState(() => ({ id: location.hash.slice(1) }))
  useEffect(() => {
    const note = () => setAnchor({ id: location.hash.slice(1) })
    addEventListener("pushState", note)
    addEventListener("hashchange", note)
    return () => {
      removeEventListener("pushState", note)
      removeEventListener("hashchange", note)
    }
  }, [])
  const devicesRead = devices.sessions.value !== null || devices.error.value !== null
  const anchorsReady = section === "account"
    ? dataExport.current.value !== undefined
    : section === "security"
    ? devicesRead
    : section === "danger-zone"
  useEffect(() => {
    const press = PROFILE_ANCHORS.get(anchor.id)
    if (!anchorsReady || press === undefined) return
    // The settings layout focuses a newly shown section's heading in an effect of this same render.
    // Preact runs a render's effects in one batch, in an order that changes when a component was
    // already waiting from an earlier render, so the press waits for the batch to end. Pressed
    // before that (the `pushState` listener once did), the dialog took the heading as the place
    // to give the focus back to.
    const timer = setTimeout(() => {
      setAnchor({ id: `` })
      history.replaceState(history.state, ``, location.pathname + location.search)
      const control = document.getElementById(anchor.id)
      control?.focus()
      // Focused first: the dialog gives the focus back to it when it closes.
      if (press) control?.click()
    }, 0)
    return () => clearTimeout(timer)
  }, [anchor, anchorsReady])

  // A link started here comes back from the provider with `?oauth=`: say how it ended, once.
  // A switch from a guest account lands here with `?moved=`, the groups that came along.
  useEffect(() => {
    const query = new URLSearchParams(search)
    const moved = Number(query.get("moved"))
    if (query.has("moved")) {
      toasts.success({
        title: t.t(`ProfileView.switched`),
        body: moved > 0
          ? t.t(`ProfileView.switchedMoved`, { count: moved })
          : t.t(`ProfileView.switchedDeleted`),
        dataE2E: "guest-switched",
      })
      navigate(SCREEN_PATHS.profile, { replace: true })
      return
    }
    const notice = oauthNotice(query.get(OAUTH_NOTICE_PARAM))
    if (!notice) return
    const toast = { body: t.t(OAUTH_NOTICE_KEYS[notice]), dataE2E: `sign-in-method-${notice}` }
    if (notice === "linked") toasts.success({ title: t.t(`ProfileView.methodLinked`), ...toast })
    else if (notice === "link-exists") {
      toasts.info({ title: t.t(`ProfileView.methodAlreadyLinked`), ...toast })
    } else toasts.error({ title: t.t(`ProfileView.methodNotLinked`), ...toast })
    navigate(path, { replace: true })
  }, [search])

  /** Unlinks one method. When this device signed in with it, the page reloads signed out. */
  const unlinkMethod = async (methodId: number, password?: string) => {
    // Named before the list is read again without it.
    const method = methods.methods.value?.find((candidate) => candidate.id === methodId)
    const result = await methods.unlink(methodId, password)
    if (result === "signed-out") {
      location.href = SCREEN_PATHS.signIn
      return
    }
    if (result === "failed") return
    // The devices that signed in with it were signed out.
    void loadDevices()
    toasts.success({
      title: method
        ? t.t(`ProfileView.unlinked`, { method: signInMethodName(t, method.kind) })
        : t.t(`ProfileView.methodUnlinked`),
      body: t.t(`ProfileView.unlinkedBody`),
      dataE2E: "sign-in-method-unlinked",
    })
  }

  /** Runs one sign-out of other devices, then reads the list again. */
  const endDevices = async (
    end: () => Promise<{ ok: boolean; error?: string }>,
    body: string,
  ) => {
    devices.error.value = null
    setDevicesBusy(true)
    const result = await end()
    setDevicesBusy(false)
    await loadDevices()
    if (!result.ok) {
      devices.error.value = result.error || t.t(SESSIONS_FAILURE)
      return
    }
    toasts.success({ title: t.t(`ProfileView.signedOut`), body, dataE2E: "sessions-ended" })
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
    const refused = refusedFields(userProfileBaseSchema, { firstName, lastName })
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
      dataE2E: "profile-saved",
    })
  }

  const submitPassword = async () => {
    setPasswordError(null)
    const problems = refusedFields(authPasswordChangeSchema, {
      password: values.currentPassword,
      newPassword: values.newPassword,
    })
    // The API calls the current password `password`; the form's field is `currentPassword`.
    const { password: currentPassword, ...rest } = problems ?? {}
    if (!fieldsPass(problems && { currentPassword, ...rest })) return
    setBusyPassword(true)
    const result = await changePassword(values.currentPassword, values.newPassword, signOutOthers)
    setBusyPassword(false)
    if (!result.ok) {
      setPasswordError(result.error || t.t(PROFILE_FAILURES.password))
      return
    }
    setValues((current) => ({ ...current, currentPassword: "", newPassword: "" }))
    setSignOutOthers(true)
    // The change ends this device's session too and opens a new one: the list changes either way.
    void loadDevices()
    // The change revoked every API token of the person: the list is read again.
    if (result.revokedTokens) void tokens.load()
    toasts.success({
      title: t.t(`ProfileView.passwordChanged`),
      body: passwordChangedMessage(t, signOutOthers, result.revokedTokens ?? 0),
      dataE2E: "password-saved",
    })
  }

  /** The first password of an account that has none. The list of sign-in methods gains it. */
  const submitFirstPassword = async () => {
    setPasswordError(null)
    // With two-factor on the server asks for the code too; the dialog shows its field then.
    const twoFactor = session.user?.mfa === UserMFAStatus.CONFIGURED
    const problems: ProfileFieldErrors = {
      ...refusedFields(authPasswordSetSchema, { newPassword: values.newPassword }),
    }
    if (twoFactor && !/^[0-9]{6}$/.test(values.passwordOtp)) {
      problems.passwordOtp = t.t(CODE_MISSING)
    }
    if (!fieldsPass(Object.keys(problems).length > 0 ? problems : null)) return
    setBusyPassword(true)
    const result = await setPassword(
      values.newPassword,
      twoFactor ? values.passwordOtp : undefined,
    )
    // The refusal is set in the same render that ends the wait: the dialog closes on a wait that
    // ends without an error, so an error set after the read below came too late.
    if (!result.ok) setPasswordError(result.error || t.t(PROFILE_FAILURES.passwordSet))
    setBusyPassword(false)
    // Read again either way: a refusal may mean the provider sign-in is no longer recent.
    await methods.load()
    if (!result.ok) return
    setValues((current) => ({ ...current, newPassword: "", passwordOtp: "" }))
    toasts.success({
      title: t.t(`ProfileView.passwordSet`),
      body: t.t(`ProfileView.passwordSetBody`),
      dataE2E: "password-set",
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
      const problem = refusedFields(authPasswordSchema, { password })?.password
      if (!fieldsPass(problem ? { totpPassword: problem } : null)) return
    }
    setTotpBusy(true)
    const result = await totpConnectStart(password)
    setTotpBusy(false)
    if (!result.ok) {
      setTotpError(result.error)
      // A refusal may mean the provider sign-in is no longer recent: the dialog then says so.
      if (providerProof) void methods.load()
      return
    }
    setValue("totpPassword", "")
    setEnrolment({ qrcode: result.qrcode, secret: result.secret })
  }

  const finishTotp = async () => {
    setTotpError(null)
    if (!fieldsPass(refusedFields(authOTPSchema, { otp: values.otp }))) return
    setTotpBusy(true)
    const result = await totpConnectFinish(values.otp)
    setTotpBusy(false)
    if (!result.ok) {
      setTotpError(result.error || t.t(PROFILE_FAILURES.totpFinish))
      return
    }
    setEnrolment(null)
    setValue("otp", "")
  }

  const disableTotp = async (proof: TwoFactorProof) => {
    setTotpError(null)
    const typed = values.twoFactorProof
    // The API calls them `password` and `otp`; the dialog has one field for either.
    const problems = proof === TwoFactorProof.Code
      ? refusedFields(authOTPSchema, { otp: typed })?.otp
      : refusedFields(authPasswordSchema, { password: typed })?.password
    if (!fieldsPass(problems ? { twoFactorProof: problems } : null)) return
    setTotpBusy(true)
    const result = await totpDisconnect(
      proof === TwoFactorProof.Code ? { otp: typed } : { password: typed },
    )
    setTotpBusy(false)
    if (!result.ok) {
      setTotpError(result.error || t.t(PROFILE_FAILURES.totpDisable))
      return
    }
    setValue("twoFactorProof", "")
  }

  const registerPush = async () => {
    // Before the browser asks for permission: the server refuses a guest's device anyway.
    if (isGuestSession()) {
      guestRefusal.value = "push"
      return
    }
    if (!pushPublicKey) return setPushError(t.t(PROFILE_FAILURES.pushUnavailable))
    setPushError(null)
    setPushBusy(true)
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeBase64Url(pushPublicKey),
      })
      const deviceId = pushDeviceId()
      setPushDevice(deviceId)
      const result = await profileStore.registerPush(deviceId, subscriptionToPayload(subscription))
      if (!result.ok) setPushError(result.error || t.t(PROFILE_FAILURES.push))
    } catch (_error) {
      setPushError(t.t(PROFILE_FAILURES.push))
    } finally {
      setPushBusy(false)
    }
  }

  const removePush = async (deviceId: string) => {
    setPushError(null)
    setPushBusy(true)
    const result = await profileStore.removePush(deviceId)
    setPushBusy(false)
    if (!result.ok) setPushError(result.error || t.t(PROFILE_FAILURES.pushRemove))
  }

  /** Runs one e-mail form's call: clears its message, marks it busy, then shows what came back. */
  const runEmail = async (
    form: keyof EmailMessages,
    call: () => ReturnType<typeof emailStore.send>,
    onDone: (message: string) => void,
  ) => {
    setEmailErrors((current) => ({ ...current, [form]: null }))
    setEmailPending((current) => ({ ...current, [form]: true }))
    const outcome = await call()
    setEmailPending((current) => ({ ...current, [form]: false }))
    if (!outcome.ok) {
      setEmailErrors((current) => ({
        ...current,
        [form]: outcome.error || t.t(EMAIL_FAILURES[form]),
      }))
      return
    }
    onDone(outcome.message)
  }

  /** Reads the groups that stop the deletion; a failed read shows the form, which checks again. */
  const loadBlockers = async () => {
    setBlockers(null)
    const result = await readAccountDeletionBlockers()
    setBlockers(result.ok ? result.blockers : [])
    if (!result.ok) setDeleteErrors({ form: result.error })
  }

  const submitDelete = async () => {
    const twoFactor = session.user?.mfa === UserMFAStatus.CONFIGURED
    const { otp } = deleteValues
    // An account with no password sends none: its provider sign-in a moment ago confirms it.
    const password = providerProof ? undefined : deleteValues.password
    // Left out, not `undefined`: the schema takes a missing password and refuses an empty one.
    const problems = refusedFields(accountDeleteSchema, {
      ...(password === undefined ? {} : { password }),
      ...(twoFactor && otp !== "" ? { otp } : {}),
    })
    const otpMissing = twoFactor && otp === ""
    if (problems || otpMissing) {
      setDeleteErrors({
        form: null,
        password: problems?.password,
        otp: otpMissing ? t.t(CODE_MISSING) : problems?.otp,
      })
      return
    }
    setDeleteErrors(NO_DELETE_ERRORS)
    setDeleteBusy(true)
    // Signed out on this page for signed-in people, the app would send the person to sign-in with
    // this page as next: the page moves to sign-in first.
    const leave = () => navigate(SCREEN_PATHS.signIn, { replace: true })
    const result = await deleteAccount(password, twoFactor ? otp : undefined, leave)
    setDeleteBusy(false)
    if (!result.ok) {
      if (result.blocked) await loadBlockers()
      else {
        setDeleteErrors({ form: result.error })
        // A refusal may mean the provider sign-in is no longer recent: the dialog then says so.
        if (providerProof) void methods.load()
      }
      return
    }
    toasts.success({
      title: t.t(`ProfileView.accountDeleted`),
      body: t.t(`ProfileView.accountDeletedBody`, {
        day: preferencesState.format.value.date(result.deleteAfter, "long"),
      }),
      dataE2E: "account-deleted",
    })
  }

  const submitGuestDelete = async (confirm: string) => {
    setGuestDeleteError(null)
    setDeleteBusy(true)
    const result = await deleteGuestAccount(confirm)
    setDeleteBusy(false)
    if (!result.ok) return setGuestDeleteError(say(t, result.error))
    navigate(SCREEN_PATHS.signUp, { replace: true })
    toasts.success({
      title: t.t(`ProfileView.guestDeleted`),
      body: t.t(`ProfileView.guestDeletedBody`),
      dataE2E: "guest-deleted",
    })
  }

  return (
    <ProfileScreen
      section={section ?? null}
      user={session.user}
      guest={isGuestSession(session.user)
        ? {
          pending: deleteBusy,
          error: guestDeleteError,
          onDelete: (confirm) => void submitGuestDelete(confirm),
        }
        : undefined}
      emailChange={{
        values: emailValues,
        onValueChange: (field, value) =>
          setEmailValues((current) => ({ ...current, [field]: value })),
        errors: emailErrors,
        notices: { send: emailSendNotice },
        pending: emailPending,
        onVerify: () =>
          void runEmail("verify", () => emailStore.verify(emailValues.code), () => {
            setEmailValues(NO_EMAIL_VALUES)
            setEmailSendNotice(null)
            toasts.success({
              title: t.t(`ProfileView.emailVerified`),
              body: t.t(`ProfileView.emailVerifiedBody`),
              dataE2E: "email-verified",
              // An account with no password came here from Set a password, which says to come back.
              action: providerProof
                ? {
                  label: t.t(`ProfileSecurity.setButton`),
                  onAction: () => navigate(profilePath("security")),
                  dataE2E: "email-verified-set-password",
                }
                : undefined,
            })
          }),
        onSend: () =>
          void runEmail(
            "send",
            () => emailStore.send(),
            // Message in the screen's words with the address the code went to: the API's message is
            // English only.
            () => {
              const status = emailStore.status.value
              setEmailSendNotice((status && emailToVerify(status)) ?? "")
            },
          ),
        onChange: () =>
          void runEmail(
            "change",
            () =>
              emailStore.change(
                emailValues.email,
                providerProof ? undefined : emailValues.password,
              ),
            () => {
              setEmailValues(NO_EMAIL_VALUES)
              setEmailSendNotice(null)
            },
          ),
        onClose: () => {
          setEmailValues(NO_EMAIL_VALUES)
          setEmailErrors(NO_EMAIL_MESSAGES)
          setEmailSendNotice(null)
        },
      }}
      openEmailCode={new URLSearchParams(search).has("verify")}
      openEmailAddress={new URLSearchParams(search).has("email")}
      // The ask has done its job once the dialog is open: a reload must not open it again.
      onEmailOpened={() => navigate(path, { replace: true })}
      onSetPassword={submitFirstPassword}
      passwordNeedsEmail={passwordNeedsEmail}
      onAddEmail={() => navigate(`${profilePath("account")}?email`)}
      onEnterEmailCode={() => navigate(`${profilePath("account")}?verify`)}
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
        push: pushError,
      }}
      pending={{ profile: busyProfile, password: busyPassword, totp: totpBusy, push: pushBusy }}
      enrolment={enrolment}
      pushDevices={profileStore.pushDevices.value}
      currentPushDevice={pushDevice}
      pushSubscribed={pushSubscribed}
      onSaveProfile={submitProfile}
      onCancelProfile={() => {
        setProfileError(null)
        setFieldErrors(({ firstName: _first, lastName: _last, ...rest }) => rest)
        setValues((current) => ({
          ...current,
          firstName: session.user?.firstName || "",
          lastName: session.user?.lastName || "",
        }))
      }}
      onChangePassword={submitPassword}
      onCancelPassword={() => {
        setPasswordError(null)
        setFieldErrors(({ currentPassword: _current, newPassword: _new, ...rest }) => rest)
        setValues((current) => ({ ...current, currentPassword: "", newPassword: "" }))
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
        error: methods.error.value === "" ? { key: SIGN_IN_METHODS_FAILURE } : methods.error.value,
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
        error: devices.error.value === "" ? t.t(SESSIONS_FAILURE) : devices.error.value,
        savedAt: devices.savedAt.value,
        onEnd: (id) => void endDevices(() => endSession(id), t.t(`ProfileView.deviceSignedOut`)),
        onEndOthers: () => void endDevices(endOtherSessions, t.t(`ProfileView.othersSignedOut`)),
      }}
      apiTokens={{
        tokens: tokens.tokens.value,
        savedAt: tokens.savedAt.value,
        // While the groups are read the opener shows: the create page says when there is none.
        canCreate: groups.length > 0 || groupsStore.loading.value,
        error: tokens.errors.value.list,
        revoking: tokens.pending.value.revoke,
        navigate,
        docsHref: apiDocsHref(siteOrigin.value),
        onRevoke: (id) =>
          void tokens.revoke(id).then((revoked) => {
            if (revoked) {
              toasts.success({
                title: t.t(`ProfileView.tokenRevoked`),
                body: t.t(`ProfileView.tokenRevokedBody`),
                dataE2E: "api-token-revoked",
              })
            }
          }),
      }}
      onStartTotp={startTotp}
      onCancelStartTotp={() => {
        setTotpError(null)
        setFieldErrors(({ totpPassword: _password, ...rest }) => rest)
        setValue("totpPassword", "")
      }}
      onFinishTotp={finishTotp}
      onCancelTotp={() => {
        setEnrolment(null)
        setTotpError(null)
        setValue("otp", "")
      }}
      onDisableTotp={disableTotp}
      onCancelDisableTotp={() => {
        setTotpError(null)
        setFieldErrors(({ twoFactorProof: _proof, ...rest }) => rest)
        setValue("twoFactorProof", "")
      }}
      onRegisterPush={registerPush}
      onRemovePush={removePush}
      // With files off neither row is drawn: a picture or an export could only fail.
      picture={filesOn()
        ? {
          name: [session.user?.firstName, session.user?.lastName].filter(Boolean).join(" ") ||
            emailStore.status.value?.email || "",
          src: picture.preview.value ?? pictureUrl(shownPictureId(session.user)),
          hasPicture: Boolean(session.user?.pictureId),
          state: session.user?.pictureState === PictureState.Preparing
            ? "preparing"
            : session.user?.pictureState === PictureState.Refused
            ? "refused"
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
      telegram={{
        status: telegram.status.value,
        code: telegram.code.value,
        error: telegram.error.value,
        pending: telegram.pending.value,
        onLink: () => void telegram.link(),
        onCloseCode: telegram.closeCode,
        onUnlink: () => void telegram.unlink(),
      }}
      accountDeletion={{
        blockers,
        values: deleteValues,
        onValueChange: (field, value) =>
          setDeleteValues((current) => ({ ...current, [field]: value })),
        errors: deleteErrors,
        pending: deleteBusy,
        onOpen: () => void loadBlockers(),
        onCancel: () => {
          setDeleteValues(NO_DELETE_VALUES)
          setDeleteErrors(NO_DELETE_ERRORS)
        },
        onDelete: () => void submitDelete(),
        exportLink: filesOn(),
      }}
      navigate={navigate}
    />
  )
}

/**
 * The first message of each field `schema` refuses in `value`, keyed by the field's name, or `null`
 * when the value passes.
 */
function refusedFields(
  schema: Parameters<typeof validate>[0],
  value: unknown,
): Record<string, string> | null {
  const { error } = validate(schema, value)
  if (!error) return null
  const fields: Record<string, string> = {}
  for (const [field, issues] of Object.entries(error.errors)) {
    if (issues?.[0]) fields[field] = issues[0].message
  }
  return fields
}

function subscriptionToPayload(
  subscription: PushSubscription,
): PushSubscribeRequest["subscription"] {
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.auth || !json.keys?.p256dh) {
    throw new Error("Invalid push subscription")
  }
  return {
    endpoint: json.endpoint,
    expirationTime: json.expirationTime ?? null,
    keys: {
      auth: json.keys.auth,
      p256dh: json.keys.p256dh,
    },
  }
}
