/// <reference lib="deno.ns" />
/**
 * `deno task linkedin:sign-in`: signs the owner in to LinkedIn once, so the worker can post blog
 * posts to their profile (docs/blog.md, "LinkedIn"). It opens nothing by itself: it prints the
 * sign-in address, waits for LinkedIn to send the browser back to `http://localhost:<port>/callback`,
 * trades the code for an access token and prints the three env lines the server needs. The token
 * lasts 60 days; run this again before the admin's warning runs out.
 *
 * Reads `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` (the LinkedIn app's, with
 * `http://localhost:8789/callback` among its redirect URLs) and the optional
 * `LINKEDIN_REDIRECT_PORT`. Nothing is written to disk.
 */
import {
  exchangeLinkedinCode,
  linkedinAuthorizeUrl,
  type LinkedinTokens,
  readLinkedinMember,
} from "@spy4x/integrations/linkedin"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { requiredEnv, waitForCode } from "./oauth-callback.ts"

/** The port the callback listens on unless `LINKEDIN_REDIRECT_PORT` names another. */
export const LINKEDIN_REDIRECT_PORT = 8789

/** The env lines to paste into the server's env file. */
export function envLines(tokens: Pick<LinkedinTokens, `accessToken` | `expiresAt`>, sub: string) {
  return [
    `LINKEDIN_ACCESS_TOKEN=${tokens.accessToken}`,
    `LINKEDIN_TOKEN_EXPIRES_AT=${tokens.expiresAt}`,
    `LINKEDIN_MEMBER_ID=${sub}`,
  ]
}

async function main(): Promise<void> {
  const clientId = requiredEnv(Deno.env, `LINKEDIN_CLIENT_ID`, `LinkedIn`)
  const clientSecret = requiredEnv(Deno.env, `LINKEDIN_CLIENT_SECRET`, `LinkedIn`)
  const port = Number(Deno.env.get(`LINKEDIN_REDIRECT_PORT`) ?? LINKEDIN_REDIRECT_PORT)
  const redirectUri = `http://localhost:${port}/callback`
  const state = randomBase64Url(32)

  const code = await waitForCode({
    service: `LinkedIn`,
    authorizeUrl: linkedinAuthorizeUrl({ clientId, redirectUri, state }),
    port,
    state,
    print: console.log,
  })

  const tokens = await exchangeLinkedinCode({ clientId, clientSecret, redirectUri, code })
  if (!tokens.success) throw new Error(tokens.error)
  const member = await readLinkedinMember({ accessToken: tokens.output.accessToken })
  if (!member.success) throw new Error(member.error)
  console.log(`Put these lines in the server's env file (infra/envs/.env.prod), then deploy:\n`)
  for (const line of envLines(tokens.output, member.output.sub)) console.log(line)
}

if (import.meta.main) await main()
