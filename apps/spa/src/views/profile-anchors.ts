import { useEffect, useState } from "preact/hooks"
import { OAUTH_NOTICE_PARAM, oauthNotice } from "@domain/identity"
import { ACCOUNT_DELETE_BUTTON_ID } from "@ui/profile/account-delete.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { OAUTH_NOTICE_KEYS } from "@ui/shell/message.ts"
import { DATA_EXPORT_ANCHOR } from "@ui/profile/profile-export.tsx"
import { PICTURE_BUTTON_ID } from "@ui/profile/profile-picture.tsx"
import { TOTP_DISABLE_BUTTON_ID } from "@ui/profile/profile-security.tsx"
import { SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { END_OTHERS_BUTTON_ID } from "@ui/profile/signed-in-devices.tsx"
import { toasts } from "../state/toasts.ts"

/**
 * The controls a `#<id>` on a profile address lands on, by id, and whether each is pressed too.
 * Pressing only ever opens a confirmation or the file chooser; none acts by itself. Any other hash
 * is ignored, and so is an id the open section does not draw.
 */
const PROFILE_ANCHORS: ReadonlyMap<string, boolean> = new Map([
  [DATA_EXPORT_ANCHOR, false],
  [PICTURE_BUTTON_ID, true],
  [ACCOUNT_DELETE_BUTTON_ID, true],
  [TOTP_DISABLE_BUTTON_ID, true],
  [END_OTHERS_BUTTON_ID, true],
])

/**
 * Focuses (and opens when marked in {@link PROFILE_ANCHORS}) the control named by `#<id>` on a
 * profile route once its section has drawn it, then clears the hash from history.
 */
export function useProfileAnchors(anchorsReady: boolean): void {
  // `/profile/<section>#<id>` (the delete section's link, the palette) lands on that control, once
  // the section has drawn it; a button `PROFILE_ANCHORS` marks is pressed too, so its dialog opens.
  // The router's own navigations fire `pushState`, so the palette's command lands here even when
  // the section is already open. A section that has not drawn the control (no other device to
  // sign out) keeps the focus on its heading. Each navigation is a new object, so the same command
  // picked twice lands twice. Once acted on, it is dropped, from the address too, so neither a
  // later render nor a return to this history entry acts again.
  const [anchor, setAnchor] = useState(() => ({ id: location.hash.slice(1) }))
  useEffect(() => {
    const note = () => setAnchor({ id: location.hash.slice(1) })
    addEventListener(`pushState`, note)
    addEventListener(`hashchange`, note)
    return () => {
      removeEventListener(`pushState`, note)
      removeEventListener(`hashchange`, note)
    }
  }, [])
  useEffect(() => {
    const press = PROFILE_ANCHORS.get(anchor.id)
    if (!anchorsReady || press === undefined) return
    // The settings layout focuses a newly shown section's heading in an effect of this same render.
    // Preact runs a render's effects in one batch, in an order that changes when a component was
    // already waiting from an earlier render, so the press waits for the batch to end. Pressed
    // before that (the `pushState` listener once did), the dialog took the heading as the place
    // to give the focus back to.
    const timer = setTimeout(() => {
      setAnchor({ id: `` })
      history.replaceState(history.state, ``, location.pathname + location.search)
      const control = document.getElementById(anchor.id)
      control?.focus()
      // Focused first: the dialog gives the focus back to it when it closes.
      if (press) control?.click()
    }, 0)
    return () => clearTimeout(timer)
  }, [anchor, anchorsReady])
}

/**
 * Shows one-shot toast notices carried on the profile query string (`?moved=` after a guest
 * account switch, `?oauth=` after linking a sign-in provider) and replaces the URL to clear them.
 */
export function useProfileNotices(
  path: string,
  search: string,
  navigate: (to: string, options?: { replace?: boolean }) => void,
): void {
  const t = useAppText()
  // A link started here comes back from the provider with `?oauth=`: say how it ended, once.
  // A switch from a guest account lands here with `?moved=`, the groups that came along.
  useEffect(() => {
    const query = new URLSearchParams(search)
    const moved = Number(query.get(`moved`))
    if (query.has(`moved`)) {
      toasts.success({
        title: t.t(`ProfileView.switched`),
        body: moved > 0
          ? t.t(`ProfileView.switchedMoved`, { count: moved })
          : t.t(`ProfileView.switchedDeleted`),
        dataE2E: `guest-switched`,
      })
      navigate(SCREEN_PATHS.profile, { replace: true })
      return
    }
    const notice = oauthNotice(query.get(OAUTH_NOTICE_PARAM))
    if (!notice) return
    const toast = { body: t.t(OAUTH_NOTICE_KEYS[notice]), dataE2E: `sign-in-method-${notice}` }
    if (notice === `linked`) toasts.success({ title: t.t(`ProfileView.methodLinked`), ...toast })
    else if (notice === `link-exists`) {
      toasts.info({ title: t.t(`ProfileView.methodAlreadyLinked`), ...toast })
    } else toasts.error({ title: t.t(`ProfileView.methodNotLinked`), ...toast })
    navigate(path, { replace: true })
  }, [search])
}
