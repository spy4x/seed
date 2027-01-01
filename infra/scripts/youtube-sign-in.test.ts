/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { youtubeSignIn } from "./youtube-sign-in.ts"

const TOKEN_URL = `https://oauth2.googleapis.com/token`
const CHANNEL_ID = `UC${`a`.repeat(22)}`
const TOKENS = {
  access_token: `made-up-access`,
  expires_in: 3599,
  refresh_token: `made-up-refresh`,
}
const channels = (title: string) => ({ items: [{ id: CHANNEL_ID, snippet: { title } }] })

/** A port nothing listens on. */
function freePort(): number {
  const listener = Deno.listen({ hostname: `127.0.0.1`, port: 0 })
  listener.close()
  return listener.addr.port
}

/**
 * Runs the whole sign-in with a browser that comes back at once with `query` (its state is
 * added), and a Google that answers `token` and `channel` with their status and body.
 */
async function signIn({
  query = `code=made-up-code`,
  token = [200, TOKENS],
  channel = [200, channels(`Seed`)],
}: { query?: string; token?: [number, unknown]; channel?: [number, unknown] } = {}) {
  const port = freePort()
  const printed: string[] = []
  const requests: { url: string; body: string }[] = []
  let page = Promise.resolve(``)
  const google = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push({ url: request.url, body: await request.text() })
    const [status, body] = request.url === TOKEN_URL ? token : channel
    return Response.json(body, { status })
  }) as typeof fetch
  const error = await youtubeSignIn({
    env: new Map([
      [`YOUTUBE_CLIENT_ID`, `made-up-client`],
      [`YOUTUBE_CLIENT_SECRET`, `made-up-private`],
      [`YOUTUBE_REDIRECT_PORT`, String(port)],
    ]),
    fetch: google,
    print: (line) => {
      printed.push(line)
      const consent = line.match(/https:\/\/accounts\.google\.com\S+/)?.[0]
      if (!consent) return
      const state = new URL(consent).searchParams.get(`state`)
      page = fetch(`http://127.0.0.1:${port}/callback?${query}&state=${state}`)
        .then((response) => response.text())
    },
  }).then(() => null, (error: Error) => error.message)
  return { port, printed, requests, error, page: await page }
}

describe(`youtube:sign-in`, () => {
  it(`asks for offline access, trades the code and prints the env lines and the channel`, async () => {
    const { port, printed, requests, error, page } = await signIn()
    expect(error).toBeNull()
    expect(page).toBe(`Signed in. You can close this tab and go back to the terminal.`)

    const consent = new URL(printed[0].match(/https:\S+/)![0]).searchParams
    const redirect = `http://127.0.0.1:${port}/callback`
    expect(consent.get(`redirect_uri`)).toBe(redirect)
    expect(consent.get(`access_type`)).toBe(`offline`)
    expect(consent.get(`scope`)?.split(` `)).toEqual([
      `https://www.googleapis.com/auth/youtube.upload`,
      `https://www.googleapis.com/auth/youtube.force-ssl`,
      `https://www.googleapis.com/auth/yt-analytics.readonly`,
    ])
    expect(Object.fromEntries(new URLSearchParams(requests[0].body))).toMatchObject({
      code: `made-up-code`,
      redirect_uri: redirect,
    })
    expect(printed.slice(1)).toEqual([
      `Signed in as Seed, https://www.youtube.com/channel/${CHANNEL_ID}`,
      `Put these lines in the server's env file (infra/envs/.env.prod):\n`,
      `YOUTUBE_CLIENT_ID=made-up-client`,
      `YOUTUBE_CLIENT_SECRET=made-up-private`,
      `YOUTUBE_REFRESH_TOKEN=made-up-refresh`,
    ])
  })

  it(`prints a channel name without its terminal escapes and line breaks`, async () => {
    const title = `Seed\u001b[2J\nYOUTUBE_REFRESH_TOKEN=x`
    const { printed } = await signIn({ channel: [200, channels(title)] })
    expect(printed[1]).toBe(
      `Signed in as Seed[2JYOUTUBE_REFRESH_TOKEN=x, https://www.youtube.com/channel/${CHANNEL_ID}`,
    )
  })

  it(`stops before Google's token when the owner declines`, async () => {
    const { error, requests } = await signIn({ query: `error=access_denied` })
    expect(error).toBe(`YouTube refused: access_denied`)
    expect(requests).toEqual([])
  })

  const failures: [string, Parameters<typeof signIn>[0], RegExp][] = [
    [`Google refuses the code`, {
      token: [400, {
        error: `invalid_grant`,
        error_description: `Bad made-up-code for made-up-private`,
      }],
    }, /invalid_grant/],
    [`Google sends no refresh token`, {
      token: [200, { ...TOKENS, refresh_token: undefined }],
    }, /no refresh token/],
    [`the account has no channel`, { channel: [200, {}] }, /channel/],
    [`the channel cannot be read`, {
      channel: [403, { error: { message: `API not enabled, made-up-access` } }],
    }, /API not enabled/],
  ]
  for (const [name, setup, reason] of failures) {
    it(`fails with the reason and prints no secret when ${name}`, async () => {
      const { error, printed } = await signIn(setup)
      expect(error).toMatch(reason)
      expect(printed).toHaveLength(1)
      expect(`${printed} ${error}`).not.toMatch(/made-up-(private|code|access|refresh)/)
    })
  }

  it(`names the missing env variable before it opens a port`, async () => {
    const start = (env: [string, string][]) => youtubeSignIn({ env: new Map(env), print: () => {} })
    await expect(start([])).rejects.toThrow(`YOUTUBE_CLIENT_ID is not set`)
    await expect(start([[`YOUTUBE_CLIENT_ID`, `made-up-client`], [`YOUTUBE_CLIENT_SECRET`, ` `]]))
      .rejects.toThrow(`YOUTUBE_CLIENT_SECRET is not set`)
  })
})
