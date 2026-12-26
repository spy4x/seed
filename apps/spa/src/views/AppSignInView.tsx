import { useEffect } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import { AppSignInScreen } from "@ui/auth/app-sign-in-screen.tsx"
import { appSignInAvailable, finishAppSignIn } from "../app-sign-in.ts"

/**
 * `/app-sign-in?code=…`, where a provider sign-in started in the Android app ends
 * (`app-sign-in.ts`). In the app it trades the code for the session and loads the page the API
 * names, or opens sign-in, which says why not. Anywhere else it says to finish in the app, and
 * neither reads the kept verifier nor sends the code.
 */
export function AppSignInView() {
  const [, navigate] = useLocation()
  const search = useSearch()
  const inApp = appSignInAvailable()
  useEffect(() => {
    if (!inApp) return
    void finishAppSignIn(new URLSearchParams(search).get(`code`)).then(({ page, load }) =>
      load ? location.replace(page) : navigate(page, { replace: true })
    )
  }, [search])
  return <AppSignInScreen state={inApp ? `pending` : `open-app`} navigate={navigate} />
}
