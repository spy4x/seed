/**
 * The page that approves an app, which the API draws, as a real browser shows it: axe-core
 * finds nothing in either palette on a phone and on a desktop, and with JavaScript off no language
 * pushes it past a 360 px screen. The clients are Claude's own metadata documents
 * (`fixtures/approval.ts`), so this needs the internet. Each page is photographed into the test's
 * output folder.
 */
import type { APIRequestContext, Browser, Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { enrolTotp } from "./fixtures/totp.ts"
import {
  CLAUDE_AI,
  CLAUDE_CODE,
  newAccount,
  newGroup,
  password,
  removeAccount,
  waitForClient,
} from "./fixtures/approval.ts"

const appBase = "http://app.localhost"
const LONG_GROUP = "Familie Müller-Lüdenscheidt und Söhne, gemeinsame Einkäufe"
const LANGUAGES = ["en", "ru", "es", "de", "pt-BR", "ar", "fr", "ja", "zh-CN"]

/** The address an app sends the person to; `clientId` is unknown to the server by default. */
function approval(clientId = "unknown-app"): string {
  const redirects: Record<string, string> = {
    [CLAUDE_AI]: "https://claude.ai/api/mcp/auth_callback",
    [CLAUDE_CODE]: "http://localhost:51789/callback",
  }
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirects[clientId] ?? "https://unknown.example/callback",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
    scope: "read write",
    state: "e2e",
    resource: `${appBase}/api/v1/mcp`,
  })
  return `${appBase}/authorize?${query}`
}

/** The page's kinds, each with what proves it is the one drawn. */
const PAGES = [
  { kind: "claude-ai", url: approval(CLAUDE_AI), hook: "approval-approve" },
  { kind: "this-computer", url: approval(CLAUDE_CODE), hook: "approval-approve" },
  { kind: "dead-end", url: approval(), hook: "approval-unknown" },
  {
    kind: "untrusted",
    url: approval("https://other.example.org/client.json"),
    hook: "approval-untrusted",
  },
]

/** Runs `check` for a person with two groups, one with a long name, in a browser of their own. */
async function asPerson(
  browser: Browser,
  javaScriptEnabled: boolean,
  check: (page: Page, api: APIRequestContext) => Promise<void>,
): Promise<void> {
  const email = `e2e-approval-${uuidV7().slice(-8)}@example.com`
  const context = await browser.newContext({ javaScriptEnabled })
  try {
    await newAccount(context.request, appBase, email)
    await newGroup(context.request, appBase, LONG_GROUP)
    await check(await context.newPage(), context.request)
  } finally {
    await removeAccount(context.request, appBase, email, true)
    await context.close()
  }
}

/** Opens one of {@link PAGES} at `width` and photographs it as `name`. */
async function open(page: Page, target: typeof PAGES[number], width: number, name: string) {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(target.url)
  await expect(page.locator(`[data-e2e=${target.hook}]`)).toBeVisible()
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true })
}

test("axe-core finds nothing on the page that approves an app, a refused password or a dead end", async ({ browser }) => {
  test.setTimeout(120_000)
  // axe-core is a script; the page's own policy allows none.
  await asPerson(browser, true, async (page, api) => {
    await enrolTotp(api, appBase, password)
    const violations = async (at: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze()
      return violations.map(({ id, nodes }) => `${at}: ${id} at ${nodes[0].target.join(" ")}`)
    }
    const found: string[] = []
    await waitForClient(api, approval(CLAUDE_AI))
    await waitForClient(api, approval(CLAUDE_CODE))
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      for (const width of [390, 1440]) {
        for (const target of PAGES) {
          const at = `${target.kind}-${colorScheme}-${width}`
          await open(page, target, width, at)
          found.push(...await violations(at))
        }
        const at = `refused-${colorScheme}-${width}`
        await open(page, PAGES[0], width, at)
        await page.getByText(LONG_GROUP).click()
        await page.locator("[data-e2e=approval-password]").fill("not the password")
        await page.locator("[data-e2e=approval-code]").fill("000000")
        await page.locator("[data-e2e=approval-approve]").click()
        await expect(page.locator("[data-e2e=approval-password]")).toBeFocused()
        await page.screenshot({ path: test.info().outputPath(`${at}.png`), fullPage: true })
        found.push(...await violations(at))
      }
    }
    // Last, since the lock outlives the test: the notice above the form is what the person sees.
    const notice = page.locator("[data-e2e=approval-error]")
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      for (const width of [390, 1440]) {
        const at = `locked-${colorScheme}-${width}`
        await open(page, PAGES[0], width, at)
        for (let attempt = 0; attempt < 10 && !await notice.isVisible(); attempt++) {
          await page.getByText(LONG_GROUP).click()
          await page.locator("[data-e2e=approval-password]").fill("not the password")
          await page.locator("[data-e2e=approval-code]").fill("000000")
          await page.locator("[data-e2e=approval-approve]").click()
          await expect(page.locator("[autofocus]")).toBeVisible()
        }
        await expect(notice).toBeFocused()
        await expect(notice).toBeInViewport({ ratio: 1 })
        await page.screenshot({ path: test.info().outputPath(`${at}.png`) })
        found.push(...await violations(at))
      }
    }
    expect(found).toEqual([])
  })
})

test("no language pushes the page past a 360 px screen", async ({ browser }) => {
  test.setTimeout(120_000)
  await asPerson(browser, false, async (page, api) => {
    await enrolTotp(api, appBase, password)
    const { id } = await (await api.get(`${appBase}/api/auth/me`)).json()
    const outside: string[] = []
    await waitForClient(api, approval(CLAUDE_AI))
    await waitForClient(api, approval(CLAUDE_CODE))
    for (const language of LANGUAGES) {
      const call = async (name: string, data?: unknown) => {
        const response = await api.post(`${appBase}/api/call/${name}`, {
          headers: {
            origin: appBase,
            "content-type": "application/json",
            "sec-fetch-site": "same-origin",
            "idempotency-key": uuidV7(),
            "x-realtime-user": String(id),
          },
          data: JSON.stringify(data ?? null),
        })
        expect(response.ok(), await response.text()).toBe(true)
        return (await response.json()).result
      }
      const { version, value } = await call("preferences.get")
      await call("preferences.save", { version, value: { ...value, language } })
      for (const target of PAGES) {
        await open(page, target, 360, `${target.kind}-${language}`)
        await expect(page.locator("html")).toHaveAttribute("lang", language)
        const found = await page.evaluate(() =>
          [...document.body.querySelectorAll("*")].filter((element) => {
            const { left, right, width } = element.getBoundingClientRect()
            return width > 1 && (left < 0 || right > document.documentElement.clientWidth)
          }).map((element) => `${element.tagName} ${element.textContent?.slice(0, 40)}`)
        )
        outside.push(...found.map((element) => `${target.kind} ${language}: ${element}`))
      }
    }
    expect(outside).toEqual([])
  })
})

test("a 60-character app name without spaces stays inside the card", async ({ browser }) => {
  await asPerson(browser, false, async (page, api) => {
    const redirectUri = `https://unknown.example/callback`
    const response = await api.post(`${appBase}/api/app-credentials`, {
      headers: {
        origin: appBase,
        "sec-fetch-site": "same-origin",
        "idempotency-key": uuidV7(),
      },
      data: { name: "w".repeat(60), redirectUri, password },
    })
    expect(response.ok(), await response.text()).toBe(true)
    const { credentials } = await response.json()
    const target = {
      kind: "long-name",
      url: approval(credentials.id),
      hook: "approval-approve",
    }
    for (const width of [390, 1440]) {
      await open(page, target, width, `${target.kind}-${width}`)
      for (const part of ["html", "[data-e2e=approval]"]) {
        const past = await page.locator(part).evaluate((element) =>
          element.scrollWidth - element.clientWidth
        )
        expect(past, `${part} at ${width} px`).toBe(0)
      }
    }
  })
})
