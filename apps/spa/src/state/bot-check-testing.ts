/** Test helper: turns the app's bot check on with a widget that passes at once. */
import { botCheck, startBotCheck } from "./bot-check.ts"

/**
 * Starts the app's bot check with a fake Cloudflare whose widget passes with `token`, draws one
 * widget, and hands back the function that turns the bot check off again.
 */
export async function startPassedBotCheck(token: string): Promise<() => void> {
  startBotCheck({
    siteKey: `1x00000000000000000000AA`,
    load: () =>
      Promise.resolve({
        render(_box, options) {
          ;(options.callback as (value: string) => void)(token)
          return `widget-1`
        },
        reset() {},
        remove() {},
      }),
    theme: () => `light`,
  })
  botCheck.setup!.render!({} as HTMLElement, { action: `subscribe`, onProblem() {} })
  // The fake script loads in a resolved promise; its `then` runs after two turns.
  await Promise.resolve()
  await Promise.resolve()
  return () =>
    startBotCheck({ siteKey: undefined, load: () => Promise.reject(), theme: () => `light` })
}
