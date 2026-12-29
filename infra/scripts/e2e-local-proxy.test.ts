/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  configResponse,
  fixedAddress,
  forwardedHead,
  isConfigPath,
  parseHead,
  upstreamFor,
} from "./e2e-local-proxy.ts"

const head = (...lines: string[]): string => [...lines, "", ""].join("\r\n")

const addressLines = (forwarded: string | null) =>
  forwarded?.split("\r\n").filter((line) => /^x-(real-ip|forwarded-for)/i.test(line))

Deno.test("forwardedHead sets the fixed address in place of the one it sees and the client's own", () => {
  const request = head("GET / HTTP/1.1", "X-Real-IP: 8.8.8.8", "x-forwarded-for: 8.8.8.8")

  expect(addressLines(forwardedHead(request, "127.0.0.1", "203.0.113.24"))).toEqual([
    "X-Real-IP: 203.0.113.24",
    "X-Forwarded-For: 203.0.113.24",
  ])
})

Deno.test("fixedAddress takes an IP address, counts empty as unset and refuses anything else", () => {
  expect(["203.0.113.24", "2001:db8::1", "", undefined].map(fixedAddress)).toEqual([
    "203.0.113.24",
    "2001:db8::1",
    undefined,
    undefined,
  ])
  for (const bad of ["localhost", "203.0.113.24:80", "203.0.113.24\r\nX-Role: admin", " "]) {
    expect(() => fixedAddress(bad), bad).toThrow("CLIENT_ADDRESS must be an IP address")
  }
})

Deno.test("forwardedHead replaces a forged X-Real-IP and X-Forwarded-For with the address it sees", () => {
  const forwarded = forwardedHead(
    head(
      "GET /api/auth/me HTTP/1.1",
      "Host: app.localhost",
      "x-real-ip: 203.0.113.42",
      "X-Forwarded-For: 203.0.113.42, 198.51.100.7",
      "Cookie: session=abc",
    ),
    "127.0.0.1",
  )
  expect(forwarded?.split("\r\n")).toEqual([
    "GET /api/auth/me HTTP/1.1",
    "Host: app.localhost",
    "Cookie: session=abc",
    "X-Real-IP: 127.0.0.1",
    "X-Forwarded-For: 127.0.0.1",
    "Connection: close",
    "",
    "",
  ])
})

Deno.test("forwardedHead closes the connection after a plain request, so a second one cannot skip the rewrite", () => {
  const forwarded = forwardedHead(head("GET / HTTP/1.1", "Connection: keep-alive"), "127.0.0.1")
  expect(forwarded?.split("\r\n").filter((line) => /^connection/i.test(line))).toEqual([
    "Connection: close",
  ])
})

Deno.test("forwardedHead lets a WebSocket handshake upgrade, sets the address and closes the connection when the upgrade is refused", () => {
  const forwarded = forwardedHead(
    head(
      "GET /api/ws/profile HTTP/1.1",
      "Connection: Upgrade",
      "Upgrade: websocket",
      "X-Real-IP: 203.0.113.42",
    ),
    "127.0.0.1",
  )
  expect(forwarded?.split("\r\n")).toEqual([
    "GET /api/ws/profile HTTP/1.1",
    "Upgrade: websocket",
    "X-Real-IP: 127.0.0.1",
    "X-Forwarded-For: 127.0.0.1",
    "Connection: Upgrade, close",
    "",
    "",
  ])
})

Deno.test("parseHead reads the path and whether the request is a WebSocket handshake", () => {
  expect(parseHead(head("POST /api/notes?x=1 HTTP/1.1", "Host: app.localhost"))).toEqual({
    path: "/api/notes?x=1",
    isWebSocket: false,
  })
  expect(parseHead(head("GET /api/ws HTTP/1.1", "upgrade: WebSocket")).isWebSocket).toBe(true)
})

Deno.test("forwardedHead refuses a head that hides a header behind a bare line feed or carriage return", () => {
  for (const hidden of ["Foo: bar\nX-Real-IP: 203.0.113.42", "Foo: bar\rX-Real-IP: 203.0.113.42"]) {
    expect(forwardedHead(head("GET /api/auth/me HTTP/1.1", hidden), "127.0.0.1")).toBeNull()
  }
})

Deno.test("upstreamFor sends /api to the API, its socket to the socket port, the bucket to the file store and the rest to the SPA", () => {
  const upstreams = { api: 1, apiSocket: 4, spa: 2, files: { port: 3, bucket: "e2e-files" } }
  expect(
    ["/api/ws", "/api/ws?a=1", "/api/ws/a", "/api/wsx"].map((path) => upstreamFor(path, upstreams)),
  ).toEqual([4, 4, 1, 1])
  expect(upstreamFor("/api/health", upstreams)).toBe(1)
  expect(upstreamFor("/e2e-files/uploads/tmp/a?X-Amz-Signature=x", upstreams)).toBe(3)
  expect(upstreamFor("/e2e-files?list-type=2", upstreams)).toBe(3)
  expect(upstreamFor("/e2e-filesystem", upstreams)).toBe(2)
  expect(upstreamFor("/profile/account", upstreams)).toBe(2)
  expect(upstreamFor("/e2e-files/a", { api: 1, apiSocket: 4, spa: 2 })).toBe(2)
})

Deno.test("an OAuth path goes to the API with /api in front, and a path that only begins like one to the SPA", () => {
  const upstreams = { api: 1, apiSocket: 4, spa: 2, files: { port: 3, bucket: "e2e-files" } }
  const sent = (path: string) => [
    upstreamFor(path, upstreams),
    forwardedHead(head(`GET ${path} HTTP/1.1`), "127.0.0.1")?.split("\r\n")[0],
  ]
  // `$&` in a query is text, not a replacement pattern.
  expect(sent("/authorize?state=$&a")).toEqual([1, "GET /api/authorize?state=$&a HTTP/1.1"])
  expect(sent("/.well-known/oauth-protected-resource/api/v1/mcp"))
    .toEqual([1, "GET /api/.well-known/oauth-protected-resource/api/v1/mcp HTTP/1.1"])
  expect(sent("/api/token")).toEqual([1, "GET /api/token HTTP/1.1"])
  expect(sent("/tokens/new")).toEqual([2, "GET /tokens/new HTTP/1.1"])
  expect(sent("/apps/new")).toEqual([2, "GET /apps/new HTTP/1.1"])
  expect(sent("/e2e-files/token")).toEqual([3, "GET /e2e-files/token HTTP/1.1"])
})

Deno.test("isConfigPath takes /config.json with or without a query and nothing else", () => {
  expect(["/config.json", "/config.json?v=1"].map(isConfigPath)).toEqual([true, true])
  expect(["/config.jsonx", "/a/config.json", "/"].map(isConfigPath)).toEqual([false, false, false])
})

Deno.test("configResponse sends the body as JSON a browser never reuses unchecked, with its byte length", () => {
  const body = `{"env":"dev","notes":"false","site":"é"}\n`
  const [headers, sent] = configResponse(body).split("\r\n\r\n")
  expect(headers.split("\r\n")).toEqual([
    "HTTP/1.1 200 OK",
    "Content-Type: application/json",
    "Cache-Control: no-cache",
    `Content-Length: ${body.length + 1}`,
    "Connection: close",
  ])
  expect(sent).toBe(body)
})
