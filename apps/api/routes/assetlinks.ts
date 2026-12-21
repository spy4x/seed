import { Hono } from "hono"
import { type AndroidApp, assetLinks } from "../services/android-app.ts"

/**
 * `GET /assetlinks.json`, mounted at `/.well-known`: the Digital Asset Links statement that lets
 * the Android app's WebView use this site's passkeys and lets the app open the site's links, such
 * as the `/app-sign-in` link provider sign-in ends on (docs/android.md, "Passkeys"). Traefik sends
 * `https://<DOMAIN>/.well-known/assetlinks.json` here. Public: phones fetch it without a session.
 * Without the app (`app` is `null`) there is no route, so the API's 404 answers.
 */
export function createAssetLinksRoute(app: AndroidApp | null): Hono {
  const route = new Hono()
  if (app) route.get(`/assetlinks.json`, (c) => c.json(assetLinks(app)))
  return route
}
