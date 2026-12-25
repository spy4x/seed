/// <reference lib="deno.ns" />
/**
 * `deno task youtube:sign-in`: signs the owner in to YouTube once and prints the keys the video
 * upload will need (docs/blog.md, "YouTube"). It opens nothing by itself: it prints Google's
 * consent address, waits for the browser to come back to `http://127.0.0.1:<port>/callback`,
 * trades the code for a refresh token and prints the channel and the three env lines.
 *
 * Reads `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` (the Google Cloud OAuth client's, with
 * `http://127.0.0.1:8790/callback` among its redirect URIs) and the optional
 * `YOUTUBE_REDIRECT_PORT`. Nothing is written to disk.
 */
import {
  exchangeYoutubeCode,
  readYoutubeChannel,
  youtubeAuthorizeUrl,
} from "@spy4x/integrations/youtube"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { removeUnsafeTextCharacters } from "@spy4x/platform/universal/text"
import { requiredEnv, waitForCode } from "./oauth-callback.ts"

/** The port the callback listens on unless `YOUTUBE_REDIRECT_PORT` names another. */
const YOUTUBE_REDIRECT_PORT = 8790

/**
 * The whole sign-in. Throws the reason when it fails, and prints the secrets only once both the
 * token and the channel are in hand. `fetch` reaches Google; the global one by default.
 */
export async function youtubeSignIn({ env, fetch, print }: {
  env: { get(name: string): string | undefined }
  fetch?: typeof globalThis.fetch
  print: (line: string) => void
}): Promise<void> {
  const clientId = requiredEnv(env, `YOUTUBE_CLIENT_ID`, `YouTube`)
  const clientSecret = requiredEnv(env, `YOUTUBE_CLIENT_SECRET`, `YouTube`)
  const port = Number(env.get(`YOUTUBE_REDIRECT_PORT`) ?? YOUTUBE_REDIRECT_PORT)
  // Not `localhost`: another program listening on [::1] could then receive the code instead.
  const redirectUri = `http://127.0.0.1:${port}/callback`
  const state = randomBase64Url(32)

  const code = await waitForCode({
    service: `YouTube`,
    authorizeUrl: youtubeAuthorizeUrl({ clientId, redirectUri, state }),
    port,
    state,
    print,
  })

  const tokens = await exchangeYoutubeCode({ clientId, clientSecret, redirectUri, code, fetch })
  if (!tokens.success) throw new Error(tokens.error)
  const channel = await readYoutubeChannel({ accessToken: tokens.output.accessToken, fetch })
  if (!channel.success) throw new Error(channel.error)
  // The name comes from Google: a terminal escape or a line break in it could forge a line.
  print(`Signed in as ${removeUnsafeTextCharacters(channel.output.title)}, ${channel.output.url}`)
  print(`Put these lines in the server's env file (infra/envs/.env.prod):\n`)
  print(`YOUTUBE_CLIENT_ID=${clientId}`)
  print(`YOUTUBE_CLIENT_SECRET=${clientSecret}`)
  print(`YOUTUBE_REFRESH_TOKEN=${tokens.output.refreshToken}`)
}

if (import.meta.main) await youtubeSignIn({ env: Deno.env, print: console.log })
