import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { IconArrowRight, IconGitHub } from "@spy4x/preact-icons"
import { TRY_ENTRY, TRY_REL } from "../site.tsx"
import { REPOSITORY_URL } from "../brand.ts"
import { useSite } from "../use-site.tsx"
import { Band } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

interface CtaBandText {
  title?: string
  lead?: string
  /** The page the click came from, in Umami's `from` property. */
  from?: string
}

/** The demo first, GitHub second: for a page about what the product does. */
interface DemoAsk extends CtaBandText {
  ask?: "demo"
  /** The app's `/try`: the live demo, opened as a guest account. */
  demoHref: string
}

/** GitHub first, then a text link into the code: for a part the public demo does not show. */
interface CodeAsk extends CtaBandText {
  ask: "code"
  /** Where in the repository the page's subject lives. */
  code: { label: string; href: string }
}

/** The demo first, an account second: for a product that sells to people who read no code. */
interface AccountAsk extends CtaBandText {
  ask: "account"
  /** Left out by a product without a demo: the account is then the one, primary button. */
  demoHref?: string
  /** The app's sign-up page (`spaLinks`). */
  signUpHref?: string
  /** The app's sign-in page, offered in the account's place when `signUpHref` is left out. */
  signInHref?: string
}

export type CtaBandProps = DemoAsk | CodeAsk | AccountAsk

/** The closing call to action of a page: try the demo, read the code, or sign up or sign in. */
export function CtaBand(props: CtaBandProps): JSX.Element {
  const { t } = useSite()
  const { title = t.t(`CtaBand.title`), lead = t.t(`CtaBand.lead`), from = `cta` } = props
  const github = (variant: "primary" | "outline") => (
    <Button
      href={REPOSITORY_URL}
      variant={variant}
      size="lg"
      data-e2e="cta-github"
      data-umami-event="github"
      data-umami-event-from={from}
    >
      <IconGitHub class="size-5" aria-hidden="true" /> {t.t(`HomeHero.github`)}
    </Button>
  )
  const account = props.ask !== "account"
    ? undefined
    : props.signUpHref
    ? { href: props.signUpHref, label: `CtaBand.signUp`, event: `sign-up` }
    : props.signInHref
    ? { href: props.signInHref, label: `SiteFooter.signIn`, event: `sign-in` }
    : undefined
  const signInOnly = props.ask === "account" && !props.demoHref && account?.event === "sign-in"
  return (
    <Band tone="glow" labelledBy="cta-title" class="border-t border-subtle">
      <div class="flex flex-col items-center gap-8">
        <SectionIntro
          id="cta-title"
          title={signInOnly ? t.t(`CtaBand.signInTitle`) : title}
          lead={signInOnly ? t.t(`CtaBand.invitation`) : lead}
          center
        />
        {props.ask === "code"
          ? (
            <div class="flex w-full flex-col items-center gap-4 sm:w-auto sm:flex-row">
              <div class="flex w-full flex-col sm:w-auto">{github("primary")}</div>
              <a
                href={props.code.href}
                class="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
                data-e2e="cta-code"
                data-umami-event="read-code"
                data-umami-event-from={from}
              >
                {props.code.label} <IconArrowRight class="size-4" aria-hidden="true" />
              </a>
            </div>
          )
          : (
            <div class="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
              {props.demoHref && (
                <Button
                  href={props.demoHref}
                  rel={TRY_REL}
                  size="lg"
                  data-umami-event="try-demo"
                  data-umami-event-from={from}
                >
                  {t.t(TRY_ENTRY.label)}
                </Button>
              )}
              {props.ask === "account"
                ? account && (
                  <Button
                    href={account.href}
                    variant={props.demoHref ? "outline" : "primary"}
                    size="lg"
                    data-umami-event={account.event}
                    data-umami-event-from={from}
                  >
                    {t.t(account.label)}
                  </Button>
                )
                : github("outline")}
            </div>
          )}
      </div>
    </Band>
  )
}
