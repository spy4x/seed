import { expect, test } from "@playwright/test"

// The page's address holds a signed token, so nginx serves it with no cache, as the newsletter's
// pages (security-headers.spa.ts); this runs against the built app, whose nginx.conf sets it.
test("nginx serves the digest unsubscribe page with no-store", async ({ request }) => {
  const page = await request.get("/digest/unsubscribe?token=abc")

  expect(page.status()).toBe(200)
  expect(page.headers()["cache-control"]).toBe("no-store")
})
