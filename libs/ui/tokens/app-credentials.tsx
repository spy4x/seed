import type { JSX } from "preact"
import { useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { SettingGroup, SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { APP_CREDENTIALS_MAX, type AppCredentials } from "@domain/api-tokens"
import { nameWithClientId, UnbrokenClientIds } from "../shell/client-id.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { type RemovalFailure, RemovalFailures, useNextRowFocus } from "../shell/row-removals.tsx"

/** What the app hands the profile about the Client IDs a person created. */
export interface AppCredentialsProps {
  /** Newest first; `null` while the list is not known yet. */
  credentials: readonly AppCredentials[] | null
  /** Why the list could not be read. */
  error: Message | null
  /** When the list was saved on this device, while it is that copy; `null` for the server's. */
  savedAt: number | null
  /** The credentials being deleted: their own Delete is busy, the others stay usable. */
  deletingIds: ReadonlySet<string>
  /** The deletes that failed, each shown above the list by its row's name. */
  deleteFailures: readonly RemovalFailure[]
  /** Deletes one set, after the person confirmed. */
  onDelete: (credentials: AppCredentials) => void
}

/**
 * The messages the app credentials store sets, by their key in the `app` catalog. The screens show
 * them in the person's language.
 */
export const APP_CREDENTIALS_MESSAGES = {
  /** Reading or deleting failed. */
  failed: `AppCredentials.failed`,
  /** A create failed. */
  createFailed: `AppNewScreen.createFailed`,
  nameMissing: `AppNewScreen.nameMissing`,
  redirectMissing: `AppNewScreen.redirectMissing`,
  /** The address is no whole `https` one. */
  redirectInvalid: `AppNewScreen.redirectInvalid`,
  passwordMissing: `AppNewScreen.passwordMissing`,
  /** The person has as many as one person may have. */
  limit: { key: `AppNewScreen.limit`, values: { max: APP_CREDENTIALS_MAX } },
  /** No answer to a create came back, so the server may have made the credentials. */
  answerLost: `AppNewScreen.answerLost`,
  /** A create was tried offline. */
  offline: `AppNewScreen.offline`,
} as const

/** The host an app sends the person back to, the part of the address a person can check. */
export function redirectHost(redirectUri: string): string {
  return new URL(redirectUri).host
}

/** What a person knows a set by: its app's name, with its Client ID's start when another has it. */
export function credentialsName(one: AppCredentials, all: readonly AppCredentials[]): string {
  return all.some((other) => other.id !== one.id && other.name === one.name)
    ? nameWithClientId(one.name, one.id)
    : one.name
}

/**
 * "App credentials" on the profile: each Client ID the person created, with its app's name, where
 * it sends the person back to, its day and "Delete", which asks first. The secret is never shown
 * here. After a delete focus moves to the next row's Delete, or to `fallback` when none is left.
 */
export function AppCredentialsGroup(
  { credentials, deletingIds, deleteFailures, onDelete, fallback }: AppCredentialsProps & {
    /** What to focus when the last set was deleted. */
    fallback: () => HTMLElement | null | undefined
  },
): JSX.Element | null {
  const t = useAppText()
  const format = useFormat()
  const [asking, setAsking] = useState<AppCredentials | null>(null)
  const list = useRef<HTMLElement | null>(null)
  useNextRowFocus(list, fallback)

  return (
    <>
      <RemovalFailures
        failures={deleteFailures}
        failed={(name, message) =>
          t.t(`AppCredentials.deleteFailed`, { name, reason: messageText(t, message) ?? `` })}
        gone={(name) => t.t(`AppCredentials.alreadyDeleted`, { name })}
        dataE2E="app-credentials-delete-failed"
      />
      {credentials !== null && credentials.length > 0 && (
        <SettingGroup
          title={t.t(`AppCredentials.title`)}
          description={t.t(`AppCredentials.text`)}
          dataE2E="app-credentials"
        >
          <div
            ref={(box) => {
              list.current = box?.querySelector<HTMLElement>(`dl`) ?? null
            }}
          >
            <SettingList>
              {credentials.map((one) => (
                <SettingRow
                  key={one.id}
                  dataE2E={`app-credentials-${one.id}`}
                  label={one.name}
                  value={
                    <span class="flex flex-col items-start gap-1">
                      <span class="[overflow-wrap:anywhere]">
                        {t.t(`AppNewScreen.clientId`)}:{` `}
                        <code dir="ltr" translate={false}>{one.id}</code>
                      </span>
                      <span class="[overflow-wrap:anywhere]">
                        <Rich
                          parts={t.parts(`AppCredentials.redirect`, {
                            redirectHost: redirectHost(one.redirectUri),
                          })}
                          tags={{ host: (text) => <bdi translate={false}>{text}</bdi> }}
                        />
                      </span>
                      <span>
                        <Rich
                          parts={t.parts(`AppCredentials.created`, {
                            date: format.date(one.createdAt),
                          })}
                          tags={{ date: (text) => <time dateTime={one.createdAt}>{text}</time> }}
                        />
                      </span>
                    </span>
                  }
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class={TOUCH_TARGET}
                      busy={deletingIds.has(one.id)}
                      data-e2e={`app-credentials-delete-${one.id}`}
                      onClick={() => setAsking(one)}
                    >
                      <Rich
                        parts={t.parts(`AppCredentials.deleteNamed`, {
                          name: credentialsName(one, credentials),
                        })}
                        tags={{
                          name: (text) => <span class="sr-only" translate={false}>{text}</span>,
                        }}
                      />
                    </Button>
                  }
                />
              ))}
            </SettingList>
          </div>
        </SettingGroup>
      )}
      {asking && (
        <ConfirmDialog
          title={
            <Rich
              parts={t.parts(`AppCredentials.deleteTitle`, {
                name: credentialsName(asking, credentials ?? []),
              })}
              tags={{
                name: (text) => (
                  <bdi translate={false}>
                    <UnbrokenClientIds text={text} />
                  </bdi>
                ),
              }}
            />
          }
          message={t.t(`AppCredentials.deleteMessage`)}
          confirmLabel={t.t(`AppCredentials.delete`)}
          cancelLabel={t.t(`AppCredentials.cancel`)}
          tone="danger"
          dataE2E="app-credentials-delete-confirm"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            onDelete(asking)
          }}
        />
      )}
    </>
  )
}
