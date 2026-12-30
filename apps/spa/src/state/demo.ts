import { signal } from "@preact/signals"
import { benchmarkLocalData } from "../modules.ts"
import type { RuntimeConfig, SignUpMode } from "../runtime-config.ts"

/**
 * Whether the public demo is on (docs/demo.md), from `/config.json`. `main.tsx` sets it before the
 * first render; the sign-in and sign-up pages then say so.
 */
export const demoMode = signal(false)

/** Without the runtime config, guest entry cannot tell whether to show the demo notice. */
export const configUnavailable = signal(false)

/** The real product's sign-up page, from `/config.json`, which the demo's guest banner links to. */
export const demoSignUpUrl = signal<string | null>(null)

/** Whether this is a development build (Vite's `import.meta.env.DEV`); `main.tsx` sets it. */
export const devBuild = signal(false)

/**
 * Whether the benchmark page exists: in a development build and on the public demo only,
 * and never without the local-data module it measures. Elsewhere `/benchmark` sends the visitor to
 * the notes, the palette leaves it out, and its code is never loaded.
 */
export function benchmarkOpen(): boolean {
  return (devBuild.value || demoMode.value) && benchmarkLocalData !== null
}

/** The benchmark page's `r` and `c` while it is open, for the frame's shortcuts; else `null`. */
export const benchmarkPageActions = signal<{ run(): void; copy(): void } | null>(null)

/**
 * Whether "Try it now" is offered (docs/guests.md), from `/config.json`: on unless the
 * container sets `GUEST_MODE=false` or `SIGN_UP=invite`. The API refuses a guest too when it is off.
 */
export const guestMode = signal(true)

/**
 * Who may make an account on this server (docs/deploy.md, "Who may sign up"), from
 * `/config.json`'s `signUp`. Under `invite` the sign-up form shows only on an invitation link.
 */
export const signUpMode = signal<SignUpMode>(`open`)

/** Whether guests are offered: the switch is on and sign-up is open, as the API decides. */
export function guestsOffered(config: Pick<RuntimeConfig, `guest` | `signUp`>): boolean {
  return config.guest !== false && config.signUp !== `invite`
}

/**
 * The public website's origin, such as `https://www.example.com`, from `/config.json`'s `site`
 * (`MPA_DOMAIN`), or `null` without a website. Sign-up links to its terms, privacy notice and
 * pricing page.
 */
export const siteOrigin = signal<string | null>(null)

/**
 * `/config.json`'s `securityPage` (`SECURITY_PAGE`) as it was written: the website's page on how
 * data is protected, or `null` without one. Sign-up links to it when `securityPagePath` takes it.
 */
export const securityPage = signal<string | null>(null)

/** Whether this server sells plans (`billingOn`), so sign-up says what an account costs. */
export const billingMode = signal(false)

/**
 * The website's origin from its host and the environment: plain HTTP only in development, as the
 * API reads `MPA_DOMAIN` (`readSiteUrl`). An empty or unusable host gives `null`.
 */
export function siteOriginOf(site: string | undefined, env: string | undefined): string | null {
  const host = site?.trim() ?? ""
  if (host === "" || host.includes("://")) return null
  try {
    return new URL(`http${env === "dev" ? "" : "s"}://${host}`).origin
  } catch (_invalid) {
    return null
  }
}
