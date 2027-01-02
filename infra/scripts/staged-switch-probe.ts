/// <reference lib="deno.ns" />
/**
 * Asks the proxy, from inside the proxy network, who answers the public addresses, and waits until
 * the wanted answer holds. `staged-switch.ts` runs it in the switch project's `probe` container and
 * reads the JSON it prints. `node:https`, because `fetch` drops a custom `Host` header.
 *
 * @module
 */
import { type IncomingMessage, request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"

/**
 * What every address must do: `answered` gives any HTTP answer, so the proxy is there even when the
 * front is down; `reachable` answers 200, whoever answers; `candidate` answers 200
 * from the candidate; `live` answers 200 from the live release to a request that asks for it;
 * `back` answers 200 from the live release to a plain request.
 * `covered` answers 503 with `Retry-After: 60` and `Cache-Control: no-store`.
 */
export type Want = `answered` | `reachable` | `candidate` | `live` | `back` | `covered`

export interface SwitchRequest {
  urls: string[]
  want: Want
  /** The container that serves each host name, as `http://<name>:<port>`: asked instead of the proxy. */
  direct?: Record<string, string>
  timeoutMs?: number
}

export interface SwitchAnswer {
  url: string
  /** 0 when there was no answer. */
  status: number
  /** The answer carries the candidate routes' marker header. */
  candidate: boolean
  retry?: string
  cache?: string
}

export interface SwitchReport {
  ok: boolean
  answers: SwitchAnswer[]
}

export type Ask = (url: string, headers: Record<string, string>) => Promise<SwitchAnswer>

/** Asks the proxy, or the container `direct` names for the address's host. */
const asker = (direct: Record<string, string> = {}): Ask => (url, headers) =>
  new Promise((resolve) => {
    const { hostname, pathname } = new URL(url)
    const none = () => resolve({ url, status: 0, candidate: false })
    const container = direct[hostname] ? new URL(direct[hostname]) : undefined
    const options = {
      host: container?.hostname ?? `traefik`,
      port: container?.port ?? 443,
      path: pathname,
      headers: { ...headers, host: hostname, "x-forwarded-proto": `https` },
      agent: false,
      timeout: 5_000,
    }
    const answered = (response: IncomingMessage) => {
      response.on(`error`, none)
      response.on(`end`, () =>
        resolve({
          url,
          status: response.statusCode ?? 0,
          candidate: response.headers[`x-release-switch`] === `candidate`,
          retry: response.headers[`retry-after`],
          cache: response.headers[`cache-control`],
        }))
      response.resume()
    }
    const request = container
      ? httpRequest(options, answered)
      : httpsRequest({ ...options, servername: hostname, rejectUnauthorized: false }, answered)
    request.on(`timeout`, () => request.destroy(new Error(`timeout`)))
    request.on(`error`, none)
    request.end()
  })

/** Polls until the wanted state holds 3 times in a row for every address, or the deadline passes. */
export async function waitFor(
  { urls, want, direct, timeoutMs = 60_000 }: SwitchRequest,
  ask: Ask = asker(direct),
  pauseMs = 500,
): Promise<SwitchReport> {
  const headers: Record<string, string> = want === `live` ? { "X-Release-Live": `1` } : {}
  const good = ({ status, candidate, retry, cache }: SwitchAnswer) =>
    want === `covered`
      ? status === 503 && retry === `60` && cache === `no-store`
      : want === `answered`
      ? status > 0
      : status === 200 && (want === `reachable` || candidate === (want === `candidate`))
  const deadline = Date.now() + timeoutMs
  let inRow = 0
  while (true) {
    const answers = await Promise.all(urls.map((url) => ask(url, headers)))
    inRow = answers.every(good) ? inRow + 1 : 0
    if (Date.now() >= deadline) return { ok: false, answers }
    if (inRow === 3) return { ok: true, answers }
    await new Promise((resolve) => setTimeout(resolve, pauseMs))
  }
}

if (import.meta.main) {
  console.log(JSON.stringify(await waitFor(JSON.parse(Deno.args[0]))))
}
