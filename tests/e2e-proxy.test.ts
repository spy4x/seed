/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

/** Answers every request with its own name and the address it was asked for. */
function echo(name: string) {
  const server = Deno.serve(
    { hostname: `127.0.0.1`, port: 0, onListen() {} },
    (request) => {
      const { pathname, search } = new URL(request.url)
      return new Response(`${name} ${pathname}${search}`)
    },
  )
  return { server, port: server.addr.port }
}

/** A port nothing listens on right now. */
function sparePort(): number {
  using listener = Deno.listen({ hostname: `127.0.0.1`, port: 0 })
  return listener.addr.port
}

Deno.test("the browser tests' proxy sends an OAuth path to the API and the socket's to its port, as production does", async () => {
  const api = echo(`api`)
  const sockets = echo(`sockets`)
  const site = echo(`site`)
  const front = sparePort()
  const proxy = new Deno.Command(`deno`, {
    args: [`run`, `--allow-net`, `--allow-env`, `e2e/mpa/proxy.ts`],
    env: {
      FRONT_PORT: `${front}`,
      API_PORT: `${api.port}`,
      API_WS_PORT: `${sockets.port}`,
      SITE_PORT: `${site.port}`,
    },
    stdout: `null`,
    stderr: `piped`,
  }).spawn()
  try {
    // "Listening on http://127.0.0.1:<port>/": the first bytes it prints, or its end.
    const reader = proxy.stderr.getReader()
    await reader.read()
    const ask = async (path: string) =>
      await (await fetch(`http://127.0.0.1:${front}${path}`)).text()

    expect(await ask(`/authorize?client_id=a`)).toBe(`api /api/authorize?client_id=a`)
    expect(await ask(`/authorized`)).toBe(`site /authorized`)
    expect(await ask(`/api/ws?a=1`)).toBe(`sockets /api/ws?a=1`)
    expect(await ask(`/api/ws/a`)).toBe(`api /api/ws/a`)
    await reader.cancel()
  } finally {
    proxy.kill()
    await proxy.status
    await Promise.all([api, sockets, site].map(({ server }) => server.shutdown()))
  }
})
