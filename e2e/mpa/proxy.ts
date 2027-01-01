/**
 * Puts the API and a site behind one origin for a browser test, as Traefik does in production:
 * `/api/ws` goes to the API's socket port, the rest of `/api` to the API, as do the OAuth paths with
 * `/api` in front, and everything else to the site, which is the SPA's stand-in (`e2e/mpa/run.sh`,
 * `spa-shell.ts`) or the SPA's nginx container (`e2e/spa/run.sh`). Reads `FRONT_PORT`, `API_PORT`,
 * `API_WS_PORT` and `SITE_PORT` and listens on 127.0.0.1. A WebSocket is passed on as well.
 * The API runs with its bot check off, so a subscribe post with the token `refused-token` gets the
 * check's refusal here (`bot-check.mpa.ts`).
 */
import { apiRequestTarget } from "@platform/oauth-paths.ts"

const port = (name: string): number => {
  const value = Number(Deno.env.get(name))
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a port number`)
  return value
}

const frontPort = port("FRONT_PORT")
const apiPort = port("API_PORT")
const apiSocketPort = port("API_WS_PORT")
const sitePort = port("SITE_PORT")

Deno.serve({ hostname: "127.0.0.1", port: frontPort }, async (request) => {
  const url = new URL(request.url)
  const target = url.pathname + url.search
  const apiTarget = apiRequestTarget(target)
  const upstreamPort = url.pathname === "/api/ws"
    ? apiSocketPort
    : apiTarget === null
    ? sitePort
    : apiPort
  const upstream = new URL(apiTarget ?? target, `http://127.0.0.1:${upstreamPort}`)
  if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
    return bridgeWebSocket(request, upstream)
  }
  const subscribe = request.method === "POST" && url.pathname === "/api/subscribers"
  const body = subscribe ? await request.text() : request.body
  if (typeof body === "string" && body.includes(`"cf-turnstile-response":"refused-token"`)) {
    // What `botCheckRefusal` answers (apps/api/services/bot-check.ts).
    const fields = { "cf-turnstile-response": { code: "botCheck" } }
    const message = "Confirm you are a person and try again."
    const error = { code: "bad_request", reason: "validation", message, fields }
    return Response.json({ error }, { status: 400 })
  }
  const headers = new Headers(request.headers)
  // `fetch` decodes a compressed body but keeps the header that says it is compressed.
  headers.set("accept-encoding", "identity")
  const response = await fetch(upstream, {
    method: request.method,
    headers,
    body,
    // The browser follows redirects, with its own cookies.
    redirect: "manual",
  })
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
})

/**
 * Opens the same socket on the upstream, with the browser's cookie, origin and subprotocol, and
 * joins the two.
 */
function bridgeWebSocket(request: Request, upstream: URL): Response {
  // Read first: the upgrade closes the request.
  const headers: Record<string, string> = {}
  for (const name of ["cookie", "origin"]) {
    const value = request.headers.get(name)
    if (value) headers[name] = value
  }
  // The SPA offers one subprotocol, which names its user; the API accepts it, and a browser closes
  // a socket whose server accepted none of what it offered. So both sides here speak it too.
  const protocols = (request.headers.get("sec-websocket-protocol") ?? "").split(",")
    .map((value) => value.trim()).filter((value) => value !== "")
  const { socket: browser, response } = Deno.upgradeWebSocket(request, { protocol: protocols[0] })
  upstream.protocol = "ws:"
  // Deno's WebSocket takes request headers; the browser type this file is checked against does not.
  const options = { headers, protocols } as unknown as string[]
  const server = new WebSocket(upstream, options)
  // What the browser sends before the upstream socket is open.
  const early: Parameters<WebSocket["send"]>[0][] = []
  browser.onmessage = (event) => {
    if (server.readyState === WebSocket.OPEN) server.send(event.data)
    else early.push(event.data)
  }
  server.onopen = () => {
    for (const data of early.splice(0)) server.send(data)
  }
  server.onmessage = (event) => {
    if (browser.readyState === WebSocket.OPEN) browser.send(event.data)
  }
  const closeWith = (other: WebSocket) => () => {
    if (other.readyState <= WebSocket.OPEN) other.close()
  }
  browser.onclose = browser.onerror = closeWith(server)
  server.onclose = server.onerror = closeWith(browser)
  return response
}
