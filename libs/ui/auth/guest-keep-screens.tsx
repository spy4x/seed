import type { ComponentChildren, JSX } from "preact"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Cluster, Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { PasswordInput } from "@spy4x/preact-ui/password-input"
import { RadioGroup } from "@spy4x/preact-ui/radio"
import { Rich } from "@spy4x/preact-ui/i18n"
import { isolate } from "@spy4x/preact-ui/bdi"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { type GuestSwitchState, OAUTH_PROVIDER_NAMES, type OAuthProviderId } from "@domain/identity"
import { HoneypotField, honeypotOf } from "../shell/honeypot.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Navigate, SCREEN_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** The pages of guest accounts. */
export const GUEST_PATHS = {
  /** One click into the app: the page starts a guest account with a `POST` and moves on. */
  try: "/try",
  /** Adds the first sign-in method to a guest account. */
  keep: "/keep",
  /** The sign-in method belongs to another account: what happens to the guest's work. */
  keepTaken: "/keep/taken",
} as const

/** A divider with words in it, such as "or create an account". */
export function WordDivider({ children }: { children: string }): JSX.Element {
  return (
    <p class="flex items-center gap-3 text-sm text-muted">
      <span aria-hidden="true" class="flex-1 border-t border-subtle" />
      {children}
      <span aria-hidden="true" class="flex-1 border-t border-subtle" />
    </p>
  )
}

/** A way to keep the account, as `KeepScreen` names it while it runs. */
export type KeepMethod = OAuthProviderId | "passkey" | "email"

/** "You can now sign in with …", for each method. */
function keptLine(t: Translator<string>, method: KeepMethod): string {
  if (method === "passkey") return t.t(`GuestScreens.keptPasskey`)
  if (method === "email") return t.t(`GuestScreens.keptEmail`)
  return t.t(`GuestScreens.keptProvider`, { provider: OAUTH_PROVIDER_NAMES[method] })
}

export interface KeepScreenProps {
  /** The account is still a guest; `false` once it is kept, and the page says so. */
  isGuest: boolean
  /** The providers this server offers, in the order sign-up shows them. */
  providers: readonly OAuthProviderId[]
  /** The browser can make a passkey: "Add a passkey" is offered. */
  passkeys: boolean
  /** The method that is running, or `null`. Every way waits while one runs. */
  busy: KeepMethod | null
  /** Why the last attempt failed; shown under the ways, with focus. */
  error: string | null
  /** A field the e-mail path refused. */
  fieldErrors?: { email?: string | null; password?: string | null }
  /** The method that just kept the account; the page then says so and offers Done. */
  kept: KeepMethod | null
  onProvider: (provider: OAuthProviderId) => void
  onPasskey: () => void
  /** Called with the honeypot field's value too, which the sign-up carries (`../shell/honeypot.tsx`). */
  onEmail: (email: string, password: string, honeypot: string) => void
  /** "Done": back to the page the person came from. */
  onDone: () => void
  navigate?: Navigate
}

/**
 * `/keep`: adds the first sign-in method to a guest account, so it opens on any device. The
 * ways come in the order sign-up shows them: each provider, a passkey, then an e-mail address
 * with a password, whose code step follows on the sign-up code page. No password is asked first:
 * a guest has none, and this session is the account's only way in.
 */
export function KeepScreen(props: KeepScreenProps): JSX.Element {
  const { isGuest, providers, passkeys, busy, error, kept, navigate } = props
  const t = useAppText()
  const status = useRef<HTMLDivElement>(null)
  const failure = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (kept) status.current?.focus()
  }, [kept])
  useEffect(() => {
    if (error) failure.current?.focus()
  }, [error])

  if (kept) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`GuestScreens.added`)} titleDataE2E="keep-title" />
        <div ref={status} tabIndex={-1} role="status" class={FORM_WIDTH} data-e2e="keep-done">
          <Stack gap="lg">
            <p>{keptLine(t, kept)}</p>
            <Cluster>
              <Button type="button" onClick={props.onDone} data-e2e="keep-done-button">
                {t.t(`GuestScreens.done`)}
              </Button>
            </Cluster>
          </Stack>
        </div>
      </Stack>
    )
  }
  if (!isGuest) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`GuestScreens.isKept`)} titleDataE2E="keep-title" />
        <Stack gap="lg" class={FORM_WIDTH}>
          <p>{t.t(`GuestScreens.isKeptText`)}</p>
          <Cluster>
            <Button href={SCREEN_PATHS.profile} navigate={navigate} variant="outline">
              {t.t(`AuthScreen.openProfile`)}
            </Button>
          </Cluster>
        </Stack>
      </Stack>
    )
  }
  const waiting = busy !== null
  return (
    <Stack gap="xl">
      <Stack gap="sm">
        <PageHeader title={t.t(`GuestScreens.keep`)} titleDataE2E="keep-title" />
        <p class="text-sm text-muted">{t.t(`GuestScreens.keepText`)}</p>
      </Stack>
      <Stack gap="lg" class={FORM_WIDTH}>
        <ul class="flex flex-col gap-3" aria-label={t.t(`GuestScreens.ways`)}>
          {providers.map((provider) => (
            <li key={provider}>
              <Button
                type="button"
                variant="secondary"
                class="w-full"
                busy={busy === provider}
                busyLabel={t.t(`GuestScreens.openingProvider`, {
                  provider: OAUTH_PROVIDER_NAMES[provider],
                })}
                disabled={waiting}
                onClick={() => props.onProvider(provider)}
                data-e2e={`keep-${provider}`}
              >
                {t.t(`AuthScreen.continueWith`, { provider: OAUTH_PROVIDER_NAMES[provider] })}
              </Button>
            </li>
          ))}
          {passkeys && (
            <li>
              <Button
                type="button"
                variant="secondary"
                class="w-full"
                busy={busy === "passkey"}
                busyLabel={t.t(`AuthScreen.waitingDevice`)}
                disabled={waiting}
                onClick={props.onPasskey}
                data-e2e="keep-passkey"
              >
                {t.t(`GuestScreens.addPasskey`)}
              </Button>
            </li>
          )}
        </ul>
        {(providers.length > 0 || passkeys) && (
          <WordDivider>{t.t(`GuestScreens.orEmail`)}</WordDivider>
        )}
        <EmailForm {...props} />
        {error && (
          <div ref={failure} tabIndex={-1}>
            <Notice tone="danger" urgent data-e2e="keep-error">{error}</Notice>
          </div>
        )}
      </Stack>
    </Stack>
  )
}

/** The e-mail and password way: the page's one primary button. */
function EmailForm(
  { busy, fieldErrors = {}, onEmail }: Pick<KeepScreenProps, "busy" | "fieldErrors" | "onEmail">,
): JSX.Element {
  const t = useAppText()
  return (
    <ScreenForm
      pending={busy !== null}
      onSubmit={(data) =>
        onEmail(
          String(data.get("email") ?? ""),
          String(data.get("password") ?? ""),
          honeypotOf(data),
        )}
    >
      <Stack gap="md">
        <HoneypotField />
        <Field id="keep-email" label={t.t(`GuestScreens.email`)} error={fieldErrors.email} required>
          <Input
            name="email"
            type="email"
            autocomplete="email"
            required
            data-e2e="keep-email"
          />
        </Field>
        <Field
          id="keep-password"
          label={t.t(`SignInMethods.password`)}
          hint={t.t(`GuestScreens.passwordHint`, { count: 8 })}
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            name="password"
            autocomplete="new-password"
            minLength={8}
            required
            data-e2e="keep-password"
            toggleDataE2E="keep-password-toggle"
          />
        </Field>
        <Cluster>
          <Button
            type="submit"
            busy={busy === "email"}
            busyLabel={t.t(`GuestScreens.saving`)}
            data-e2e="keep-email-submit"
          >
            {t.t(`GuestScreens.keep`)}
          </Button>
        </Cluster>
      </Stack>
    </ScreenForm>
  )
}

/** A choice on the "already belongs to another account" page. */
export type GuestTakenChoice = "move" | "delete" | "keep"

export interface GuestTakenScreenProps {
  /** The choice that waits; `null` when none does, `undefined` while it is read. */
  state: GuestSwitchState | null | undefined
  /** A switch or a cancel is running. */
  busy: boolean
  /** Why the last answer was refused. */
  error: string | null
  /** The switch waiting for a yes, and what the queue of unsent edits said before it. */
  confirming: {
    choice: "move" | "delete"
    queue: "empty" | "pending" | "conflict" | "blocked"
  } | null
  /** The form was sent: with that account's password and code when the page asked for them. */
  onSwitch: (choice: "move" | "delete", password?: string, otp?: string) => void
  /** Yes to `confirming`. */
  onConfirm: () => void
  /** No to `confirming`: the form keeps what was typed. */
  onCancel: () => void
  /** "Keep the guest account": nothing changes. */
  onKeep: () => void
  navigate?: Navigate
}

/** A user's address or name inside a sentence: kept apart from the text, never translated. */
const address = (text: string) => <bdi translate={false}>{text}</bdi>

/**
 * "Google", "GitHub", a passkey, or the address, as the first line names the other account. It is
 * a sentence under the title, not the title: a page title stays on one line and truncates.
 */
function TakenWho({ state }: { state: GuestSwitchState }): JSX.Element {
  const t = useAppText()
  const provider = state.method in OAUTH_PROVIDER_NAMES
    ? OAUTH_PROVIDER_NAMES[state.method as OAuthProviderId]
    : null
  if (provider) return <>{t.t(`GuestScreens.takenProvider`, { provider })}</>
  if (!state.maskedEmail) return <>{t.t(`GuestScreens.takenAddress`)}</>
  return (
    <Rich
      parts={t.parts(`GuestScreens.takenEmail`, { email: state.maskedEmail })}
      tags={{ email: address }}
    />
  )
}

/** How the move option names what moves: the one group by name, or how many. */
function MoveHint({ state }: { state: GuestSwitchState }): JSX.Element {
  const t = useAppText()
  if (state.groups.length !== 1) {
    return <>{t.t(`GuestScreens.moveMany`, { count: state.groups.length })}</>
  }
  return (
    <Rich
      parts={t.parts(`GuestScreens.moveOne`, { name: state.groups[0].name })}
      tags={{ name: address }}
    />
  )
}

/**
 * `/keep/taken`: the sign-in method the guest tried belongs to another account. Nothing
 * was changed, and nothing is chosen for them: switch and move the guest's groups there, switch
 * and delete the guest's data (confirmed with the real counts), or keep the guest account. For an
 * address the person still proves that account with its password, and its code when it has one.
 * `confirming` opens the question before a move that must send edits first, or before a delete.
 */
export function GuestTakenScreen(props: GuestTakenScreenProps): JSX.Element {
  const { state, busy, error, confirming, navigate } = props
  const t = useAppText()
  const [choice, setChoice] = useState<GuestTakenChoice | null>(null)
  const [missing, setMissing] = useState(false)
  const choiceGroup = useRef<HTMLDivElement>(null)
  const failure = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) failure.current?.focus()
  }, [error])
  const submitButton = useRef<HTMLButtonElement>(null)
  // The form was disabled while the queue was read, which dropped focus. Back on the button before
  // the dialog opens, since a closing dialog returns focus to where it found it.
  useLayoutEffect(() => {
    if (confirming) submitButton.current?.focus()
  }, [confirming])

  if (state === undefined) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`GuestScreens.checking`)} titleDataE2E="taken-title" />
        <p role="status" class="sr-only">{t.t(`GuestScreens.loading`)}</p>
      </Stack>
    )
  }
  if (state === null) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`GuestScreens.nothing`)} titleDataE2E="taken-title" />
        <Stack gap="lg" class={FORM_WIDTH}>
          <p data-e2e="taken-none">{t.t(`GuestScreens.nothingText`)}</p>
          <Cluster>
            <Button href={GUEST_PATHS.keep} navigate={navigate} variant="outline">
              {t.t(`GuestScreens.keep`)}
            </Button>
          </Cluster>
        </Stack>
      </Stack>
    )
  }
  const switching = choice === "move" || choice === "delete"
  const proof = (data: FormData) => ({
    password: state.needsPassword ? String(data.get("password") ?? "") : undefined,
    otp: state.needsCode ? String(data.get("otp") ?? "") : undefined,
  })
  const submit = (data: FormData) => {
    if (choice === null) {
      setMissing(true)
      // The error is about the choice: focus goes to its first option, where the arrows move on.
      choiceGroup.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus()
      return
    }
    if (choice === "keep") return props.onKeep()
    const given = proof(data)
    props.onSwitch(choice, given.password, given.otp)
  }
  const options = [
    {
      value: "move",
      label: <OptionLabel title={t.t(`GuestScreens.move`)} hint={<MoveHint state={state} />} />,
    },
    {
      value: "delete",
      label: (
        <OptionLabel
          title={t.t(`GuestScreens.delete`)}
          hint={t.t(`GuestScreens.deleteHint`)}
        />
      ),
    },
    {
      value: "keep",
      label: (
        <OptionLabel
          title={t.t(`GuestScreens.keepGuest`)}
          hint={t.t(`GuestScreens.keepGuestHint`)}
        />
      ),
    },
  ]
  const label = t.t(
    choice === "delete"
      ? `GuestScreens.delete`
      : choice === "keep"
      ? `GuestScreens.keepGuest`
      : choice === "move"
      ? `GuestScreens.move`
      : `AuthScreen.continue`,
  )
  return (
    <Stack gap="xl">
      <Stack gap="sm">
        <PageHeader title={t.t(`GuestScreens.linked`)} titleDataE2E="taken-title" />
        <p class="text-sm text-muted" data-e2e="taken-who">
          <TakenWho state={state} /> {t.t(`GuestScreens.takenRest`)}
        </p>
      </Stack>
      <ScreenForm pending={busy} onSubmit={submit} class={FORM_WIDTH}>
        <Stack gap="lg">
          <div ref={choiceGroup}>
            <RadioGroup
              legend={t.t(`GuestScreens.legend`)}
              name="choice"
              value={choice}
              options={options}
              data-e2e="taken-choice"
              aria-describedby={missing ? "taken-choice-missing" : undefined}
              onChange={(value) => {
                setChoice(value as GuestTakenChoice)
                setMissing(false)
              }}
            />
            {missing && (
              <p id="taken-choice-missing" class="mt-2 text-sm text-danger" role="alert">
                {t.t(`GuestScreens.choose`)}
              </p>
            )}
          </div>
          {switching && state.needsPassword && (
            <Field
              id="taken-password"
              label={t.t(`SignInMethods.password`)}
              hint={state.maskedEmail
                ? t.t(`GuestScreens.passwordOf`, { email: isolate(state.maskedEmail) })
                : t.t(`GuestScreens.passwordOfThat`)}
              required
            >
              <Input
                name="password"
                type="password"
                autocomplete="current-password"
                required
                data-e2e="taken-password"
              />
            </Field>
          )}
          {switching && state.needsCode && (
            <Field
              id="taken-otp"
              label={t.t(`GuestScreens.otp`)}
              hint={t.t(`GuestScreens.sixDigits`)}
              required
            >
              <Input
                name="otp"
                inputMode="numeric"
                autocomplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                data-e2e="taken-otp"
              />
            </Field>
          )}
          {error && (
            <div ref={failure} tabIndex={-1}>
              <Notice tone="danger" urgent data-e2e="taken-error">{error}</Notice>
            </div>
          )}
          <Cluster>
            <Button
              ref={submitButton}
              type="submit"
              variant={choice === "delete" ? "danger" : choice === "keep" ? "secondary" : "primary"}
              busy={busy}
              busyLabel={t.t(`ProfileNotifications.working`)}
              data-e2e="taken-submit"
            >
              {label}
            </Button>
          </Cluster>
        </Stack>
      </ScreenForm>
      {confirming?.choice === "move" && (
        <ConfirmDialog
          title={t.t(`GuestScreens.sendTitle`)}
          message={t.t(`GuestScreens.sendText`)}
          confirmLabel={t.t(`GuestScreens.sendAndSwitch`)}
          cancelLabel={t.t(`EmailScreen.cancel`)}
          dataE2E="taken-send"
          onCancel={props.onCancel}
          onConfirm={props.onConfirm}
        />
      )}
      {confirming?.choice === "delete" && (
        <ConfirmDialog
          title={t.t(`GuestProfile.deleteTitle`)}
          tone="danger"
          confirmLabel={t.t(`GuestScreens.deleteAndSwitch`)}
          cancelLabel={t.t(`EmailScreen.cancel`)}
          busy={busy}
          dataE2E="taken-confirm"
          onCancel={props.onCancel}
          onConfirm={props.onConfirm}
          message={
            <>
              <Rich
                parts={t.parts(
                  state.maskedEmail ? `GuestScreens.confirmEmail` : `GuestScreens.confirmAccount`,
                  {
                    notes: t.t(`GuestScreens.notes`, { count: state.notes }),
                    groups: t.t(`GuestScreens.groups`, { count: state.groups.length }),
                    email: state.maskedEmail ?? ``,
                  },
                )}
                tags={{ email: address }}
              />
              {confirming.queue !== "empty" && (
                <span class="mt-2 block" data-e2e="taken-unsent">
                  {t.t(
                    confirming.queue === "blocked"
                      ? `GuestScreens.deleteUnchecked`
                      : `GuestScreens.deleteUnsent`,
                  )}
                </span>
              )}
            </>
          }
        />
      )}
    </Stack>
  )
}

/** An option's title and the sentence under it, read together as its name. */
function OptionLabel(
  { title, hint }: { title: string; hint: ComponentChildren },
): JSX.Element {
  return (
    <span class="flex flex-col">
      <span class="font-medium">{title}</span>
      <span class="text-sm text-muted">{hint}</span>
    </span>
  )
}
