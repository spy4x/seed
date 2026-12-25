import type { ComponentProps, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { CopyBlock } from "@spy4x/preact-ui/copy-block"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import type { AppCredentialsCreateResponse } from "@domain/api-tokens"
import { ApiDocsLink } from "./api-tokens.tsx"
import { APP_CREDENTIALS_MESSAGES } from "./app-credentials.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { useWaited } from "../notes/notes-screen.tsx"
import { GROUP_PATHS, type Navigate, profilePath, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** The create form's fields, as typed. */
export interface AppNewFormValues {
  name: string
  redirectUri: string
  /** The person's current password, which the API asks for before it makes credentials. */
  password: string
}

/** The create form's errors: one per field, and one for the form. */
export interface AppNewFormErrors {
  name: Message | null
  redirectUri: Message | null
  password: Message | null
  /** Why the create failed, when no field owns it; shown under the form. */
  form: Message | null
}

export interface AppNewScreenProps {
  /** The address an app connects to, `https://app.example.com/api/v1/mcp`. */
  address: string
  /**
   * What the person may do: `ready` shows the form, `noPassword` a way to set a password in its
   * place, `noGroup` a way to create a group in place of the whole page.
   */
  access: `loading` | `ready` | `noPassword` | `noGroup`
  values: AppNewFormValues
  onValueChange: <K extends keyof AppNewFormValues>(field: K, value: AppNewFormValues[K]) => void
  errors: AppNewFormErrors
  /** A create is in flight. */
  pending: boolean
  /** The credentials just made. Given, the page shows the ID and the secret, once. */
  created: AppCredentialsCreateResponse | null
  /** The device has no network: creating needs one, which the page says above the form. */
  offline?: boolean
  onCreate: () => void
  /** The secret reached the person: its button worked, or they copied its selected text. */
  onSecretCopied: () => void
  /** Done, after the secret. */
  onDone: () => void
  /** Writes to the clipboard; `false`, a throw or a rejection means it did not work. */
  copy: NonNullable<ComponentProps<typeof CopyBlock>[`copy`]>
  navigate?: Navigate
  /** How to connect an app, on the product's website; without one, no link to it shows. */
  docsHref?: string | null
}

/** A copied value stays marked, so of two values the person sees which one is still to copy. */
const COPIED_STAYS_MS = 2 ** 31 - 1

/**
 * `/apps/new`: connects an app, such as an AI assistant, to one of the person's groups. First the
 * server's address, all that most apps need; then a form that makes a Client ID and a Client secret
 * for an app that asks for them. Once made, the same page shows both, the secret only this once.
 */
export function AppNewScreen(props: AppNewScreenProps): JSX.Element {
  const { address, access, created, copy, navigate, docsHref } = props
  const t = useAppText()
  if (created) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`AppNewScreen.copyTitle`)} titleDataE2E="app-new-title" />
        <CreatedCredentials {...props} created={created} />
      </Stack>
    )
  }
  return (
    <Stack gap="xl">
      <PageHeader
        title={t.t(`AppNewScreen.title`)}
        titleDataE2E="app-new-title"
        back={{ href: profilePath(`api-tokens`), label: t.t(`AppNewScreen.back`) }}
        navigate={navigate}
      />
      {access === `noGroup`
        ? (
          <div data-e2e="app-no-group">
            <Card>
              <EmptyState
                inset
                headingLevel={2}
                title={t.t(`ApprovalPage.noGroupTitle`)}
                description={t.t(`AppNewScreen.noGroupText`)}
                action={
                  <Button href={GROUP_PATHS.new} navigate={navigate}>
                    {t.t(`ApprovalPage.createGroup`)}
                  </Button>
                }
              />
            </Card>
          </div>
        )
        : (
          <>
            <p class="text-sm text-muted">
              {t.t(`AppNewScreen.intro`)}
              {docsHref && (
                <>
                  {" "}
                  <ApiDocsLink href={docsHref} dataE2E="app-docs">
                    {t.t(`AppNewScreen.docs`)}
                  </ApiDocsLink>
                </>
              )}
            </p>
            <section aria-labelledby="app-address-title" class={FORM_WIDTH}>
              <Stack gap="sm">
                <h2 id="app-address-title" class="text-lg font-semibold">
                  {t.t(`AppNewScreen.addressTitle`)}
                </h2>
                <p class="text-sm">{t.t(`AppNewScreen.addressText`)}</p>
                <CopyValue
                  text={address}
                  copy={copy}
                  copyLabel={t.t(`AppNewScreen.copyAddress`)}
                  dataE2E="app-address"
                />
                <p class="text-sm text-muted">{t.t(`AppNewScreen.addressEnough`)}</p>
              </Stack>
            </section>
            <section aria-labelledby="app-credentials-title" class={FORM_WIDTH}>
              <Stack>
                <Stack gap="sm">
                  <h2 id="app-credentials-title" class="text-lg font-semibold">
                    {t.t(`AppNewScreen.credentialsTitle`)}
                  </h2>
                  <p class="text-sm">{t.t(`AppNewScreen.credentialsText`)}</p>
                </Stack>
                <CredentialsStep {...props} />
              </Stack>
            </section>
          </>
        )}
    </Stack>
  )
}

/** The second step: the form, or what stands in for it. */
function CredentialsStep(props: AppNewScreenProps): JSX.Element | null {
  const { access, navigate } = props
  const t = useAppText()
  const waited = useWaited(access === `loading`)
  if (access === `loading`) {
    return waited
      ? (
        <div data-e2e="app-loading">
          <LoadingSkeleton rows={3} />
        </div>
      )
      : null
  }
  if (access === `noPassword`) {
    return (
      <div data-e2e="app-no-password">
        <Stack>
          <p class="text-sm">{t.t(`AppNewScreen.noPassword`)}</p>
          <div>
            <Button href={profilePath(`security`)} navigate={navigate} variant="outline">
              {t.t(`AuthScreen.openProfile`)}
            </Button>
          </div>
        </Stack>
      </div>
    )
  }
  return <CreateForm {...props} />
}

function CreateForm(
  { values, onValueChange, errors, pending, offline = false, onCreate, navigate }:
    AppNewScreenProps,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAppText()
  // A refused submit lands the person on the first field to fix, or on the message under the form.
  useEffect(() => {
    const first = ([`name`, `redirectUri`, `password`] as const).find((field) => errors[field])
    if (first) box.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus()
  }, [errors.name, errors.redirectUri, errors.password])

  return (
    <ScreenForm pending={pending} onSubmit={onCreate}>
      <div ref={box}>
        <Stack>
          {offline && (
            <div data-e2e="app-offline">
              <Notice title={t.t(`ApiTokenNewScreen.offlineTitle`)}>
                {t.t(APP_CREDENTIALS_MESSAGES.offline)}
              </Notice>
            </div>
          )}
          <Field
            id="app-name"
            label={t.t(`AppNewScreen.name`)}
            hint={t.t(`AppNewScreen.nameHint`)}
            error={messageText(t, errors.name)}
            required
          >
            <Input
              data-e2e="app-name"
              name="name"
              autocomplete="off"
              value={values.name}
              onInput={(e) => onValueChange(`name`, e.currentTarget.value)}
              required
            />
          </Field>
          <Field
            id="app-redirect"
            label={t.t(`AppNewScreen.redirect`)}
            hint={t.t(`AppNewScreen.redirectHint`)}
            error={messageText(t, errors.redirectUri)}
            required
          >
            <Input
              data-e2e="app-redirect"
              name="redirectUri"
              type="url"
              autocomplete="off"
              dir="ltr"
              value={values.redirectUri}
              onInput={(e) => onValueChange(`redirectUri`, e.currentTarget.value)}
              required
            />
          </Field>
          <Field
            id="app-password"
            label={t.t(`AppNewScreen.password`)}
            hint={t.t(`AppNewScreen.passwordHint`)}
            error={messageText(t, errors.password)}
            required
          >
            <Input
              data-e2e="app-password"
              name="password"
              type="password"
              autocomplete="current-password"
              value={values.password}
              onInput={(e) => onValueChange(`password`, e.currentTarget.value)}
              required
            />
          </Field>
          <ErrorState focusOnAppear message={messageText(t, errors.form)} dataE2E="app-error" />
          {(errors.form === APP_CREDENTIALS_MESSAGES.limit ||
            errors.form === APP_CREDENTIALS_MESSAGES.answerLost) && (
              // Both messages send the person to the list of their credentials.
              <div class="text-center">
                <Button
                  href={profilePath(`api-tokens`)}
                  navigate={navigate}
                  variant="outline"
                  class="min-h-11 sm:min-h-9"
                  data-e2e="app-error-list"
                  // "You haven't created these credentials yet" would contradict a lost answer.
                  data-unsaved-ok={errors.form === APP_CREDENTIALS_MESSAGES.answerLost || undefined}
                >
                  {t.t(`ApprovalPage.openTokens`)}
                </Button>
              </div>
            )}
          {
            // On a phone the primary button is on top at full width, Cancel under it; from `sm` up
            // they are a row at the right, the primary button last.
          }
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              href={profilePath(`api-tokens`)}
              navigate={navigate}
              variant="ghost"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="app-cancel"
            >
              {t.t(`AppNewScreen.cancel`)}
            </Button>
            <Button
              type="submit"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="app-create"
              busy={pending}
              busyLabel={t.t(`AppNewScreen.creating`)}
            >
              {t.t(`AppNewScreen.create`)}
            </Button>
          </div>
        </Stack>
      </div>
    </ScreenForm>
  )
}

/**
 * A value to paste into the app and its copy control. When the clipboard refuses, the text under it
 * says how to go on: the value stays selectable.
 */
function CopyValue(
  { label, text, copy, copyLabel, onCopied, dataE2E }: {
    /** The value's name, above it. */
    label?: string
    text: string
    copy: AppNewScreenProps[`copy`]
    copyLabel: string
    /** The value reached the clipboard, by the button or by hand. */
    onCopied?: () => void
    dataE2E: string
  },
): JSX.Element {
  const t = useAppText()
  const [failed, setFailed] = useState(false)
  const copyText: typeof copy = async (value) => {
    let worked = false
    try {
      worked = await copy(value) !== false
    } finally {
      setFailed(!worked)
    }
    if (worked) onCopied?.()
    return worked
  }
  return (
    <div
      data-e2e={dataE2E}
      class="flex flex-col gap-1"
      onCopy={(event) => {
        if (event.currentTarget.ownerDocument.getSelection()?.toString().includes(text)) {
          onCopied?.()
        }
      }}
    >
      {label && <p class="text-sm font-medium">{label}</p>}
      <CopyBlock
        text={text}
        copy={copyText}
        copyLabel={copyLabel}
        copiedLabel={t.t(`AppNewScreen.copied`)}
        failedLabel={t.t(`AppNewScreen.copyFailed`)}
        copiedForMs={COPIED_STAYS_MS}
      />
      {failed && (
        // The control announces the same words, so a screen reader hears them once.
        <p class="text-sm text-danger" aria-hidden="true">{t.t(`AppNewScreen.copyFailed`)}</p>
      )}
    </div>
  )
}

/**
 * The server address, the Client ID and the Client secret, which the app asks for in one form, each
 * with its own copy control, what to do with them and Done. Focus moves to the first copy control,
 * the one thing to do next.
 */
function CreatedCredentials(
  { address, created, copy, onSecretCopied, onDone }: AppNewScreenProps & {
    created: AppCredentialsCreateResponse
  },
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAppText()
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>(`button`)?.focus()
  }, [])
  return (
    <div ref={box} class={FORM_WIDTH}>
      <Stack>
        <Notice tone="warning" live={false} data-e2e="app-copy-now">
          {t.t(`AppNewScreen.copyNow`)}
        </Notice>
        <CopyValue
          label={t.t(`AppNewScreen.address`)}
          text={address}
          copy={copy}
          copyLabel={t.t(`AppNewScreen.copyAddress`)}
          dataE2E="app-address"
        />
        <CopyValue
          label={t.t(`AppNewScreen.clientId`)}
          text={created.credentials.id}
          copy={copy}
          copyLabel={t.t(`AppNewScreen.copyId`)}
          dataE2E="app-client-id"
        />
        <CopyValue
          label={t.t(`AppNewScreen.clientSecret`)}
          text={created.secret}
          copy={copy}
          copyLabel={t.t(`AppNewScreen.copySecret`)}
          onCopied={onSecretCopied}
          dataE2E="app-client-secret"
        />
        <p class="text-sm">{t.t(`AppNewScreen.next`)}</p>
        <p class="text-sm text-muted">{t.t(`AppNewScreen.lostSecret`)}</p>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            class="min-h-11 w-full sm:min-h-9 sm:w-auto"
            data-e2e="app-done"
            onClick={onDone}
          >
            {t.t(`AppNewScreen.done`)}
          </Button>
        </div>
      </Stack>
    </div>
  )
}
