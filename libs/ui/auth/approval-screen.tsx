import type { ComponentChildren, JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import { Notice } from "@spy4x/preact-ui/notice"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import { API_TOKENS_MAX, ApiTokenAccess } from "@domain/api-tokens"
import { AuthCard } from "./auth-screen.tsx"
import { PRODUCT_NAME } from "../shell/brand.ts"
import { PublicFrame } from "../shell/frame.tsx"
import { useAppText } from "../shell/i18n.ts"
import { GROUP_PATHS, profilePath, SCREEN_PATHS } from "../shell/progressive.tsx"

/** The names of the approval form's fields, which its route reads. */
export const APPROVAL_FIELDS = {
  group: "groupId",
  access: "access",
  password: "password",
  code: "code",
} as const

/** What was wrong with a submitted approval. */
export type ApprovalError =
  | "groupMissing"
  | "passwordMissing"
  | "passwordInvalid"
  | "codeMissing"
  | "codeInvalid"
  | "failed"

/** Where each error shows, and its key: in `app`, a wrong password's in `errors`. */
const ERRORS: Record<ApprovalError, { at: "group" | "password" | "code" | "form"; key: string }> = {
  groupMissing: { at: "group", key: `ApprovalPage.groupMissing` },
  passwordMissing: { at: "password", key: `ApprovalPage.passwordMissing` },
  passwordInvalid: { at: "password", key: `Reason.PASSWORD_INVALID` },
  codeMissing: { at: "code", key: `ApprovalPage.codeMissing` },
  codeInvalid: { at: "code", key: `ApprovalPage.codeInvalid` },
  failed: { at: "form", key: `ApprovalPage.failed` },
}

export interface ApprovalScreenProps {
  /** Where the form posts: the approval's own address, with the app's query. */
  action: string
  /** Goes back in the hidden `consent_id` field. */
  consentId: string
  /**
   * The app by the name we can stand behind: the host of its client address, or what the person
   * called the credentials it connects with.
   */
  app: string
  /** The name the app gives itself. Nobody checked it. Not shown for credentials. */
  selfName: string
  /** The day the person created the app's credentials, in the reader's format. */
  credentialsCreated?: string
  /** The person's address or username. */
  signedInAs: string
  /** The host the code goes to. */
  redirectHost: string
  /** Whether that host is the person's own computer. */
  loopback: boolean
  /** The day the access ends, in the reader's format. */
  accessEnds: string
  /**
   * The person's groups, at least one. A single one is stated, several are a choice. `replaces` is
   * the day of the approval that a new one for the group replaces, in the reader's format.
   */
  groups: readonly { id: string; name: string; replaces?: string }[]
  /** Whether the app asked to write, so the person may allow it. */
  mayWrite: boolean
  /** Whether the product keeps the notes example, which the access hints name. */
  notes: boolean
  /** Whether the account has a second factor, asked for next to the password. */
  needsCode: boolean
  /** What a refused submit had chosen. The password and the code are never given back. */
  chosen?: { groupId?: string; access?: ApiTokenAccess }
  /** What was wrong or, after too many wrong attempts, how long the form stays locked. */
  error?: ApprovalError | { retryAfterSeconds: number }
}

/**
 * The page that lets a person approve an app that connects over OAuth. The API draws it at
 * `/authorize` as plain HTML, so nothing here needs a script. Every value the app chose itself
 * (`selfName`) is shown as unchecked. Approve comes first in the markup, so Enter in a field never
 * cancels; Cancel skips the browser's checks and needs no password.
 */
export function ApprovalScreen(props: ApprovalScreenProps): JSX.Element {
  const { app, chosen, error, groups, loopback, needsCode, notes, redirectHost } = props
  const t = useAppText()
  const [group] = groups
  const errorAt = (at: "group" | "password" | "code" | "form") =>
    typeof error === "string" && ERRORS[error].at === at ? t.t(ERRORS[error].key) : undefined
  const groupError = errorAt("group")
  const passwordError = errorAt("password")
  const codeError = errorAt("code")
  const formError = typeof error === "object"
    ? lockedText(t, error.retryAfterSeconds)
    : errorAt("form")
  const replaced = groups.filter(({ replaces }) => replaces)
  const accessHint = (label: string, text: string) => (
    <span class="block">
      <Rich
        parts={t.parts(`ApprovalPage.accessHint`, { label: t.t(label), text: t.t(text) })}
        tags={{ label: (label) => <span class="font-medium text-foreground">{label}</span> }}
      />
    </span>
  )
  return (
    <ApprovalFrame>
      <AuthCard
        title={t.t(`ApprovalPage.title`, { app, product: PRODUCT_NAME })}
        description={
          <span class="wrap-anywhere">
            {props.credentialsCreated === undefined
              ? (
                <Rich
                  parts={t.parts(`ApprovalPage.selfNamed`, {
                    selfName: shortened(props.selfName),
                  })}
                  tags={BDI}
                />
              )
              : t.t(`ApprovalPage.ownCredentials`, { date: props.credentialsCreated })}
          </span>
        }
        e2e="approval"
      >
        {formError && (
          <Notice
            tone="danger"
            urgent
            autofocus
            tabIndex={-1}
            class="focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="approval-error"
          >
            {formError}
          </Notice>
        )}
        <form method="post" action={props.action} class="flex flex-col gap-6">
          <input type="hidden" name="consent_id" value={props.consentId} />
          <div class="flex flex-col gap-3 text-sm text-muted">
            <FactList
              facts={[
                {
                  id: "approval-user",
                  label: t.t(`ApprovalPage.signedInAs`),
                  value: <bdi translate={false}>{props.signedInAs}</bdi>,
                },
                {
                  id: "approval-redirect",
                  label: t.t(`ApprovalPage.sendsBackTo`),
                  value: loopback
                    ? t.t(`ApprovalPage.thisComputer`, { redirectHost })
                    : <bdi translate={false}>{redirectHost}</bdi>,
                },
                {
                  id: "approval-ends",
                  label: t.t(`ApprovalPage.accessEnds`),
                  value: t.t(`ApprovalPage.accessEndsValue`, { date: props.accessEnds }),
                },
              ]}
            />
          </div>
          {loopback && (
            <Notice tone="warning" live={false} title={t.t(`ApprovalPage.loopbackTitle`)}>
              {t.t(`ApprovalPage.loopback`, { app })}
            </Notice>
          )}
          <div class="flex flex-col gap-3">
            {groups.length === 1
              ? (
                <p class="text-sm wrap-anywhere" data-e2e="approval-group">
                  <input type="hidden" name={APPROVAL_FIELDS.group} value={group.id} />
                  <Rich
                    parts={t.parts(`ApprovalPage.oneGroup`, { group: group.name })}
                    tags={BDI}
                  />
                </p>
              )
              : (
                <RadioChips
                  legend={
                    <>
                      {t.t(`ApprovalPage.group`)}
                      <span aria-hidden="true" class="ms-1 text-danger">*</span>
                    </>
                  }
                  hint={groupError
                    ? <span class="text-danger" data-e2e="approval-group-error">{groupError}</span>
                    : t.t(`ApprovalPage.groupHint`)}
                  name={APPROVAL_FIELDS.group}
                  class="min-w-0"
                  optionsClass="[&>label]:max-w-full"
                  options={groups.map(({ id, name, replaces }, index) => ({
                    value: id,
                    label: (
                      <bdi class="min-w-0 whitespace-normal wrap-anywhere" title={name}>
                        {name}
                      </bdi>
                    ),
                    inputAttributes: {
                      required: "",
                      ...(replaces ? { "aria-describedby": `approval-replaces-${id}` } : {}),
                      ...(groupError ? { "aria-invalid": "true" } : {}),
                      ...(groupError && index === 0 ? { autofocus: "" } : {}),
                    },
                  }))}
                  defaultValue={chosen?.groupId}
                />
              )}
            {replaced.map(({ id, name, replaces }) => (
              <p
                key={id}
                id={`approval-replaces-${id}`}
                class="text-sm text-muted"
                data-e2e="approval-replaces"
              >
                {groups.length > 1 && (
                  <span class="block font-medium text-foreground wrap-anywhere">
                    <bdi translate={false}>{name}</bdi>
                  </span>
                )}
                {t.t(`ApprovalPage.replaces`, { app, date: replaces! })}
              </p>
            ))}
            {!loopback && (
              <p class="text-sm text-muted">{t.t(`ApprovalPage.oneAccount`, { app })}</p>
            )}
          </div>
          <RadioChips
            legend={t.t(`ApprovalPage.access`)}
            hint={
              <>
                {accessHint(
                  `ApiTokens.readOnly`,
                  notes ? `ApprovalPage.readOnlyHint` : `ApprovalPage.readOnlyDataHint`,
                )}
                {props.mayWrite && accessHint(
                  `ApiTokens.readWrite`,
                  notes ? `ApprovalPage.readWriteHint` : `ApprovalPage.readWriteDataHint`,
                )}
              </>
            }
            name={APPROVAL_FIELDS.access}
            options={[
              { value: String(ApiTokenAccess.READ), label: t.t(`ApiTokens.readOnly`) },
              ...(props.mayWrite
                ? [{ value: String(ApiTokenAccess.WRITE), label: t.t(`ApiTokens.readWrite`) }]
                : []),
            ]}
            defaultValue={String(chosen?.access ?? ApiTokenAccess.READ)}
          />
          <div class="flex flex-col gap-3 text-sm text-muted">
            <p>{t.t(`ApprovalPage.cannot`)}</p>
            <p>{t.t(`ApprovalPage.data`, { app })}</p>
          </div>
          <p class="text-sm font-medium">{t.t(`ApprovalPage.startedByYou`, { app })}</p>
          <Field
            id="approval-password"
            label={t.t(`ApprovalPage.password`)}
            hint={t.t(`ApprovalPage.passwordHint`)}
            error={passwordError}
            required
          >
            <Input
              data-e2e="approval-password"
              name={APPROVAL_FIELDS.password}
              type="password"
              autoComplete="current-password"
              autoFocus={passwordError !== undefined}
            />
          </Field>
          {needsCode && (
            <Field
              id="approval-code"
              label={t.t(`ApprovalPage.code`)}
              hint={t.t(`AuthScreen.codeHint`)}
              error={codeError}
              required
            >
              <Input
                data-e2e="approval-code"
                name={APPROVAL_FIELDS.code}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus={codeError !== undefined}
              />
            </Field>
          )}
          <div class="flex flex-col gap-3">
            <Button type="submit" name="decision" value="approve" data-e2e="approval-approve">
              {t.t(`ApprovalPage.approve`)}
            </Button>
            <Button
              type="submit"
              name="decision"
              value="deny"
              variant="outline"
              formNoValidate
              data-e2e="approval-cancel"
            >
              {t.t(`ApprovalPage.cancel`)}
            </Button>
          </div>
        </form>
      </AuthCard>
    </ApprovalFrame>
  )
}

/** Why an approval cannot go on. None of them leads back to the app: it may not be trusted. */
export type ApprovalDeadEndKind =
  | "expired"
  | "unknown"
  | "unreachable"
  /** An app on a host outside the trusted list, which no retry lets in. */
  | "untrusted"
  | "redirect"
  /** The wrong address, for credentials the person created and can create again. */
  | "redirectOwn"
  /** Credentials another account created. The page names neither them nor the app. */
  | "notYours"
  | "noGroup"
  | "noPassword"
  | "limit"
  | "broken"

/** Where the person finds, deletes and creates the credentials apps connect with. */
const OPEN_CREDENTIALS = {
  label: `ApprovalPage.openCredentials`,
  href: profilePath(`api-tokens`),
}

/** Each dead end's title, sentence and the button that leads on, by their keys in `app`. */
export const APPROVAL_DEAD_ENDS: Record<
  ApprovalDeadEndKind,
  { title: string; text: string; button?: { label: string; href: string } }
> = {
  expired: { title: `ApprovalPage.expiredTitle`, text: `ApprovalPage.expiredText` },
  unknown: {
    title: `ApprovalPage.unknownTitle`,
    text: `ApprovalPage.unknownText`,
    button: OPEN_CREDENTIALS,
  },
  unreachable: { title: `ApprovalPage.unreachableTitle`, text: `ApprovalPage.unreachableText` },
  untrusted: {
    title: `ApprovalPage.untrustedTitle`,
    text: `ApprovalPage.untrustedText`,
    button: OPEN_CREDENTIALS,
  },
  redirect: { title: `ApprovalPage.redirectTitle`, text: `ApprovalPage.redirectText` },
  redirectOwn: {
    title: `ApprovalPage.redirectTitle`,
    text: `ApprovalPage.redirectOwnText`,
    button: OPEN_CREDENTIALS,
  },
  notYours: {
    title: `ApprovalPage.notYoursTitle`,
    text: `ApprovalPage.notYoursText`,
    button: OPEN_CREDENTIALS,
  },
  noGroup: {
    title: `ApprovalPage.noGroupTitle`,
    text: `ApprovalPage.noGroupText`,
    button: { label: `ApprovalPage.createGroup`, href: GROUP_PATHS.new },
  },
  noPassword: {
    title: `ApprovalPage.noPasswordTitle`,
    text: `ApprovalPage.noPasswordText`,
    button: { label: `AuthScreen.openProfile`, href: profilePath("security") },
  },
  limit: {
    title: `ApprovalPage.limitTitle`,
    text: `ApprovalPage.limitText`,
    button: { label: `ApprovalPage.openTokens`, href: profilePath("api-tokens") },
  },
  broken: { title: `ApprovalPage.brokenTitle`, text: `ApprovalPage.brokenText` },
}

/** The page shown instead of the approval form when there is nothing to approve. */
export function ApprovalDeadEnd(
  { kind, app = "" }: { kind: ApprovalDeadEndKind; app?: string },
): JSX.Element {
  const t = useAppText()
  const { title, text, button } = APPROVAL_DEAD_ENDS[kind]
  return (
    <ApprovalFrame>
      <div data-e2e={`approval-${kind}`}>
        <EmptyState
          headingLevel={1}
          title={t.t(title)}
          description={t.t(text, { app, max: API_TOKENS_MAX })}
          action={
            <Button href={button?.href ?? SCREEN_PATHS.home} class="min-h-11">
              {button
                ? t.t(button.label)
                : t.t(`ApprovalPage.openProduct`, { product: PRODUCT_NAME })}
            </Button>
          }
        />
      </div>
    </ApprovalFrame>
  )
}

/**
 * The signed-out pages' frame, without its two controls, which need the app. A long name without
 * spaces breaks inside it instead of widening the page.
 */
function ApprovalFrame({ children }: { children: ComponentChildren }): JSX.Element {
  return (
    <PublicFrame canSignOut={false} onSignOut={() => {}}>
      <div class="wrap-anywhere">{children}</div>
    </PublicFrame>
  )
}

/** The wait after too many wrong attempts, rounded up so that nobody comes back too early. */
function lockedText(t: ReturnType<typeof useAppText>, seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return minutes < 120
    ? t.t(`ApprovalPage.lockedMinutes`, { count: minutes })
    : t.t(`ApprovalPage.lockedHours`, { count: Math.ceil(minutes / 60) })
}

/** A name someone typed keeps its own direction and cannot turn the sentence around it. */
const BDI = { name: (text: string) => <bdi translate={false}>{text}</bdi> }

/** At most 80 characters of a name an app chose, so it cannot push the facts off the screen. */
function shortened(name: string): string {
  const characters = [...name]
  return characters.length > 80 ? `${characters.slice(0, 79).join("")}…` : name
}
