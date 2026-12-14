import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BOT_CHECK_FIELD } from "@domain/identity"
import type { BotCheckProblem } from "@ui/bot-check.tsx"
import {
  type AppBotCheck,
  botCheck,
  createBotCheck,
  spendBotCheck,
  startBotCheck,
  type Turnstile,
} from "./bot-check.ts"

/** A fake Turnstile that records what it draws, resets and removes, and lets a test answer. */
function fakeTurnstile() {
  const drawn: Record<string, unknown>[] = []
  const reset: string[] = []
  const removed: string[] = []
  const turnstile: Turnstile = {
    render(_box, options) {
      drawn.push(options)
      return `widget-${drawn.length}`
    },
    reset: (id) => void reset.push(id),
    remove: (id) => void removed.push(id),
  }
  /** Calls the named callback of the last widget drawn, as Cloudflare would. */
  const answer = (callback: string, ...values: unknown[]) =>
    (drawn.at(-1)![callback] as (...values: unknown[]) => void)(...values)
  return { turnstile, drawn, reset, removed, answer }
}

/** Draws one widget for `action` and waits for the script to load. */
async function draw(
  check: AppBotCheck,
  problems: (BotCheckProblem | null)[] = [],
) {
  const remove = check.setup!.render!({} as HTMLElement, {
    action: `subscribe`,
    onProblem: (problem) => problems.push(problem),
  })
  await Promise.resolve()
  await Promise.resolve()
  return remove
}

describe(`the app's bot check`, () => {
  it(`is off and adds no field without a site key`, () => {
    const check = createBotCheck({
      siteKey: ` `,
      load: () => Promise.reject(),
      theme: () => `light`,
    })

    expect(check.setup).toBeNull()
    expect(check.field()).toEqual({})
  })

  it(`draws the widget for the form in the app's theme and sends its token`, async () => {
    const cloudflare = fakeTurnstile()
    const check = createBotCheck({
      siteKey: `1x00000000000000000000AA`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `dark`,
    })

    await draw(check)
    cloudflare.answer(`callback`, `token-1`)

    expect(cloudflare.drawn[0]).toMatchObject({
      sitekey: `1x00000000000000000000AA`,
      action: `subscribe`,
      theme: `dark`,
      size: `flexible`,
    })
    expect(check.field()).toEqual({ [BOT_CHECK_FIELD]: `token-1` })
  })

  it(`sends an empty token before the check passes, which the API refuses`, async () => {
    const cloudflare = fakeTurnstile()
    const check = createBotCheck({
      siteKey: `key`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `light`,
    })

    await draw(check)

    expect(check.field()).toEqual({ [BOT_CHECK_FIELD]: `` })
  })

  it(`spends a token once: a reset asks Cloudflare for a new one`, async () => {
    const cloudflare = fakeTurnstile()
    const check = createBotCheck({
      siteKey: `key`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `light`,
    })
    await draw(check)
    cloudflare.answer(`callback`, `token-1`)

    check.reset()

    expect(cloudflare.reset).toEqual([`widget-1`])
    expect(check.field()).toEqual({ [BOT_CHECK_FIELD]: `` })
  })

  it(`hands a request the app's token once, then asks Cloudflare for a new one`, async () => {
    const cloudflare = fakeTurnstile()
    startBotCheck({
      siteKey: `key`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `light`,
    })
    try {
      await draw(botCheck)
      cloudflare.answer(`callback`, `token-1`)

      expect(spendBotCheck()).toEqual({ [BOT_CHECK_FIELD]: `token-1` })
      expect(cloudflare.reset).toEqual([`widget-1`])
      expect(spendBotCheck()).toEqual({ [BOT_CHECK_FIELD]: `` })
    } finally {
      startBotCheck({ siteKey: undefined, load: () => Promise.reject(), theme: () => `light` })
    }
  })

  it(`reports a failed and an expired check, and clears both once it passes`, async () => {
    const cloudflare = fakeTurnstile()
    const problems: (BotCheckProblem | null)[] = []
    const check = createBotCheck({
      siteKey: `key`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `light`,
    })
    await draw(check, problems)

    cloudflare.answer(`callback`, `token-1`)
    cloudflare.answer(`expired-callback`)
    expect(check.field()).toEqual({ [BOT_CHECK_FIELD]: `` })
    cloudflare.answer(`error-callback`, `300030`)
    cloudflare.answer(`callback`, `token-2`)

    expect(problems).toEqual([null, `expired`, `failed`, null])
  })

  it(`reports a script that cannot load as a failed check`, async () => {
    const problems: (BotCheckProblem | null)[] = []
    const check = createBotCheck({
      siteKey: `key`,
      load: () => Promise.reject(new Error(`blocked`)),
      theme: () => `light`,
    })

    await draw(check, problems)

    expect(problems).toEqual([`failed`])
  })

  it(`removes the widget and forgets its token when the form goes`, async () => {
    const cloudflare = fakeTurnstile()
    const check = createBotCheck({
      siteKey: `key`,
      load: () => Promise.resolve(cloudflare.turnstile),
      theme: () => `light`,
    })
    const remove = await draw(check)
    cloudflare.answer(`callback`, `token-1`)

    remove()

    expect(cloudflare.removed).toEqual([`widget-1`])
    expect(check.field()).toEqual({ [BOT_CHECK_FIELD]: `` })
  })
})
