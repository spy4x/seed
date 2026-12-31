/**
 * The app's sign-in instance, built from the environment, and the guards the routes use. Not
 * `@server/auth` (`libs/server/auth`), which stores sign-in state, nor JSR's `@spy4x/server/auth`.
 *
 * @module
 */
import { logger } from "./log.ts"
import { createKvOAuthFlowStore } from "@spy4x/server/auth/oauth"
import { freePlanAllowsNothing } from "@domain/billing"
import { createInvitationPlanOf, referralsOn } from "../features/billing/config.ts"
import { billingSetup } from "./billing.ts"
import { kv } from "./cache.ts"
import { config } from "./config.ts"
import { passkeyOrigins } from "./android-app.ts"
import { db } from "./db.ts"
import { enabledOAuthProviders } from "./oauth-providers.ts"
import { createSignIn } from "./sign-in.ts"

/** In the demo, how long a new guest's start waits for its sample groups (docs/demo.md). */
const DEMO_GUEST_STARTER_DATA_WAIT_MS = 10_000

/** The app's sign-in, configured from the environment. */
export const signIn = createSignIn({
  db,
  pepper: config.authPepper,
  cookieSecret: config.authCookieSecret,
  secureCookie: !config.isDev,
  sessionMinutes: config.authSessionDurationMin,
  totpIssuer: config.domain,
  guests: config.guestMode,
  guestStarterDataWaitMs: config.demo ? DEMO_GUEST_STARTER_DATA_WAIT_MS : 0,
  signUp: config.signUp,
  invitationPlan: (tx, groupId) => createInvitationPlanOf(tx.billing, billingSetup)(groupId),
  // With billing off nobody is limited by a plan, whatever the free one allows.
  freePlanAllowsNothing: billingSetup.provider !== null && freePlanAllowsNothing(),
  referrals: referralsOn(billingSetup),
  oauth: {
    providers: enabledOAuthProviders(config.oauth),
    origin: config.webAppUrl,
    // In Valkey, so a flow started on one API process finishes on another.
    flows: createKvOAuthFlowStore(kv),
  },
  // The passkeys belong to the web app's host; the API answers on the same site. The Android app's
  // WebView signs with its own origin, one per signing key (docs/android.md, "Passkeys").
  passkeys: {
    rp: {
      id: new URL(config.webAppUrl).hostname,
      name: config.domain,
      origins: passkeyOrigins(config.webAppUrl, config.androidApp),
    },
    // In Valkey, whose `take` is atomic: a challenge is answered once, on any API process.
    kv,
    log: (message) => logger.warn(message),
  },
})

export const { parseAuth, isAuthenticated1FA, isAuthenticated2FA } = signIn.auth
