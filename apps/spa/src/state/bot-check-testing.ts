/** Test helper: turns the app's bot check on with a widget that has passed. */
import { BOT_CHECK_ACTIONS } from "@domain/identity"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { botCheckProps, startBotCheck } from "./bot-check.ts"

/**
 * Starts the app's bot check, passes its widget with `token`, and hands back the function that
 * turns the bot check off again.
 */
export function startPassedBotCheck(token: string): () => void {
  startBotCheck(`1x00000000000000000000AA`)
  botCheckProps(BOT_CHECK_ACTIONS.subscribe, ENGLISH)!.onToken!(token)
  return () => startBotCheck(undefined)
}
