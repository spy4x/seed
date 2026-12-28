/// <reference lib="deno.ns" />
import { removeUnsafeTextCharacters } from "@spy4x/platform/universal/text"

/**
 * The part of a sign-in script every OAuth service shares (`linkedin:sign-in`, `youtube:sign-in`):
 * printing the sign-in address and waiting on the loopback address (`/callback`) for the browser
 * to come back with a code. Nothing here logs the code.
 *
 * @module
 */

/** How long a script waits for the owner to sign in. */
const WAIT_MS = 10 * 60 * 1000

/** The trimmed value of an env variable the sign-in to `service` cannot do without. */
export function requiredEnv(
  env: { get(name: string): string | undefined },
  name: string,
  service: string,
): string {
  const value = env.get(name)?.trim()
  if (!value) {
    throw new Error(`${name} is not set. docs/blog.md, "${service}", says where it comes from.`)
  }
  return value
}

/** What the callback `service` sent the browser to says: the code, or why there is none. */
export function callbackCode(
  service: string,
  url: URL,
  state: string,
): { code: string } | { problem: string } {
  const error = url.searchParams.get(`error`)
  if (error !== null) {
    // Any page can open the callback, so its text must not carry terminal escapes.
    const reason = removeUnsafeTextCharacters(url.searchParams.get(`error_description`) ?? error)
    return { problem: `${service} refused: ${reason}` }
  }
  if (url.searchParams.get(`state`) !== state) {
    return { problem: `the callback's state does not match this sign-in; start again` }
  }
  const code = url.searchParams.get(`code`)
  return code ? { code } : { problem: `the callback has no code; start again` }
}

/** Prints `authorizeUrl` and answers the code the browser brings back to the callback. */
export async function waitForCode(
  { service, authorizeUrl, port, state, print }: {
    service: string
    authorizeUrl: string
    port: number
    state: string
    print: (line: string) => void
  },
): Promise<string> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT_MS)
  return await new Promise<string>((resolve, reject) => {
    stop.signal.addEventListener(`abort`, () => reject(new Error(`no sign-in within 10 minutes`)))
    Deno.serve({ hostname: `127.0.0.1`, port, signal: stop.signal, onListen: () => {} }, (req) => {
      const url = new URL(req.url)
      if (url.pathname !== `/callback`) return new Response(`Not found`, { status: 404 })
      const answer = callbackCode(service, url, state)
      if (`problem` in answer) {
        reject(new Error(answer.problem))
        return new Response(answer.problem, { status: 400 })
      }
      resolve(answer.code)
      return new Response(`Signed in. You can close this tab and go back to the terminal.`)
    })
    print(`Open this address and sign in to ${service}:\n\n${authorizeUrl}\n`)
  }).finally(() => {
    clearTimeout(timer)
    stop.abort()
  })
}
