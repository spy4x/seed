/// <reference lib="deno.ns" />
/**
 * Asks the proxy, from inside the proxy network, who answers the public addresses, and waits until
 * the wanted answer holds. `staged-switch.ts` runs it in the switch project's `probe` container and
 * reads the JSON it prints. `node:https`, because `fetch` drops a custom `Host` header.
 *
 * @module
 */
import { request as httpsRequest } from "node:https"

/**
 * What every address must do: `reachable` answers 200, whoever answers; `candidate` answers 200
 * from the candidate; `live` answers 200 from the live release to a request that asks for it;
 * `back` answers 200 from the live release to a plain request.
 */
export type Want = `reachable` | `candidate` | `live` | `back`

export interface SwitchRequest {
  urls: string[]
  want: Want
  timeoutMs?: number
}

export interface SwitchAnswer {
  url: string
  /** 0 when there was no answer. */
  status: number
  /** The answer carries the candidate routes' marker header. */
  candidate: boolean
}

export interface SwitchReport {
  ok: boolean
  answers: SwitchAnswer[]
}

export type Ask = (url: string, headers: Record<string, string>) => Promise<SwitchAnswer>

const askProxy: Ask = (url, headers) =>
  new Promise((resolve) => {
    const { hostname, pathname } = new URL(url)
    const none = () => resolve({ url, status: 0, candidate: false })
    const request = httpsRequest({
      host: `traefik`,
      port: 443,
      servername: hostname,
      path: pathname,
      headers: { ...headers, host: hostname },
      rejectUnauthorized: false,
      agent: false,
      timeout: 5_000,
    }, (response) => {
      response.on(`error`, none)
      response.on(`end`, () =>
        resolve({
          url,
          status: response.statusCode ?? 0,
          candidate: response.headers[`x-release-switch`] === `candidate`,
        }))
      response.resume()
    })
    request.on(`timeout`, () => request.destroy(new Error(`timeout`)))
    request.on(`error`, none)
    request.end()
  })

/** Polls until the wanted state holds 3 times in a row for every address, or the deadline passes. */
export async function waitFor(
  { urls, want, timeoutMs = 60_000 }: SwitchRequest,
  ask: Ask = askProxy,
  pauseMs = 500,
): Promise<SwitchReport> {
  const headers: Record<string, string> = want === `live` ? { "X-Release-Live": `1` } : {}
  const good = ({ status, candidate }: SwitchAnswer) =>
    status === 200 && (want === `reachable` || candidate === (want === `candidate`))
  const deadline = Date.now() + timeoutMs
  let inRow = 0
  while (true) {
    const answers = await Promise.all(urls.map((url) => ask(url, headers)))
    inRow = answers.every(good) ? inRow + 1 : 0
    if (inRow === 3) return { ok: true, answers }
    if (Date.now() >= deadline) return { ok: false, answers }
    await new Promise((resolve) => setTimeout(resolve, pauseMs))
  }
}

if (import.meta.main) {
  console.log(JSON.stringify(await waitFor(JSON.parse(Deno.args[0]))))
}
