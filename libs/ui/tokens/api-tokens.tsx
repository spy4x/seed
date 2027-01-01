import type { JSX } from "preact"
import { useRef, useState } from "preact/hooks"
import { IconExternalLink, IconKey } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { SavedCopyNotice } from "@spy4x/preact-system/saved-copy-notice"
import { type ApiToken, ApiTokenAccess } from "@domain/api-tokens"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { clientIdStart, nameWithClientId, UnbrokenClientIds } from "../shell/client-id.tsx"
import { API_TOKEN_PATHS, APP_PATHS, type Navigate } from "../shell/progressive.tsx"
import { SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { useFormat, When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { AppCredentialsGroup, type AppCredentialsProps } from "./app-credentials.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { type RemovalFailure, RemovalFailures, useNextRowFocus } from "../shell/row-removals.tsx"

export interface ApiTokensProps {
  /** Live tokens, newest first; `null` while the list is not known yet. */
  tokens: readonly ApiToken[] | null
  /** The Client IDs the person created for apps, under the tokens. */
  credentials: AppCredentialsProps
  /**
   * The person is in a group a token may be made for. Without one, "Connect an app" and "New token"
   * are left out.
   */
  canCreate: boolean
  /**
   * Why the list could not be read; shown above the list. One of
   * {@link API_TOKEN_MESSAGES}, or the API's own message.
   */
  error: Message | null
  /** The tokens and apps being revoked: their own Revoke is busy, the others stay usable. */
  revokingIds: ReadonlySet<string>
  /** The revokes that failed, each shown above the list by its row's name. */
  revokeFailures: readonly RemovalFailure[]
  /**
   * When the list was taken from the server, in epoch milliseconds, while it is the copy saved on
   * this device (the server is unreachable). The screen then says how old the list is. Leave it
   * out, or pass `null`, for the server's answer.
   */
  savedAt?: number | null
  /** Revokes one token, after the person confirmed. */
  onRevoke: (token: ApiToken) => void
  navigate?: Navigate
  /** The API reference on the product's website; without one, no link to it shows. */
  docsHref?: string | null
}

/**
 * The messages the API tokens store sets when the API gave none, by their key in the `app` catalog.
 * The screens show them in the person's language.
 */
export const API_TOKEN_MESSAGES = {
  /** Reading or revoking failed. */
  failed: `ApiTokens.failed`,
  /** The approval was replaced by a newer one of the same app, which is still in the list. */
  stillApproved: `ApiTokens.stillApproved`,
  /** A create failed. */
  createFailed: `ApiTokenNewScreen.createFailed`,
  /** The form was sent without a name. */
  nameMissing: `ApiTokenNewScreen.nameMissing`,
  /** The form was sent without the password. */
  passwordMissing: `ApiTokenNewScreen.passwordMissing`,
  /** A create was tried offline. */
  offline: `ApiTokenNewScreen.offline`,
} as const

/** A store's message for the screen, in the person's current language. */
export function tokenMessage(t: Translator<string>, message: Message | null): string | null {
  return messageText(t, message)
}

/**
 * A link to the API reference, which opens in a new tab: on the create page a same-tab link would
 * lose a half-filled form, or the secret that is shown once.
 */
export function ApiDocsLink(
  { href, dataE2E, children }: { href: string; dataE2E: string; children: string },
): JSX.Element {
  const t = useAppText()
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      class="pc-link inline-flex items-center gap-1"
      data-e2e={dataE2E}
    >
      {children}
      <IconExternalLink class="size-4" aria-hidden="true" />
      <span class="sr-only">{t.t(`ApiDocsLink.newTab`)}</span>
    </a>
  )
}

/**
 * An app's Client ID when another app in the list has the same name and the person can find the ID
 * in "App credentials"; `null` when the name alone tells the row apart.
 */
function tellingClientId(token: ApiToken, tokens: readonly ApiToken[]): string | null {
  const id = token.app?.clientId
  if (id === undefined || !isUuid(id)) return null
  const clashes = tokens.some((other) =>
    other.app && other.app.clientId !== id && other.name === token.name
  )
  return clashes ? id : null
}

/** What a person knows the row by, in the list of `tokens` it stands in. */
export function rowName(token: ApiToken, tokens: readonly ApiToken[]): string {
  const clientId = tellingClientId(token, tokens)
  return clientId ? nameWithClientId(token.name, clientId) : token.name
}

/**
 * "API tokens and apps" on the profile: each live token and approved app with its group, access,
 * expiry and last use, and "Revoke", which asks first, then the Client IDs created for apps. After a
 * revoke focus moves to the next row's Revoke that is not busy, else to "Connect an app", which opens
 * `/apps/new`. "New token" opens `/tokens/new`; each shows a new secret once.
 */
export function ApiTokens(props: ApiTokensProps): JSX.Element {
  const { tokens, credentials, canCreate, error, revokingIds, navigate, docsHref } = props
  const [asking, setAsking] = useState<ApiToken | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement | null>(null)
  const connectApp = () => box.current?.querySelector<HTMLElement>(`[data-e2e=app-connect-open]`)
  useNextRowFocus(list, connectApp)
  const t = useAppText()
  // Each reason once: when the server is away both lists fail with the same words, and a failed
  // removal gives them as its own reason.
  const removalReasons = new Set(
    [...props.revokeFailures, ...credentials.deleteFailures].map((one) =>
      tokenMessage(t, one.message)
    ),
  )
  const [failure, credentialsFailure] = [error, credentials.error].map((one) => {
    const text = tokenMessage(t, one)
    return removalReasons.has(text) ? null : text
  })

  const actions = canCreate && (
    <div class={`flex flex-wrap gap-2 ${tokens?.length === 0 ? `justify-center` : ``}`}>
      <Button href={APP_PATHS.new} navigate={navigate} data-e2e="app-connect-open">
        {t.t(`ApiTokens.connectApp`)}
      </Button>
      <Button
        href={API_TOKEN_PATHS.new}
        navigate={navigate}
        variant="secondary"
        data-e2e="api-token-create-open"
      >
        {t.t(`ApiTokens.new`)}
      </Button>
    </div>
  )

  const docsLine = docsHref && (
    <p class="text-sm text-muted">
      <ApiDocsLink href={docsHref} dataE2E="api-tokens-docs">
        {t.t(`ApiTokens.howToUse`)}
      </ApiDocsLink>
    </p>
  )

  return (
    // A name, such as an app's host, may be one long word, here and in the dialogs.
    <div ref={box} class="flex flex-col gap-4 wrap-anywhere" data-e2e="api-tokens">
      <ErrorState message={failure} />
      <ErrorState message={credentialsFailure === failure ? null : credentialsFailure} />
      <RemovalFailures
        failures={props.revokeFailures}
        failed={(name, message) =>
          t.t(`ApiTokens.revokeFailed`, { name, reason: tokenMessage(t, message) ?? `` })}
        gone={(name) => t.t(`ApiTokens.alreadyEnded`, { name })}
        dataE2E="api-token-revoke-failed"
      />
      <SavedCopyNotice
        savedAt={props.savedAt ?? credentials.savedAt}
        // The title names the list, because the signed-in devices' notice sits on the same page and
        // a screen reader would hear two identical ones.
        labels={{
          title: t.t(`ApiTokens.savedCopyTitle`),
          body: (time) => t.t(`ApiTokens.savedCopyBody`, { time }),
        }}
        data-e2e="api-tokens-saved-copy"
      />
      {tokens === null
        // A failed first read has nothing to list: the error above says why, not "Loading".
        ? error === null && <p class="text-sm text-muted">{t.t(`ApiTokens.loading`)}</p>
        : tokens.length === 0
        ? (
          <>
            <Card>
              {/* Inside the section's own card, like every other section, not a dashed box. */}
              <EmptyState
                icon={<IconKey class="size-6" />}
                title={t.t(`ApiTokens.emptyTitle`)}
                headingLevel={3}
                inset
                description={t.t(`ApiTokens.emptyText`)}
                action={actions || undefined}
              />
            </Card>
          </>
        )
        : (
          <>
            {actions}
            <div
              ref={(rows) => {
                list.current = rows?.querySelector<HTMLElement>(`dl`) ?? null
              }}
            >
              <SettingList>
                {tokens.map((token) => (
                  <SettingRow
                    key={token.id}
                    dataE2E={`api-token-${token.id}`}
                    label={token.name}
                    value={<TokenDetails token={token} clientId={tellingClientId(token, tokens)} />}
                    action={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        class={TOUCH_TARGET}
                        busy={revokingIds.has(token.id)}
                        data-e2e={`api-token-revoke-${token.id}`}
                        onClick={() => setAsking(token)}
                      >
                        <Rich
                          parts={t.parts(`ApiTokens.revokeNamed`, { name: rowName(token, tokens) })}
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
            <p class="text-sm text-muted">{t.t(`ApiTokens.passwordRevokes`)}</p>
          </>
        )}
      <AppCredentialsGroup
        {...credentials}
        fallback={connectApp}
      />
      {tokens !== null && docsLine}

      {asking && (
        <ConfirmDialog
          title={
            <Rich
              parts={t.parts(asking.app ? `ApiTokens.revokeAppTitle` : `ApiTokens.revokeTitle`, {
                name: rowName(asking, tokens ?? []),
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
          message={t.t(asking.app ? `ApiTokens.revokeAppMessage` : `ApiTokens.revokeMessage`)}
          confirmLabel={t.t(asking.app ? `ApiTokens.revokeApp` : `ApiTokens.revoke`)}
          cancelLabel={t.t(`ApiTokens.cancel`)}
          tone="danger"
          dataE2E="api-token-revoke-confirm"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            props.onRevoke(asking)
          }}
        />
      )}
    </div>
  )
}

/**
 * The group and access on one line, then when the token expires and when it was last used, one
 * line each, so a narrow screen never strands a separator. An app also has a badge, the host it
 * sends the person back to, the unchecked name it gives itself and, with `clientId`, the start of
 * that ID.
 */
function TokenDetails(
  { token, clientId }: { token: ApiToken; clientId: string | null },
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  return (
    <span class="flex flex-col items-start gap-1" data-e2e="api-token-details">
      <span class="flex flex-wrap items-center gap-2">
        {token.app && (
          <span data-e2e="api-token-app">
            <Badge text={t.t(`ApiTokens.appBadge`)} tone="primary" variant="outline" />
          </span>
        )}
        <span class="wrap-anywhere" translate={false}>{token.groupName}</span>
        <Badge
          text={t.t(
            token.access === ApiTokenAccess.WRITE ? `ApiTokens.readWrite` : `ApiTokens.readOnly`,
          )}
          tone={token.access === ApiTokenAccess.WRITE ? "warning" : "neutral"}
          variant="outline"
        />
      </span>
      {token.app?.host && token.app.host !== token.name && (
        <span class="wrap-anywhere">
          <Rich
            parts={t.parts(`AppCredentials.redirect`, { redirectHost: token.app.host })}
            tags={{ host: (text) => <bdi translate={false}>{text}</bdi> }}
          />
        </span>
      )}
      {token.app?.selfName && (
        <span class="wrap-anywhere">
          <Rich
            parts={t.parts(`ApiTokens.selfNamed`, { selfName: token.app.selfName })}
            tags={{ name: (text) => <bdi translate={false}>{text}</bdi> }}
          />
        </span>
      )}
      {clientId && (
        <span>
          {t.t(`AppNewScreen.clientId`)}:{` `}
          <code dir="ltr" class="whitespace-nowrap" translate={false}>
            {clientIdStart(clientId)}
          </code>
        </span>
      )}
      <span>
        {token.expiresAt
          ? (
            <Rich
              parts={t.parts(`ApiTokens.expires`, { date: format.date(token.expiresAt) })}
              tags={{ date: (text) => <time dateTime={token.expiresAt!}>{text}</time> }}
            />
          )
          : t.t(`ApiTokens.neverExpires`)}
      </span>
      <span>
        {token.lastUsedAt
          ? (
            <Rich
              parts={t.parts(`ApiTokens.lastUsed`, { when: `` })}
              tags={{ when: () => <When at={token.lastUsedAt!} /> }}
            />
          )
          : t.t(`ApiTokens.neverUsed`)}
      </span>
    </span>
  )
}
