/// <reference lib="deno.ns" />
import { expect, type Page, test } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"

const REPOSITORY = `https://github.com/spy4x/seed`
/** The repository root, where each code link's path must exist. */
const ROOT = new URL(`../../`, import.meta.url)
/** The home page links to these sections of `/features`. */
const HOME_ANCHORS = [`sign-in`, `billing`, `realtime`, `fast`, `teams`, `website`] as const

/** Runs axe-core over the whole page and returns each violation's rule and the elements it hit. */
async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).analyze()
  return result.violations.map((v) =>
    `${v.id}: ${v.nodes.map((node) => node.target.join(` `)).join(`, `)}`
  )
}

test.describe(`without JavaScript`, () => {
  test.use({ javaScriptEnabled: false })

  test(`the features page shows its heading and every in-page link lands on a section`, async ({ page }) => {
    await page.goto(`/features`)
    await expect(page.getByRole(`heading`, { level: 1 })).toHaveText(
      `Everything Seed ships, and what it doesn't yet`,
    )

    const hrefs = await page.getByRole(`navigation`, { name: `On this page` }).getByRole(`link`)
      .evaluateAll((links) => links.map((link) => link.getAttribute(`href`)!))
    expect(hrefs.length).toBeGreaterThanOrEqual(10)
    for (const anchor of HOME_ANCHORS) expect(hrefs).toContain(`#${anchor}`)
    for (const href of hrefs) {
      await expect(page.locator(`section${href}`), href).toHaveCount(1)
    }
  })

  test(`every code link opens a site docs page or a repository file or folder that exists`, async ({ page }) => {
    await page.goto(`/features`)
    const hrefs = await page.locator(`[data-e2e=feature-code-link]`)
      .evaluateAll((links) => links.map((link) => link.getAttribute(`href`)!))
    expect(hrefs.length).toBeGreaterThanOrEqual(10)
    for (const href of hrefs) {
      const doc = href.match(/^\/docs\/([a-z0-9-]+)$/)
      if (doc) {
        expect(Deno.statSync(new URL(`docs/${doc[1]}.md`, ROOT)).isFile, href).toBe(true)
        expect((await page.request.get(href)).status(), href).toBe(200)
        continue
      }
      const match = href.match(new RegExp(`^${REPOSITORY}/(tree|blob)/main/(.+)$`))
      expect(match, href).not.toBeNull()
      const info = Deno.statSync(new URL(match![2], ROOT))
      expect(info.isDirectory, href).toBe(match![1] === `tree`)
    }
    expect(hrefs).toContain(`/docs/billing`)
    expect(hrefs).toContain(`/docs/offline`)
  })

  test(`a linked block's other links sit above its stretched heading link`, async ({ page }) => {
    await page.goto(`/features`)
    const links = page.locator(
      `section[data-e2e^=feature-] div:has(> h3 a[data-e2e=feature-more-link]) a:not(h3 a)`,
    )
    const count = await links.count()
    expect(count, `inner links found`).toBeGreaterThanOrEqual(8)
    const covered: string[] = []
    for (let i = 0; i < count; i++) {
      const link = links.nth(i)
      await link.scrollIntoViewIfNeeded()
      // A click lands on the element at the link's first line box, which may be the heading link.
      const hit = await link.evaluate((el) => {
        const rect = el.getClientRects()[0]
        const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        return el.contains(top)
      })
      if (!hit) covered.push((await link.getAttribute(`href`))!)
    }
    expect(covered, `links a click would not reach, covered by the heading link`).toEqual([])
  })

  test(`the demo button opens the app's /try, which starts a guest account`, async ({ page }) => {
    await page.goto(`/features`)
    await page.locator(`[data-e2e=features-try-demo]`).click()
    await expect(page).toHaveURL(/\/try$/)
  })

  test(`the admin section shows a still of the admin panel linked to /admin, with a link to watch it`, async ({ page }) => {
    await page.goto(`/features`)
    const section = page.locator(`section#admin`)
    await expect(section.locator(`video`)).toHaveCount(0)
    const still = section.locator(`a[data-e2e=admin-video-still]`)
    await expect(still).toHaveAttribute(`href`, `/admin`)
    await expect(still.locator(`img`)).toHaveAttribute(`loading`, `lazy`)
    const src = (await still.locator(`img`).getAttribute(`src`))!
    expect((await page.request.get(src)).status(), src).toBe(200)
    const watch = section.locator(`[data-e2e=features-admin-watch]`)
    await expect(watch).toHaveText(`Watch it in 56 seconds`)
    await expect(watch).toHaveAttribute(`href`, `/admin`)
  })

  test(`the admin panel's old screenshots are gone`, async ({ page }) => {
    for (const theme of [`light`, `dark`]) {
      for (const width of [1280, 640]) {
        const path = `/shots/admin-overview-${theme}-${width}.webp`
        expect((await page.request.get(path)).status(), path).toBe(404)
      }
    }
  })

  test(`the features page fits a 375 px phone with no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/features`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })

  test(`the architecture diagram's smallest label reads at 12 px or more at 1440 px (#1367)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/features`)
    const smallest = await page.locator(`[data-e2e=one-server] svg`).first().evaluate((svg) => {
      const scale = svg.getBoundingClientRect().width /
        (svg as SVGSVGElement).viewBox.baseVal.width
      return Math.min(
        ...[...svg.querySelectorAll(`text`)].map((text) =>
          parseFloat(getComputedStyle(text).fontSize) * scale
        ),
      )
    })
    expect(smallest).toBeGreaterThanOrEqual(12)
  })

  test(`no Works today column is narrower than 240 px, from a phone to 1440 px (#1367)`, async ({ page }) => {
    await page.goto(`/features`)
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const narrowest = await page.locator(`[aria-labelledby=works-title] li`).evaluateAll((
        items,
      ) => Math.min(...items.map((item) => item.getBoundingClientRect().width)))
      expect(narrowest, `${width}`).toBeGreaterThanOrEqual(240)
    }
  })
})

test("the deploy diagram wraps its services onto multiple rows at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/features/deploy")
  const services = page.getByRole("list", { name: "Services on the server" })
  const rows = await services.getByRole("listitem").evaluateAll((items) =>
    new Set(items.map((item) => item.getBoundingClientRect().top)).size
  )
  expect(rows).toBeGreaterThan(1)
})

// The count comes from the Vite build (`vite.config.ts`), which unit tests never run.
test(`the Quality section counts at least one browser test suite in the built site`, async ({ page }) => {
  await page.goto(`/features`)
  await expect(page.locator(`section#quality`)).toContainText(
    /[1-9]\d* browser test suites? for the app/,
  )
})

// The header is sticky from `lg`, so a jump to a fragment has to stop below it.
test(`a link to a section lands it below the sticky header at 1440 px`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const misses: string[] = []
  /** Records the fragment when its target, or the target's heading, starts under the header. */
  async function check(path: string, hash: string): Promise<void> {
    await expect(page).toHaveURL(new RegExp(`${path}${hash}$`))
    const target = page.locator(hash)
    // Wait for the jump: the target nears the top, or the page has no further to scroll.
    await expect.poll(
      () =>
        target.evaluate((el) =>
          el.getBoundingClientRect().top < 200 ||
          scrollY + innerHeight >= document.documentElement.scrollHeight - 1
        ),
      { message: `${path}${hash}` },
    ).toBe(true)
    const gap = await target.evaluate((el) => {
      const header = document.querySelector(`header:has([data-e2e=site-brand])`)!
      const heading = el.querySelector(`h2, h3`) ?? el
      return Math.min(el.getBoundingClientRect().top, heading.getBoundingClientRect().top) -
        header.getBoundingClientRect().bottom
    })
    if (gap < 0) misses.push(`${path}${hash}: ${Math.round(gap)} px`)
  }

  for (const path of [`/features`, `/features/groups`]) {
    await page.goto(path)
    const links = page.getByRole(`navigation`, { name: `On this page` }).getByRole(`link`)
    const count = await links.count()
    expect(count, `${path}: links found`).toBeGreaterThanOrEqual(3)
    for (let i = 0; i < count; i++) {
      const hash = (await links.nth(i).getAttribute(`href`))!
      await links.nth(i).click()
      await check(path, hash)
    }
  }
  // A card at the foot of a feature page: it clips its overflow, and "On this page" omits it.
  await page.evaluate(() => location.hash = `#other-sign-in`)
  await check(`/features/groups`, `#other-sign-in`)

  await page.goto(`/built-with#pursekin`)
  await check(`/built-with`, `#pursekin`)
  await page.evaluate(() => location.hash = `#issuemill`)
  await check(`/built-with`, `#issuemill`)

  expect(misses).toEqual([])
})

// A `scroll-padding-top` on the page makes Chromium scroll up on each Tab inside the sticky header.
test(`Tab through the sticky header keeps the reader's place at 1440 px`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/features/groups`)
  await page.evaluate(() => scrollTo(0, 1500))
  const start = await page.evaluate(() => scrollY)
  expect(start).toBeGreaterThan(1000)
  await page.locator(`[data-e2e=site-brand]`).evaluate((el) =>
    (el as HTMLElement).focus({ preventScroll: true })
  )
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(`Tab`)
    await expect(page.locator(`header:has([data-e2e=site-brand]) :focus`)).toHaveCount(1)
    expect(await page.evaluate(() => scrollY), `after Tab ${i + 1}`).toBe(start)
  }
})

// Through the built server's own routing: `routes/[[lang]]/admin.tsx` also fits this address, and
// a unit test that calls the feature page's handler cannot see which route the server picks.
test(`/features/admin answers a permanent redirect to the admin panel's page`, async ({ request }) => {
  const response = await request.get(`/features/admin`, { maxRedirects: 0 })

  expect(response.status()).toBe(301)
  expect(response.headers()[`location`]).toBe(`/admin`)
})

test(`the admin still loads only when its section nears the screen`, async ({ page }) => {
  const asked: string[] = []
  page.on(`request`, (request) => asked.push(new URL(request.url()).pathname))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`/features`, { waitUntil: `networkidle` })
  expect(asked).not.toContain(`/video/admin-panel-users-1280.webp`)

  await page.locator(`section#admin`).scrollIntoViewIfNeeded()
  await expect.poll(() => asked).toContain(`/video/admin-panel-users-1280.webp`)
})

/** The four feature loops, a page each plays on, and the name its play button carries. */
const LOOPS = [
  [`realtime`, `/features/realtime`, `Realtime sync`],
  [`offline`, `/features/offline`, `Offline editing`],
  [`shortcuts`, `/features/shortcuts`, `Keyboard shortcuts`],
  [`speed`, `/features`, `Instant screens`],
] as const

for (const [loop, path, name] of LOOPS) {
  test(`${path} plays the ${loop} loop, captioned, with a button that names it`, async ({ page }) => {
    await page.goto(path)
    const figure = page.locator(`[data-e2e=loop-${loop}]`)
    await expect(figure.locator(`figcaption`)).not.toBeEmpty()
    await expect(figure.locator(`img`)).toHaveAttribute(
      `src`,
      new RegExp(`/video/${loop}-loop-dark-`),
    )
    await expect(figure.getByRole(`button`, { name: new RegExp(`: ${name}$`) })).toBeVisible()
  })
}

// A clip shows the whole app edge to edge, so a button over any corner hides part of it.
for (const [width, clipWidth] of [[375, 343], [632, 600]] as const) {
  test(`no loop's pause button covers its clip at ${clipWidth} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    for (const [loop, path, name] of LOOPS) {
      await page.goto(path)
      const figure = page.locator(`[data-e2e=loop-${loop}]`)
      const button = figure.getByRole(`button`, { name: new RegExp(`: ${name}$`) })
      await expect(button, loop).toBeVisible()
      const clip = (await figure.locator(`video`).boundingBox())!
      const box = (await button.boundingBox())!
      expect(Math.abs(clip.width - clipWidth), `${loop}: clip is ${clip.width} px`).toBeLessThan(10)
      expect(box.y, `${loop}: button's top against the clip's bottom`)
        .toBeGreaterThanOrEqual(clip.y + clip.height)
      expect([box.width, box.height], loop).toEqual([44, 44])
    }
  })
}

test(`the video route answers a byte range of every loop and of the hero's demo`, async ({ request }) => {
  const files = [
    ...LOOPS.flatMap(([loop]) => [`webm`, `mp4`].map((ext) => `${loop}-loop-dark.${ext}`)),
    `demo.webm`,
    `demo.mp4`,
  ]
  for (const name of files) {
    const response = await request.get(`/video/${name}`, { headers: { Range: `bytes=0-99` } })
    expect(response.status(), name).toBe(206)
    expect((await response.body()).byteLength, name).toBe(100)
  }
})

test.describe(`a screenshot's lightbox`, () => {
  test.use({ colorScheme: `dark` })

  test(`opens the widest file of the page's theme from the keyboard and gives focus back`, async ({ page }) => {
    await page.goto(`/features`)
    const shot = page.getByRole(`button`, { name: /^Zoom: / }).first()
    await shot.focus()
    await page.keyboard.press(`Enter`)

    const viewer = page.getByRole(`dialog`)
    await expect(viewer).toBeVisible()
    await expect(viewer.locator(`img`)).toHaveAttribute(`src`, /-dark-1280\.webp(\?|$)/)
    await page.keyboard.press(`Escape`)
    await expect(viewer).toBeHidden()
    await expect(shot).toBeFocused()
  })

  test(`zooms the page's screenshots but never a feature loop's poster`, async ({ page }) => {
    await page.goto(`/features`)
    await expect(page.getByRole(`button`, { name: /^Zoom: / }).first()).toBeVisible()
    // /features shows every loop: each feature page's, and the speed loop in its `fast` section.
    for (const [loop] of LOOPS) {
      const figure = page.locator(`[data-e2e=loop-${loop}]`)
      await expect(figure.locator(`img`).first()).toBeAttached()
      // Once the clip is live the poster is hidden from the accessibility tree, so the zoom marks
      // are read off the element: a zoomable image is a Tab stop with a button's role.
      await expect(figure.locator(`img[role=button], img[tabindex]`)).toHaveCount(0)
    }
  })

  // A feature page loads the lightbox only when its picture is a screenshot: deploy draws a diagram.
  for (
    const [path, loads] of [[`/pricing`, false], [`/features/deploy`, false], [
      `/features/sign-in`,
      true,
    ]] as const
  ) {
    test(`${path} ${loads ? `loads` : `does not load`} the lightbox's JavaScript`, async ({ page }) => {
      const asked: string[] = []
      page.on(`request`, (request) => asked.push(request.url()))
      await page.goto(path, { waitUntil: `networkidle` })
      expect(asked.some((url) => url.includes(`/assets/shot-lightbox-`))).toBe(loads)
    })
  }
})

// axe-core runs as a script in the page, so these checks keep JavaScript on: /theme.js then picks
// the theme the device asks for, as it does for most visitors.
for (const scheme of [`light`, `dark`] as const) {
  test.describe(`in the ${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    for (const width of [375, 1280]) {
      test(`axe finds no accessibility problem in the ${scheme} theme at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(`/features`)
        // The dark tokens apply once /theme.js marks the root; check the page that people see.
        const root = expect(page.locator(`html`))
        await (scheme === `dark` ? root : root.not).toHaveClass(/\bdark\b/)
        expect(await violations(page)).toEqual([])
      })
    }
  })
}
