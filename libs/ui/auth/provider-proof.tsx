import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { Cluster, Stack } from "@spy4x/preact-ui/layout"
import {
  OAUTH_PROVIDER_NAMES,
  type OAuthProviderId,
  PROVIDER_PROOF_MINUTES,
  type SignInMethod,
} from "@domain/identity"
import { providerStartPath } from "./auth-screen.tsx"
import { SCREEN_PATHS, withNext } from "../shell/progressive.tsx"
import { useAppText } from "../shell/i18n.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/**
 * What an account with no password confirms a step with, where the others type their password:
 * a sign-in with one of its providers or passkeys a moment ago.
 */
export interface ProviderProof {
  /** The providers the account signs in with. */
  providers: readonly OAuthProviderId[]
  /** The account has a passkey. */
  passkeys?: boolean
  /** A sign-in code reaches the account: it has a proven address. */
  emailLink?: boolean
  /** This device signed in with one of them less than `PROVIDER_PROOF_MINUTES` minutes ago. */
  fresh: boolean
  /**
   * Signs in again with a passkey without leaving the page. Left out, the notice offers no passkey
   * button, and the person signs in again from the sign-in page.
   */
  onPasskey?: () => void
  /** That sign-in is running: the passkey button waits. */
  passkeyPending?: boolean
}

/**
 * The proof an account with these sign-in methods confirms with, or `null` for an account that
 * has a password, or while the methods are not known. `emailLink` says a sign-in link reaches the
 * account, which then needs no linked method at all: one made by a link has none.
 */
export function providerProofOf(
  methods: readonly SignInMethod[] | null | undefined,
  fresh: boolean,
  emailLink = false,
): ProviderProof | null {
  if (!methods || (methods.length === 0 && !emailLink)) return null
  const providers: OAuthProviderId[] = []
  let passkeys = false
  for (const { kind } of methods) {
    if (kind === "password") return null
    if (kind === "passkey") passkeys = true
    else providers.push(kind)
  }
  return emailLink ? { providers, passkeys, emailLink, fresh } : { providers, passkeys, fresh }
}

/**
 * The account's ways in, as one phrase for a sentence: "Google or a passkey". A passkey and an
 * e-mail code are named too, so an account with neither provider still gets a whole sentence.
 */
export function proofMethods(proof: ProviderProof, t: Translator<string>): string {
  const names = proof.providers.map((provider) => OAUTH_PROVIDER_NAMES[provider])
  if (proof.passkeys) names.push(t.t(`ProviderProof.passkey`))
  if (proof.emailLink) names.push(t.t(`ProviderProof.link`))
  return new Intl.ListFormat(t.language, { type: `disjunction` }).format(names)
}

/**
 * Stands where a dialog would ask for the password. After a sign-in a moment ago it says that no
 * password is needed. Otherwise it sends the person to the provider to sign in again, with `next`
 * as the page to come back to; each link is a plain one, because the browser must leave the app.
 */
export function ProviderProofNotice(
  { proof, next }: { proof: ProviderProof; next: string },
): JSX.Element {
  const t = useAppText()
  const methods = proofMethods(proof, t)
  if (proof.fresh) {
    return (
      <p class="text-sm text-muted" data-e2e="provider-proof-fresh">
        {t.t(`ProviderProof.fresh`, { methods })}
      </p>
    )
  }
  return (
    <Stack gap="sm" data-e2e="provider-proof-needed">
      <p class="text-sm">
        {t.t(`ProviderProof.needed`, { methods, count: PROVIDER_PROOF_MINUTES })}
      </p>
      <Cluster>
        {proof.passkeys && proof.onPasskey && (
          <Button
            type="button"
            variant="secondary"
            busy={proof.passkeyPending}
            busyLabel={t.t(`AuthScreen.waitingDevice`)}
            onClick={proof.onPasskey}
            data-e2e="provider-proof-passkey"
          >
            {t.t(`ProviderProof.passkeyAgain`)}
          </Button>
        )}
        {proof.providers.map((provider) => (
          <Button
            key={provider}
            href={providerStartPath(provider, next)}
            variant="secondary"
            data-e2e={`provider-proof-${provider}`}
          >
            {t.t(`ProviderProof.providerAgain`, { provider: OAUTH_PROVIDER_NAMES[provider] })}
          </Button>
        ))}
        {proof.emailLink && (
          // A plain link: the code page reloads into the app once the code is used.
          <Button
            href={withNext(SCREEN_PATHS.signInCode, next)}
            variant="secondary"
            data-e2e="provider-proof-link"
          >
            {t.t(`AuthScreen.emailSignInCode`)}
          </Button>
        )}
      </Cluster>
    </Stack>
  )
}
