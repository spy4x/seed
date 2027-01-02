import { expect, test } from "vitest"
import { apiRequestTarget, isOAuthPath } from "./oauth-paths.ts"

const OAUTH = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/v1/mcp",
  "/authorize",
  "/token",
  "/revoke",
]

const NOT_OAUTH = [
  "/",
  "",
  "/authorizefoo",
  "/authorize/x",
  "/tokens",
  "/tokens/new",
  "/token/x",
  "/revoked",
  "/profile/token",
  "/.well-known/oauth-protected-resourcefoo",
  "/.well-known/assetlinks.json",
]

test("the discovery files, with anything below them, and the three endpoints are OAuth paths", () => {
  expect(OAUTH.filter((path) => !isOAuthPath(path))).toEqual([])
})

test("a path that only begins or ends like an OAuth path is none", () => {
  expect(NOT_OAUTH.filter(isOAuthPath)).toEqual([])
})

test("an OAuth request reaches the API under /api with its query", () => {
  expect(OAUTH.map(apiRequestTarget)).toEqual(OAUTH.map((path) => `/api${path}`))
  expect(apiRequestTarget("/authorize?client_id=a&redirect_uri=https://b.example/c?d"))
    .toBe("/api/authorize?client_id=a&redirect_uri=https://b.example/c?d")
})

test("a request under /api reaches the API unchanged", () => {
  for (const target of ["/api", "/api?x=1", "/api/tokens?x=1", "/api/token"]) {
    expect(apiRequestTarget(target)).toBe(target)
  }
})

test("every other request is not the API's, whatever its query names", () => {
  for (const target of [...NOT_OAUTH, "/apis", "/ws", "/?next=/authorize", "/tokens?a=/token"]) {
    expect(apiRequestTarget(target), target).toBeNull()
  }
})
