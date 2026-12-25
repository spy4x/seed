import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { LoadingSpinner } from "@spy4x/preact-ui/loading-spinner"
import { AuthCard } from "./auth-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Navigate, SCREEN_PATHS } from "../shell/progressive.tsx"

export interface AppSignInScreenProps {
  /**
   * `pending`: inside the Android app, which is trading the link's code for the session.
   * `open-app`: anywhere else, such as the phone's browser when Android did not hand the link to
   * the app; the page says to finish in the app and offers sign-in here instead.
   */
  state: "open-app" | "pending"
  navigate?: Navigate
}

/**
 * The page a Google or GitHub sign-in started in the Android app ends on (`/app-sign-in`). It has
 * no field, so its heading takes focus and a screen reader reads where the sign-in stands.
 */
export function AppSignInScreen({ state, navigate }: AppSignInScreenProps): JSX.Element {
  const t = useAppText()
  if (state === `pending`) {
    return (
      <AuthCard title={t.t(`AppSignInScreen.pending`)} e2e="app-sign-in" focusTitle>
        <LoadingSpinner loadingLabel={t.t(`AppSignInScreen.pending`)} class="self-center" />
      </AuthCard>
    )
  }
  return (
    <AuthCard
      title={t.t(`AppSignInScreen.title`)}
      description={t.t(`AppSignInScreen.openApp`)}
      e2e="app-sign-in"
      focusTitle
    >
      <Button href={SCREEN_PATHS.signIn} navigate={navigate} variant="secondary" class="w-full">
        {t.t(`AppSignInScreen.signInHere`)}
      </Button>
    </AuthCard>
  )
}
