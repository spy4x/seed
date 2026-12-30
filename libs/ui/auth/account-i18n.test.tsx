/**
 * The sign-in and profile screens in the `en-XA` pseudo-language: it wraps every catalog
 * message in `⟦ ⟧`, so a screen rendered in it shows no English outside those marks except data (a
 * name, an address, a device). English left in the code, past the catalog, fails here.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { type Catalog, createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import uiEn from "@spy4x/preact-ui/i18n/en"
import systemEn from "@spy4x/preact-system/i18n/en"
import appEn from "@i18n/app/en.ts"
import appDe from "@i18n/app/de.ts"
import uiDe from "@spy4x/preact-ui/i18n/de"
import systemDe from "@spy4x/preact-system/i18n/de"
import appAr from "@i18n/app/ar.ts"
import uiAr from "@spy4x/preact-ui/i18n/ar"
import systemAr from "@spy4x/preact-system/i18n/ar"
import {
  AccountDeletionBlockReason,
  type GuestSwitchState,
  type SignedInDevice,
  UserMFAStatus,
} from "@domain/identity"
import { AuthScreen } from "./auth-screen.tsx"
import { englishLeft as pageEnglish, PSEUDO } from "../shell/i18n-testing.ts"
import { ConfirmSignUpScreen } from "./confirm-sign-up-screen.tsx"
import { SignUpCodeScreen } from "./sign-up-code-screen.tsx"
import { CodeStep, DeadCode, SignInCodeScreen } from "./sign-in-code-screen.tsx"
import { ForgotPasswordScreen, ResetPasswordScreen } from "./password-reset-screen.tsx"
import { SignInReviewDialog, SignInReviewNotice } from "./sign-in-review.tsx"
import { ProfileScreen, type ProfileScreenProps } from "../profile/profile-screen.tsx"
import {
  GuestBanner,
  GuestSignOutDialog,
  GuestTakenScreen,
  type GuestTakenScreenProps,
  KeepScreen,
  type KeepScreenProps,
  TryScreen,
} from "./guest-screens.tsx"
import {
  GuestAccountDelete,
  GuestRefusalDialog,
  GuestSignInMethods,
} from "../profile/guest-profile.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
})

/** Renders `node` in `t`, the pseudo-language by default, with the formatters dates go through. */
async function mount(node: VNode, t: Translator<string> = PSEUDO): Promise<void> {
  root ??= document.body.appendChild(document.createElement("div"))
  await act(() =>
    render(
      <I18nContext.Provider value={t}>
        <FormatContext.Provider value={FORMAT}>{node}</FormatContext.Provider>
      </I18nContext.Provider>,
      root!,
    )
  )
}

const english = [uiEn, systemEn, appEn] as Catalog[]
const GERMAN: Translator<string> = createTranslator({
  language: `de`,
  catalogs: english.map((source, index) => ({
    source,
    translation: ([uiDe, systemDe, appDe] as Catalog[])[index],
  })),
})
const ARABIC: Translator<string> = createTranslator({
  language: `ar`,
  catalogs: english.map((source, index) => ({
    source,
    translation: ([uiAr, systemAr, appAr] as Catalog[])[index],
  })),
})
const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `Europe/Berlin`, hourCycle: `h23` })

/**
 * Data the screens show as it is: names, addresses, devices, brands, a code. Longest first, so a
 * name inside a longer one goes with it.
 */
const DATA = [
  `Firefox on Linux`,
  `Safari on iPhone`,
  `ada@example.com`,
  // MethodDetails allows a line break before the domain.
  `ada@`,
  `example.com`,
  `a***@example.com`,
  `Ada Lovelace`,
  `Personal`,
  `Family`,
  `GitHub`,
  `Google`,
  `Telegram`,
  `seed_bot`,
  `JPEG`,
  `PNG`,
  `WebP`,
  `HEIC`,
  `ZIP`,
  `JSON`,
  `CSV`,
  `API`,
  `Ada`,
  `Lovelace`,
  `AL`,
  `MB`,
  `KB`,
  `GMT`,
  `CET`,
  `CEST`,
]

/** Every text the page shows that still has English in it, past the pseudo-language and data. */
function englishLeft(): string[] {
  return pageEnglish(document.body, DATA)
}

const NOW = new Date(`2026-10-17T12:05:00Z`)
const nothing = () => {}

const current: SignedInDevice = {
  id: 7,
  deviceName: `Firefox on Linux`,
  ipHint: `203.0.113.*`,
  createdAt: `2026-10-01T08:00:00.000Z`,
  lastUsedAt: `2026-10-04T08:00:00.000Z`,
  current: true,
}
const phone: SignedInDevice = { ...current, id: 9, deviceName: `Safari on iPhone`, current: false }

const profile: ProfileScreenProps = {
  section: `account`,
  user: { mfa: UserMFAStatus.CONFIGURED, firstName: `Ada`, lastName: `Lovelace` },
  isMfaRequired: false,
  email: { email: `ada@example.com`, proven: false, pending: null },
  values: {
    firstName: `Ada`,
    lastName: `Lovelace`,
    currentPassword: ``,
    newPassword: ``,
    passwordOtp: ``,
    otp: ``,
    totpPassword: ``,
    twoFactorProof: ``,
  },
  onValueChange: nothing,
  errors: { fields: {}, profile: null, password: null, totp: null, push: null },
  pending: { profile: false, password: false, totp: false, push: false },
  enrolment: null,
  pushDevices: [],
  onRemovePush: nothing,
  emailChange: {
    values: { code: ``, email: ``, password: `` },
    onValueChange: nothing,
    errors: { verify: null, send: null, change: null },
    notices: { send: null },
    pending: { verify: false, send: false, change: false },
  },
  methods: {
    methods: [
      {
        id: 1,
        kind: `password`,
        email: `ada@example.com`,
        current: false,
        canUnlink: false,
        createdAt: `2026-10-01T09:00:00.000Z`,
      },
      {
        id: 2,
        kind: `google`,
        email: `ada@example.com`,
        current: true,
        canUnlink: true,
        createdAt: `2026-10-12T09:00:00.000Z`,
      },
    ],
    available: [`github`],
    pending: false,
    error: { key: `SignInMethods.passkeyNotSaved` },
    onLink: nothing,
    onUnlink: nothing,
  },
  devices: {
    sessions: [current, phone],
    pending: false,
    error: null,
    onEnd: nothing,
    onEndOthers: nothing,
  },
  telegram: {
    status: { enabled: true, botUsername: `seed_bot`, linkedAt: null },
    code: null,
    error: { key: `ProfileTelegram.codeFailed` },
    pending: false,
    onLink: nothing,
    onCloseCode: nothing,
    onUnlink: nothing,
  },
  dataExport: {
    exportState: null,
    pending: false,
    error: { kind: `network` },
    onRequest: nothing,
    downloadHref: `/api/export`,
  },
  picture: {
    name: `Ada Lovelace`,
    hasPicture: true,
    status: `idle`,
    error: { key: `ProfilePicture.type`, values: { name: `photo.gif` } },
    announcement: { key: `ProfilePicture.saved` },
    onChoose: nothing,
    onReject: nothing,
    onRemove: nothing,
  },
  accountDeletion: {
    blockers: [{
      groupId: `g1`,
      name: `Family`,
      reason: AccountDeletionBlockReason.Members,
      endsAt: null,
    }],
    values: { password: ``, otp: `` },
    onValueChange: nothing,
    errors: { form: null },
    pending: false,
  },
}

const TAKEN: GuestSwitchState = {
  method: `password`,
  maskedEmail: `a***@example.com`,
  needsPassword: true,
  needsCode: true,
  groups: [{ id: `g1`, name: `Personal` }, { id: `g2`, name: `Family` }],
  notes: 3,
}

const taken: GuestTakenScreenProps = {
  state: TAKEN,
  busy: false,
  error: null,
  confirming: null,
  onSwitch: nothing,
  onConfirm: nothing,
  onCancel: nothing,
  onKeep: nothing,
}

const keep: KeepScreenProps = {
  isGuest: true,
  providers: [`google`, `github`],
  passkeys: true,
  busy: null,
  error: null,
  kept: null,
  onProvider: nothing,
  onPasskey: nothing,
  onEmail: nothing,
  onDone: nothing,
}

const screens: Record<string, VNode> = {
  "sign-in": (
    <AuthScreen
      screen="sign-in"
      isSignedIn={false}
      isMfaRequired={false}
      busy={false}
      error={null}
      lastSignIn={{ method: `google`, email: `a***@example.com` }}
      demo
    />
  ),
  "sign-up": (
    <AuthScreen
      screen="sign-up"
      isSignedIn={false}
      isMfaRequired={false}
      busy={false}
      error={null}
      providers={[`google`]}
      legal={{ terms: `https://www.example.com/terms`, privacy: `https://www.example.com/privacy` }}
      price={{ href: `https://www.example.com/pricing` }}
    />
  ),
  "one-time code": (
    <AuthScreen screen="one-time-code" isSignedIn={false} isMfaRequired busy={false} error={null} />
  ),
  "sign-up code": (
    <SignUpCodeScreen
      isSignedIn={false}
      pending={{ email: `ada@example.com`, expiresAt: `2026-10-17T12:15:00.000Z`, label: `🐢🍉🍌` }}
      loadError={null}
      loading={false}
      onRetry={nothing}
      exists={null}
      minutes={10}
      busy={false}
      error={null}
      resending={false}
      resendError={null}
      onSubmit={nothing}
      onResend={nothing}
      onDifferentAddress={nothing}
      onSignInInstead={nothing}
      onForgotPassword={nothing}
    />
  ),
  "sign-up code, not loaded": (
    <SignUpCodeScreen
      isSignedIn={false}
      pending={undefined}
      // The app passes the words in the person's language already.
      loadError="500"
      loading={false}
      onRetry={nothing}
      exists={null}
      minutes={10}
      busy={false}
      error={null}
      resending={false}
      resendError={null}
      onSubmit={nothing}
      onResend={nothing}
      onDifferentAddress={nothing}
      onSignInInstead={nothing}
      onForgotPassword={nothing}
    />
  ),
  "sign-up code, an account exists": (
    <SignUpCodeScreen
      isSignedIn={false}
      pending={{ email: `ada@example.com`, expiresAt: `2026-10-17T12:15:00.000Z`, label: `🐢🍉🍌` }}
      loadError={null}
      loading={false}
      onRetry={nothing}
      exists={{ email: `ada@example.com`, password: true, providers: [`google`] }}
      minutes={10}
      busy={false}
      error={null}
      resending={false}
      resendError={null}
      onSubmit={nothing}
      onResend={nothing}
      onDifferentAddress={nothing}
      onSignInInstead={nothing}
      onForgotPassword={nothing}
    />
  ),
  "confirm sign-up": (
    <ConfirmSignUpScreen
      pending={{
        provider: `google`,
        email: `ada@example.com`,
        name: `Ada Lovelace`,
        avatarUrl: null,
        expiresAt: `2026-10-17T12:15:00.000Z`,
        unconfirmedAccount: true,
      }}
      busy={false}
      error={null}
      onBack={nothing}
      onCreate={nothing}
    />
  ),
  "sign-in code form": (
    <SignInCodeScreen
      email="ada@example.com"
      onEmailChange={nothing}
      sentTo={null}
      dead={false}
      fieldError={null}
      error={null}
      pending={false}
      onSubmit={nothing}
      guest
      codeError={null}
      checking={false}
      onCode={nothing}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
    />
  ),
  "sign-in code step": (
    <SignInCodeScreen
      email="ada@example.com"
      onEmailChange={nothing}
      sentTo="ada@example.com"
      dead={false}
      fieldError={null}
      error={null}
      pending={false}
      onSubmit={nothing}
      codeError={null}
      checking={false}
      onCode={nothing}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
    />
  ),
  "sign-in code, signed in": (
    <SignInCodeScreen
      email=""
      onEmailChange={nothing}
      sentTo={null}
      dead={false}
      fieldError={null}
      error={null}
      pending={false}
      onSubmit={nothing}
      codeError={null}
      checking={false}
      onCode={nothing}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
      signedIn
    />
  ),
  "sign-in code, confirming the account's address": (
    <SignInCodeScreen
      email=""
      onEmailChange={nothing}
      sentTo={null}
      dead={false}
      fieldError={null}
      error={null}
      pending={false}
      onSubmit={nothing}
      codeError={null}
      checking={false}
      onCode={nothing}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
      fixedEmail="ada@example.com"
      next="/profile/danger-zone"
    />
  ),
  "dead code": (
    <DeadCode
      minutes={15}
      error={null}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
    />
  ),
  "forgot password": (
    <ForgotPasswordScreen email="" onEmailChange={nothing} error={null} pending={false} />
  ),
  "reset code step": (
    <CodeStep
      email="ada@example.com"
      sentence="PasswordResetScreen.sent"
      heading="PasswordResetScreen.sentTitle"
      minutes={15}
      checking={false}
      error={null}
      onCode={nothing}
      resending={false}
      onResend={nothing}
      onDifferentAddress={nothing}
    />
  ),
  "reset password": (
    <ResetPasswordScreen
      email="ada@example.com"
      newPassword=""
      onNewPasswordChange={nothing}
      done={false}
      error={null}
      pending={false}
      onStartOver={nothing}
    />
  ),
  "sign-in review": (
    <>
      <SignInReviewNotice onReview={nothing} />
      <SignInReviewDialog
        open
        review={{
          resetAt: `2026-12-26T09:00:00.000Z`,
          methods: [
            {
              id: 1,
              kind: `google`,
              email: `ada@example.com`,
              current: true,
              createdAt: `2026-12-26T09:00:00.000Z`,
            },
            {
              id: 2,
              kind: `passkey`,
              email: null,
              current: false,
              createdAt: `2026-12-26T09:00:00.000Z`,
              passkey: {
                name: `ada@example.com`,
                createdAt: `2026-12-26T09:00:00.000Z`,
                lastUsedAt: null,
              },
            },
            { id: 3, kind: `telegram`, current: false, createdAt: `2026-12-26T09:00:00.000Z` },
          ],
        }}
        loading={false}
        loadFailed={false}
        pending={null}
        error={`SignInReview.failed`}
        onRetry={nothing}
        onAnswer={nothing}
        onClose={nothing}
      />
    </>
  ),
  "profile account": <ProfileScreen {...profile} />,
  "profile security": <ProfileScreen {...profile} section="security" />,
  "profile notifications": <ProfileScreen {...profile} section="notifications" />,
  "profile danger zone": <ProfileScreen {...profile} section="danger-zone" />,
  "try, notice": <TryScreen state={{ kind: `notice` }} onStart={nothing} />,
  "try, failed": <TryScreen state={{ kind: `failed` }} onStart={nothing} />,
  "try, signed in": <TryScreen state={{ kind: `signed-in` }} onStart={nothing} />,
  "try, off": <TryScreen state={{ kind: `off` }} onStart={nothing} />,
  keep: <KeepScreen {...keep} />,
  "keep, kept": <KeepScreen {...keep} kept="passkey" />,
  "keep, not a guest": <KeepScreen {...keep} isGuest={false} />,
  "keep, taken": <GuestTakenScreen {...taken} />,
  "keep, taken by Google": (
    <GuestTakenScreen
      {...taken}
      state={{ ...TAKEN, method: `google`, groups: [TAKEN.groups[0]] }}
    />
  ),
  "keep, taken, sends first": (
    <GuestTakenScreen {...taken} confirming={{ choice: `move`, queue: `pending` }} />
  ),
  "keep, taken, deletes unsent edits": (
    <GuestTakenScreen {...taken} confirming={{ choice: `delete`, queue: `pending` }} />
  ),
  "keep, taken, deletes unchecked edits": (
    <GuestTakenScreen {...taken} confirming={{ choice: `delete`, queue: `blocked` }} />
  ),
  "keep, nothing waits": <GuestTakenScreen {...taken} state={null} />,
  "guest banner": (
    <GuestBanner wipeAt={NOW} signUpUrl="https://app.example.com/sign-up" onDismiss={nothing} />
  ),
  "guest banner, outside the demo": (
    <GuestBanner wipeAt={null} signUpUrl={null} onDismiss={nothing} />
  ),
  "guest sign-out": <GuestSignOutDialog onKeep={nothing} onSignOut={nothing} onCancel={nothing} />,
  "demo guest sign-out": (
    <GuestSignOutDialog
      demo
      signUpUrl="https://app.example.com/sign-up"
      onKeep={nothing}
      onSignOut={nothing}
      onCancel={nothing}
    />
  ),
  "guest refusal": <GuestRefusalDialog action="invite" onClose={nothing} />,
  "guest profile": (
    <>
      <GuestSignInMethods />
      <GuestAccountDelete pending={false} error={null} onDelete={nothing} />
    </>
  ),
}

describe(`the sign-in and profile screens`, () => {
  for (const [name, screen] of Object.entries(screens)) {
    it(`${name}: an en-XA render is all pseudo-language or data`, async () => {
      await mount(screen)
      // The render reached the screen: some pseudo-text is on the page.
      expect(document.body.textContent).toContain(`⟦`)
      expect(englishLeft()).toEqual([])
    })
  }
})

describe(`what the server answered, said in the screen's own words`, () => {
  it(`a requested reset code: the neutral German line names the address in bold`, async () => {
    await mount(
      <CodeStep
        email="ada@example.com"
        sentence="PasswordResetScreen.sent"
        minutes={15}
        checking={false}
        error={null}
        onCode={nothing}
        resending={false}
        onResend={nothing}
        onDifferentAddress={nothing}
      />,
      GERMAN,
    )
    const step = document.querySelector(`[data-e2e=mailed-code-step]`)!
    const sentence = appDe[`PasswordResetScreen.sent`].replace(/<\/?email>/g, ``)
      .replace(`{email}`, `ada@example.com`)
    expect(step.textContent).toContain(sentence)
    expect(step.querySelector(`strong bdi`)!.textContent).toBe(`ada@example.com`)
  })

  it(`a waiting sign-up: the Arabic line names its label, left to right inside the sentence`, async () => {
    await mount(screens[`sign-up code`], ARABIC)
    const step = document.querySelector(`[data-e2e=mailed-code-step]`)!
    const line = appAr[`SignUpCodeScreen.label`].replace(/<\/?label>/g, ``)
      .replace(`{label}`, `🐢🍉🍌`)
    // The translator isolates each value between FSI and PDI; the line is compared without them.
    expect(step.textContent!.replace(/\p{Cf}/gu, ``)).toContain(line)
    const label = step.querySelector(`[data-e2e=sign-up-code-label]`)!
    expect(label.textContent).toBe(`🐢🍉🍌`)
    expect(label.getAttribute(`dir`)).toBe(`ltr`)
  })

  it(`a new code: the German sentence names the address, kept apart from the text`, async () => {
    await mount(
      <ProfileScreen
        {...profile}
        openEmailCode
        emailChange={{ ...profile.emailChange!, notices: { send: `ada@example.com` } }}
      />,
      GERMAN,
    )
    const notice = document.querySelector(`[data-e2e=email-send-notice]`)!
    expect(notice.textContent).toBe(`Ein neuer Code ist an ada@example.com unterwegs.`)
    expect(notice.querySelector(`bdi`)!.textContent).toBe(`ada@example.com`)
  })
})
