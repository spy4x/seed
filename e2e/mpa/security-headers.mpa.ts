/// <reference lib="deno.ns" />
import { type APIResponse, expect, test } from "@playwright/test"
import { watchCspViolations } from "../fixtures/csp.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/** The app's origin, another host than the website's (`e2e/mpa/run.sh`). */
const SPA = new URL(Deno.env.get("SPA_BASE_URL")!).origin
/** The stand-in Umami's origin on the main test site (`e2e/mpa/run.sh`). */
const UMAMI = Deno.env.get("MPA_UMAMI_ORIGIN")!

/**
 * Checks the headers of `response`. No answer allows an inline script: a page's islands wake from
 * a script file. Only the blog's list and post pages (`blogPage`) allow `https:` images.
 */
function expectSecurityHeaders(response: APIResponse, blogPage = false) {
  const headers = response.headers()
  // The website has its own host here, so its forms may also redirect to the app's.
  expect(headers["content-security-policy"]).toBe(
    `default-src 'self'; script-src 'self' ${UMAMI}; style-src 'self'; ` +
      `img-src 'self' data:${blogPage ? " https:" : ""}; ` +
      `connect-src 'self' ${UMAMI}; object-src 'none'; base-uri 'self'; ` +
      `form-action 'self' ${SPA}; ` +
      "frame-ancestors 'none'",
  )
  expect(headers["x-content-type-options"]).toBe("nosniff")
  expect(headers["referrer-policy"]).toBe("no-referrer")
  expect(headers["x-frame-options"]).toBe("DENY")
  expect(headers["strict-transport-security"]).toBe("max-age=15552000; includeSubDomains")
}

test("the website sends the security headers with a page, its stylesheet and an unknown address", async ({ request }) => {
  const page = await request.get("/")
  expect(page.status()).toBe(200)
  expectSecurityHeaders(page)

  const stylesheet = (await page.text()).match(/<link rel="stylesheet" href="([^"]+)"/)![1]
  const css = await request.get(stylesheet.replaceAll("&amp;", "&"))
  expect(css.status()).toBe(200)
  expect(css.headers()["content-type"]).toContain("text/css")
  expectSecurityHeaders(css)

  const unknown = await request.get("/no-such-page")
  expect(unknown.status()).toBe(404)
  expectSecurityHeaders(unknown)
  // The error page keeps the site's frame, so the visitor can go on from it.
  expect(await unknown.text()).toContain("Page not found")
  expect(await unknown.text()).toContain("Main navigation")

  // A post's page, here one that is not live, may show the post's https: images.
  for (const path of ["/blog/no-such-post", "/de/blog/no-such-post"]) {
    const post = await request.get(path)
    expect(post.status()).toBe(404)
    expectSecurityHeaders(post, true)
  }
  // The list draws each post's cover, so it allows https: images too.
  expectSecurityHeaders(await request.get("/blog"), true)
  expectSecurityHeaders(await request.get("/blogs/a-post"))
})

test("without analytics the website allows only the bot check beyond its own scripts", async ({ request }) => {
  const page = await request.get(`${Deno.env.get("BOT_CHECK_MPA_BASE_URL")!}/`)
  expect(page.status()).toBe(200)
  expect(page.headers()["content-security-policy"]).toBe(
    "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; " +
      "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; " +
      `form-action 'self' ${SPA}; frame-ancestors 'none'; frame-src 'self' https://challenges.cloudflare.com`,
  )
})

test("the website lets other origins embed its images and no other answer (#1724)", async ({ request }) => {
  const image = await request.get("/shots/activity-light-640.webp")
  expect(image.status()).toBe(200)
  expect(image.headers()["content-type"]).toBe("image/webp")
  expect(image.headers()["cross-origin-resource-policy"]).toBe("cross-origin")

  const page = await request.get("/")
  expect(page.headers()["cross-origin-resource-policy"]).toBe("same-origin")
})

test("a visitor walks the website and its forms without a refusal under the content security policy", async ({ context, page }) => {
  const violations = await watchCspViolations(context)

  // The stylesheet is asked for and applied: a refused one is never requested.
  const stylesheet = page.waitForResponse((response) => response.url().includes("/assets/"))
  await page.goto("/")
  expect((await stylesheet).status()).toBe(200)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Everything your app needs before its first feature",
  )
  expect(await page.evaluate(() => document.styleSheets.length)).toBeGreaterThan(0)

  await page.goto("/features#billing")
  // A form that the website answers with a redirect, to the app's /try.
  await page.getByRole("button", { name: "Try in the demo: Pro" }).click()
  await expect(page).toHaveURL(/\/try$/)

  const email = `mpa-csp-${uuidV7().slice(-8)}@example.com`
  await page.goto("/privacy")
  await page.locator("[data-e2e=footer-subscribe-email]").fill(email)
  await page.locator("[data-e2e=footer-subscribe-submit]").click()
  await expect(page.locator("[data-e2e=subscribe-sent]")).toBeVisible()

  expect(violations).toEqual([])
})
